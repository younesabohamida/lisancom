# خدمة التعرف السحابي على الكلام (Cloudflare Worker)

التطبيق يرسل تسجيل الكلام (WAV) إلى هذه الخدمة، فتحوّله إلى نص بنموذج `gpt-4o-transcribe` وتعيده.
لا يوجد أي مفتاح مزوّد داخل التطبيق؛ فقط «رمز وصول» تحدده أنت.

## 1) إنشاء الخدمة (مرة واحدة)
1. افتح dash.cloudflare.com ← **Workers & Pages** ← **Create** ← **Create Worker** ← الاسم `lisancom-stt` ← **Deploy**.
2. اضغط **Edit code**، احذف كل ما فيه، والصق محتوى الملف `backend/worker.mjs` كاملًا، ثم **Deploy**.
3. **Settings ← Bindings ← Add ← Workers AI** واكتب اسم المتغير بالضبط: `AI` ← Save/Deploy.
4. **Settings ← Variables and Secrets ← Add**: النوع **Secret**، الاسم `APP_TOKEN`، والقيمة نصٌّ عشوائي طويل. لتوليده في PowerShell:
   `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")`
   احفظ القيمة لأنك ستكتبها في التطبيق.
5. افتح `https://lisancom-stt.<حسابك>.workers.dev/health` في المتصفح: يجب أن ترى `{"ok":true}`.

## 2) الدفع
نماذج الأطراف الثالثة عبر Cloudflare تُدفع من رصيد في حسابك: **AI Gateway ← Credits Available ← Manage ← Top-up credits**
(بطاقة عادية، ليست مسبقة الدفع، وتُضاف رسوم 5% على الشحن). السعر المعلن للنموذج 0.006 دولار للدقيقة الصوتية.
أضف حدًّا للإنفاق من إعدادات الـ Gateway حتى لا يتجاوز مبلغًا تحدده.

بديل: أنشئ سرًّا باسم `OPENAI_API_KEY` في Worker (مفتاح من حساب OpenAI)، فتتصل الخدمة بـ OpenAI مباشرة دون رصيد Cloudflare.

## 3) في التطبيق
الإعدادات ← محرك التعرف ← **سحابي** ← وافق على التنبيه ← الصق عنوان الخدمة ورمز الوصول.

## الاختبار
`node backend/test.mjs` يشغّل اختبارات الخدمة محليًا (دون إنترنت).
