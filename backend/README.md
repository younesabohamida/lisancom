# خدمة التعرف السحابي على الكلام (Cloudflare Worker)

التطبيق يرسل تسجيل الكلام (WAV) إلى هذه الخدمة، فتحوّله إلى نص بنموذج Whisper large-v3-turbo على Cloudflare (مجاني ضمن الحد اليومي) وتعيده.
لا يوجد أي مفتاح مزوّد داخل التطبيق؛ فقط «رمز وصول» تحدده أنت.

## 1) إنشاء الخدمة (مرة واحدة)
1. افتح dash.cloudflare.com ← **Workers & Pages** ← **Create** ← **Create Worker** ← الاسم `lisancom-stt` ← **Deploy**.
2. اضغط **Edit code**، احذف كل ما فيه، والصق محتوى الملف `backend/worker.mjs` كاملًا، ثم **Deploy**.
3. **Settings ← Bindings ← Add ← Workers AI** واكتب اسم المتغير بالضبط: `AI` ← Save/Deploy.
4. **Settings ← Variables and Secrets ← Add**: النوع **Secret**، الاسم `APP_TOKEN`، والقيمة نصٌّ عشوائي طويل. لتوليده في PowerShell:
   `[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")`
   احفظ القيمة لأنك ستكتبها في التطبيق.
5. افتح `https://lisancom-stt.<حسابك>.workers.dev/health` في المتصفح: يجب أن ترى `{"ok":true}`.

## 2) التكلفة
الافتراضي `whisper-large-v3-turbo`: ضمن الحد المجاني (10,000 Neuron يوميًا ≈ 214 دقيقة كلام)، دون بطاقة ولا رصيد.

للدقة الأعلى (مدفوع، 0.006 دولار/دقيقة): أضف متغيرًا (Text) باسم `STT_MODEL` وقيمته `gpt-4o-transcribe`،
ثم اشحن رصيدًا من **AI Gateway ← Credits** وضع حدًّا للإنفاق. احذف المتغير للعودة للمجاني.

بديل: سرّ `OPENAI_API_KEY` للاتصال بـ OpenAI مباشرة.

## الترجمة السحابية (إصدار 0.4.0)
نفس الـ Worker يترجم النص عبر `POST /translate` بنموذج `gemma-4-26b-a4b-it` (ضمن الحد المجاني عمليًا).
بعد تحديث الكود ألصق `worker.mjs` الجديد ثم Deploy. لتغيير النموذج أضف متغيرًا `TRANSLATE_MODEL`.

## 3) في التطبيق
الإعدادات ← محرك التعرف ← **سحابي** ← وافق على التنبيه ← الصق عنوان الخدمة ورمز الوصول.

## الاختبار
`node backend/test.mjs` يشغّل اختبارات الخدمة محليًا (دون إنترنت).
