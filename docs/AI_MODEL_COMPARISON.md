# مقارنة النماذج (المرحلة 0 — بحث، 2026-12-03)
**الحالة:** بحث مكتبي من مصادر عامة. لم يُشغَّل أي نموذج على جهاز حقيقي بعد، ولا تُعدّ الأرقام نتائج Lisancom. كل «Unverified» يحتاج اختبارًا فعليًا.

## التعرف على الكلام (ASR)
| النموذج | الحجم التقريبي | العربية/الألمانية | الرخصة | التشغيل في Flutter | الحالة |
|---|---|---|---|---|---|
| Whisper Base int8 (الحالي) | 160MB | ضعيف عمليًا (تجربتك) | MIT | sherpa_onnx ✔ | Verified سيئ |
| Whisper Small int8 (الحالي) | 375MB | أفضل، ما زال مخطئًا | MIT | sherpa_onnx ✔ | Verified متوسط |
| **Whisper Large-v3 Turbo int8** | ≈990MB (encoder 643 + decoder 344) | الأفضل بين نماذج Whisper؛ في مقياس لهجات عربية منشور كان أفضل من small وmedium (أرقام النموذج 0.590/0.344/0.115 مقابل ~0.77/0.428/0.151 لـ small، لم أتحقق من معنى الأعمدة) | MIT | sherpa_onnx ✔ (أُضيف للكتالوج كخيار) | Unverified: السرعة على Redmi؟ |
| Qwen3-ASR 0.6B | GGUF Q4_K_M ≈654MB | 52 لغة تشمل العربية والألمانية؛ دقة العربية غير مختبرة | Apache-2.0 | ONNX عبر onnx-asr أو GGUF عبر transcribe.cpp؛ لا دعم جاهز في sherpa_onnx (لم أجده) | Unverified |
| Native Android/iOS | 0 | جيد، يحتاج إنترنت غالبًا | — | speech_to_text ✔ | Verified |
| Cloud (Worker) whisper-turbo / gpt-4o-transcribe | 0 | الأدق عمليًا | — | ✔ | Implemented |

**ملاحظة:** نموذج Turbo على الجهاز هو نفسه المجاني على Cloudflare، لكنه يلزمه ≈1GB وذاكرة وزمن. على Redmi Note 13 5G أتوقع بطئًا ملحوظًا (Unverified). على iPhone 13 Pro غالبًا مقبول (Unverified).

## الترجمة على الجهاز
| النموذج | الحجم | اللغات | الرخصة | الحالة |
|---|---|---|---|---|
| ML Kit (الحالي) | ≈30MB/لغة | عبر الإنجليزية | شروط Google | Verified، دقة متوسطة |
| **Hy-MT1.5-1.8B 2-bit GGUF** | 574MB (1.25-bit: 440MB) | 33 لغة تشمل العربية والألمانية؛ بُرهن على Snapdragon 865 | Tencent Hunyuan Community License | Unverified |
| Hy-MT2-1.8B GGUF | أكبر | نفس العائلة | نفس الرخصة | Unverified |
| Qwen3 1.7B/4B GGUF | 1–2.5GB | عام | Apache-2.0 | Unverified، ليس متخصصًا |
| NLLB / M2M100 / OPUS-MT | متفاوت | ar↔de مباشر ممكن | متفاوتة | لم يُبحث بعد |

**تحذير ترخيص مهم (للتحقق قبل الاعتماد):** أتذكر أن رخصة Tencent Hunyuan Community تستثني الاتحاد الأوروبي من الاستخدام المسموح. إن صح، فهي مشكلة لمستخدم في ألمانيا. لم أتحقق من نص الرخصة؛ اقرأ `LICENSE` في مستودع HY-MT قبل أي استخدام. البديل الآمن: Qwen3 (Apache-2.0) أو OPUS-MT/NLLB.

## النطق (TTS)
- النظام (flutter_tts): الافتراضي الحالي، يتطلب أصواتًا محمّلة.
- sherpa-onnx + Piper: توجد أصوات ألمانية وعربية (ar_JO kareem)؛ راجع رخصة Piper (GPL في المستودع الجديد) وأصواتها منفصلًا.

## الترتيب المقترح للتنفيذ
1. **الآن:** خيار Whisper Turbo (جاهز في الكتالوج) — جرّبه على Redmi وأخبرني بالزمن والدقة.
2. تكامل ترجمة GGUF عبر llama.cpp (يحتاج بناءً أصليًا؛ الأفضل في VS Code).
3. VAD + محادثة تلقائية (Silero عبر sherpa_onnx).
