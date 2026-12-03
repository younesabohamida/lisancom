# CLAUDE.md — Lisancom
مترجم صوتي عربي↔ألماني (Flutter، Android/iOS). المستخدم: أبو الأعمار الكبيرة (والدا المالك). الرد بالعربية، باختصار.
## المبادئ
- أوفلاين أولًا بعد تنزيل الحزم؛ السحابة (Worker على Cloudflare) **خيار مطفأ افتراضيًا** بموافقة صريحة. لا مفاتيح مزوّدين داخل التطبيق.
- لا تخزين للصوت أو المحادثات. لا Analytics.
- حارس الأرقام والنفي يحذّر فقط.
## البنية
lib/core (settings, l10n, theme) · lib/features/{speech,translation,tts,conversation,model_manager,settings,phrasebook,text_translation} · backend/worker.mjs (STT /stt + ترجمة /translate) · assets/models/catalog.json.
- STT: واجهة SpeechRecognizer: whisper(sherpa_onnx في Isolate) | native | cloud.
- الترجمة: TranslationProvider: ML Kit | Cloud(+fallback محلي).
## البناء
CI: GitHub Actions (يعمل `flutter create` ثم APK/IPA غير موقّع). محليًا: flutter pub get/analyze/test/build apk.
## أخطاء معروفة
KNOWN_ISSUES.md. ML Kit مثبّت 0.13.1 وR8 مُعطّل في CI. اختبارات flutter test تفشل في CI لسبب غير معروف (غير حاجزة).
## التالي
docs/AI_MODEL_COMPARISON.md: (1) Whisper Turbo (2) ترجمة GGUF محلية (3) VAD+محادثة تلقائية.
