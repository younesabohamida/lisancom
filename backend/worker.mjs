// Lisancom STT proxy (Cloudflare Worker).
// The phone sends a WAV; this Worker transcribes it and returns {"text": "..."}.
// No provider key is stored in the app. Secrets live only in Cloudflare.
//
// Modes:
//  * Default: Workers AI "AI" -> @cf/openai/whisper-large-v3-turbo (covered by the free daily allowance).
//  * Variable STT_MODEL=gpt-4o-transcribe -> more accurate, billed to Cloudflare credits.
//  * Optional: if the secret OPENAI_API_KEY exists, call OpenAI directly instead.

const MAX_BYTES = 2_000_000; // ~60 s of 16 kHz mono PCM16; the app sends <= 30 s

const PROMPTS = {
  ar: 'محادثة يومية باللغة العربية، وقد تتضمن مواضيع طبية أو حكومية أو أسماء وأرقامًا.',
  de: 'Alltagsgespräch auf Deutsch, zum Beispiel beim Arzt oder bei Behörden, mit Namen und Zahlen.',
};

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toBase64(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

async function viaOpenAI(env, bytes, lang) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'audio/wav' }), 'audio.wav');
  form.append('model', env.OPENAI_MODEL || 'gpt-4o-transcribe');
  form.append('language', lang);
  form.append('prompt', PROMPTS[lang]);
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}` },
    body: form,
  });
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).text;
}

async function viaWorkersAI(env, bytes, lang) {
  if (!env.AI) throw new Error('Workers AI binding "AI" is missing');
  let r;
  if (env.STT_MODEL === 'gpt-4o-transcribe') {
    r = await env.AI.run('openai/gpt-4o-transcribe', {
      file: `data:audio/wav;base64,${toBase64(bytes)}`,
      language: lang,
      prompt: PROMPTS[lang],
    });
  } else {
    r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', {
      audio: toBase64(bytes),
      language: lang,
      initial_prompt: PROMPTS[lang],
    });
  }
  return r?.result?.text ?? r?.text ?? (typeof r === 'string' ? r : '');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true });
    if (url.pathname !== '/stt' || request.method !== 'POST') return json({ error: 'not_found' }, 404);

    const auth = request.headers.get('authorization') || '';
    if (!env.APP_TOKEN || !safeEqual(auth, `Bearer ${env.APP_TOKEN}`)) {
      return json({ error: 'unauthorized' }, 401);
    }

    const lang = url.searchParams.get('lang');
    if (lang !== 'ar' && lang !== 'de') return json({ error: 'bad_lang' }, 400);

    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) return json({ error: 'too_large' }, 413);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_BYTES) return json({ error: 'too_large' }, 413);
    if (bytes.length < 1000) return json({ error: 'too_short' }, 400);

    try {
      const text = env.OPENAI_API_KEY
        ? await viaOpenAI(env, bytes, lang)
        : await viaWorkersAI(env, bytes, lang);
      return json({ text: String(text || '').trim() });
    } catch (e) {
      // Never log audio or transcripts.
      return json({ error: 'upstream', detail: String(e?.message || e).slice(0, 300) }, 502);
    }
  },
};
