import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:record/record.dart';

import '../../core/audio_utils.dart';
import '../../core/errors.dart';
import '../../core/languages.dart';
import 'speech_recognizer.dart';
import 'whisper_text_filter.dart';

/// Cloud speech recognition through the user's own Cloudflare Worker.
/// The audio is kept in memory, sent once as a WAV, and never stored.
/// No provider API key exists in the app; only a shared access token.
class CloudSpeechRecognizer implements SpeechRecognizer {
  CloudSpeechRecognizer({
    required this.url,
    required this.token,
    required this.blocked,
    http.Client? client,
  }) : _http = client ?? http.Client();

  static const sampleRate = 16000;
  static const maxSeconds = 30;

  final String url;
  final String token;
  /// True when "process on device only" is on: the cloud must not be used.
  final bool blocked;
  final http.Client _http;
  final _recorder = AudioRecorder();
  StreamSubscription<Uint8List>? _sub;
  final _chunks = <Uint8List>[];
  var _bytes = 0;
  AppLang? _lang;
  bool _autoStopFired = false;

  @override
  bool get supportsPartials => false;

  @override
  Future<void> start(
    AppLang lang, {
    void Function(String text)? onPartial,
    void Function(double level)? onLevel,
    void Function()? onAutoStop,
  }) async {
    if (blocked) throw const AppFailure('err_cloud_blocked');
    if (url.trim().isEmpty || token.trim().isEmpty) {
      throw const AppFailure('err_cloud_config');
    }
    if (!await _recorder.hasPermission()) throw const AppFailure('err_mic_denied');
    _chunks.clear();
    _bytes = 0;
    _lang = lang;
    _autoStopFired = false;
    final stream = await _recorder.startStream(const RecordConfig(
      encoder: AudioEncoder.pcm16bits,
      sampleRate: sampleRate,
      numChannels: 1,
      echoCancel: true,
      noiseSuppress: true,
      autoGain: true,
    ));
    const maxBytes = maxSeconds * sampleRate * 2;
    _sub = stream.listen((b) {
      if (_bytes >= maxBytes) return;
      _chunks.add(b);
      _bytes += b.length;
      onLevel?.call((rms(pcm16ToFloat32(b)) * 8).clamp(0.0, 1.0));
      if (_bytes >= maxBytes && !_autoStopFired) {
        _autoStopFired = true;
        onAutoStop?.call();
      }
    });
  }

  Future<Uint8List> _finishCapture() async {
    try {
      await _recorder.stop();
    } catch (_) {}
    await _sub?.cancel();
    _sub = null;
    final out = BytesBuilder(copy: false);
    for (final c in _chunks) {
      out.add(c);
    }
    _chunks.clear();
    return out.takeBytes();
  }

  Uri _endpoint(AppLang lang) {
    var base = url.trim();
    while (base.endsWith('/')) {
      base = base.substring(0, base.length - 1);
    }
    if (!base.startsWith('http')) base = 'https://$base';
    return Uri.parse('$base/stt?lang=${lang.code}');
  }

  @override
  Future<String> stop() async {
    final pcm = await _finishCapture();
    if (pcm.length < sampleRate * 2 * 0.4 || rms(pcm16ToFloat32(pcm)) < 0.004) {
      return '';
    }
    try {
      final resp = await _http
          .post(
            _endpoint(_lang!),
            headers: {
              'authorization': 'Bearer ${token.trim()}',
              'content-type': 'audio/wav',
            },
            body: pcm16ToWav(pcm, sampleRate: sampleRate),
          )
          .timeout(const Duration(seconds: 40));
      if (resp.statusCode == 401 || resp.statusCode == 403) {
        throw const AppFailure('err_cloud_auth');
      }
      if (resp.statusCode != 200) {
        throw AppFailure('err_cloud_server', 'HTTP ${resp.statusCode} ${resp.body}');
      }
      final m = _decode(resp.body);
      return cleanWhisperText(m);
    } on AppFailure {
      rethrow;
    } on SocketException catch (e) {
      throw AppFailure('err_cloud_network', e.message);
    } on TimeoutException {
      throw const AppFailure('err_cloud_network', 'timeout');
    } on http.ClientException catch (e) {
      throw AppFailure('err_cloud_network', e.message);
    }
  }

  String _decode(String body) {
    try {
      final j = jsonDecode(body);
      final t = j is Map ? j['text'] : null;
      return t is String ? t : '';
    } catch (_) {
      throw const AppFailure('err_cloud_server', 'bad response');
    }
  }

  @override
  Future<void> cancel() async {
    await _finishCapture();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _recorder.dispose();
    _http.close();
  }
}
