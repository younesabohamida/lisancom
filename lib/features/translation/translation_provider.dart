import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_mlkit_translation/google_mlkit_translation.dart';
import 'package:http/http.dart' as http;

import '../../core/errors.dart';
import '../../core/languages.dart';
import '../../core/settings.dart';

/// Engine-agnostic translation contract. UI never talks to an engine directly.
abstract class TranslationProvider {
  String get id;
  Future<bool> isReady(AppLang source, AppLang target);
  Future<String> translate(String text, AppLang source, AppLang target);
  Future<void> dispose();
}

TranslateLanguage mlkitLang(AppLang l) => switch (l) {
      AppLang.ar => TranslateLanguage.arabic,
      AppLang.de => TranslateLanguage.german,
    };

/// Google ML Kit on-device translation. Fully offline once the language
/// models (incl. English pivot) are downloaded. It never downloads on its own:
/// downloads happen only from the model manager with user consent.
class MlKitTranslationProvider implements TranslationProvider {
  final _manager = OnDeviceTranslatorModelManager();
  final _cache = <String, OnDeviceTranslator>{};

  @override
  String get id => 'mlkit-ondevice';

  @override
  Future<bool> isReady(AppLang s, AppLang t) async {
    for (final code in {mlkitLang(s).bcpCode, mlkitLang(t).bcpCode, 'en'}) {
      if (!await _manager.isModelDownloaded(code)) return false;
    }
    return true;
  }

  @override
  Future<String> translate(String text, AppLang s, AppLang t) async {
    if (text.trim().isEmpty) return '';
    if (!await isReady(s, t)) throw const ModelMissingFailure('mlkit');
    final key = '${s.code}-${t.code}';
    final tr = _cache[key] ??= OnDeviceTranslator(
        sourceLanguage: mlkitLang(s), targetLanguage: mlkitLang(t));
    try {
      return (await tr.translateText(text.trim())).trim();
    } catch (e) {
      throw AppFailure('err_translate', e);
    }
  }

  @override
  Future<void> dispose() async {
    for (final t in _cache.values) {
      await t.close();
    }
    _cache.clear();
  }
}

/// Translation through the user's own Cloudflare Worker (LLM). Text only;
/// nothing is stored. No provider key in the app, only the shared token.
class CloudTranslationProvider implements TranslationProvider {
  CloudTranslationProvider({required this.url, required this.token, http.Client? client})
      : _http = client ?? http.Client();

  final String url;
  final String token;
  final http.Client _http;

  @override
  String get id => 'cloud-worker';

  @override
  Future<bool> isReady(AppLang s, AppLang t) async =>
      url.trim().isNotEmpty && token.trim().isNotEmpty;

  Uri get _endpoint {
    var base = url.trim();
    while (base.endsWith('/')) {
      base = base.substring(0, base.length - 1);
    }
    if (!base.startsWith('http')) base = 'https://$base';
    return Uri.parse('$base/translate');
  }

  @override
  Future<String> translate(String text, AppLang s, AppLang t) async {
    if (text.trim().isEmpty) return '';
    if (!await isReady(s, t)) throw const AppFailure('err_cloud_config');
    try {
      final resp = await _http
          .post(
            _endpoint,
            headers: {
              'authorization': 'Bearer ${token.trim()}',
              'content-type': 'application/json',
            },
            body: jsonEncode({'text': text.trim(), 'from': s.code, 'to': t.code}),
          )
          .timeout(const Duration(seconds: 25));
      if (resp.statusCode == 401 || resp.statusCode == 403) {
        throw const AppFailure('err_cloud_auth');
      }
      if (resp.statusCode != 200) {
        throw AppFailure('err_cloud_server', 'HTTP ${resp.statusCode} ${resp.body}');
      }
      final j = jsonDecode(utf8.decode(resp.bodyBytes));
      final out = j is Map && j['text'] is String ? (j['text'] as String).trim() : '';
      if (out.isEmpty) throw const AppFailure('err_cloud_server', 'empty');
      return out;
    } on AppFailure {
      rethrow;
    } on SocketException catch (e) {
      throw AppFailure('err_cloud_network', e.message);
    } on TimeoutException {
      throw const AppFailure('err_cloud_network', 'timeout');
    } on http.ClientException catch (e) {
      throw AppFailure('err_cloud_network', e.message);
    } on FormatException {
      throw const AppFailure('err_cloud_server', 'bad response');
    }
  }

  @override
  Future<void> dispose() async => _http.close();
}

/// Cloud first; if the network/server fails and the on-device model is
/// installed, fall back to it so the app keeps working offline.
class CloudWithFallbackProvider implements TranslationProvider {
  CloudWithFallbackProvider(this.cloud, this.local);
  final TranslationProvider cloud;
  final TranslationProvider local;

  @override
  String get id => 'cloud+local';

  @override
  Future<bool> isReady(AppLang s, AppLang t) async =>
      await cloud.isReady(s, t) || await local.isReady(s, t);

  @override
  Future<String> translate(String text, AppLang s, AppLang t) async {
    try {
      return await cloud.translate(text, s, t);
    } on AppFailure catch (e) {
      final recoverable = e.key == 'err_cloud_network' || e.key == 'err_cloud_server';
      if (recoverable && await local.isReady(s, t)) {
        return local.translate(text, s, t);
      }
      rethrow;
    }
  }

  @override
  Future<void> dispose() async {
    await cloud.dispose();
    await local.dispose();
  }
}

final translationProvider = Provider<TranslationProvider>((ref) {
  final c = ref.watch(settingsProvider
      .select((s) => (s.cloudTranslate, s.offlineOnly, s.cloudUrl, s.cloudToken)));
  final local = MlKitTranslationProvider();
  final TranslationProvider p = (c.$1 && !c.$2)
      ? CloudWithFallbackProvider(CloudTranslationProvider(url: c.$3, token: c.$4), local)
      : local;
  ref.onDispose(p.dispose);
  return p;
});
