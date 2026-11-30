// Lisancom STT proxy (Cloudflare Worker).
// The phone sends a WAV; this Worker transcribes it and returns {"text": "..."}.
// No provider key is stored in the app. Secrets live only in Cloudflare.
//
// Modes:
//  * Default: Workers AI "AI" -> @cf/openai/whisper-large-v3-turbo (covered by the free daily allowance).
//  * Variable STT_MODEL=gpt-4o-transcribe -> more accurate, billed to Cloudflare credits.
//  * POST /translate {text,from,to} -> LLM translation (default @cf/google/gemma-4-26b-a4b-it, variable TRANSLATE_MODEL to change).
//  * Optional: if the secret OPENAI_API_KEY exists, call OpenAI directly instead.

const MAX_TEXT = 2000; // characters per translation request
const DEFAULT_TRANSLATE_MODEL = '@cf/google/gemma-4-26b-a4b-it';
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

const LANG_NAME = { ar: 'Arabic', de: 'German' };

function extractText(r) {
  const c = r?.choices?.[0]?.message?.content ?? r?.response ?? r?.result?.response ?? '';
  return String(c || '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .trim();
}

async function translateText(env, text, from, to) {
  if (!env.AI) throw new Error('Workers AI binding "AI" is missing');
  const system =
    `You are a professional ${LANG_NAME[from]}-to-${LANG_NAME[to]} interpreter for everyday life, ` +
    'doctor visits and government offices. Translate the user message faithfully and naturally. ' +
    'Keep every number, date, name and negation exactly. Do not add, explain or omit anything. ' +
    'The speech was transcribed automatically and may contain small recognition errors: ' +
    'translate the most likely intended meaning. Output ONLY the translation.';
  const r = await env.AI.run(env.TRANSLATE_MODEL || DEFAULT_TRANSLATE_MODEL, {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: text },
    ],
    temperature: 0,
    max_tokens: 1000,
  });
  const out = extractText(r);
  if (!out) throw new Error('empty translation');
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true });
    const isStt = url.pathname === '/stt';
    const isTr = url.pathname === '/translate';
    if ((!isStt && !isTr) || request.method !== 'POST') return json({ error: 'not_found' }, 404);

    const auth = request.headers.get('authorization') || '';
    if (!env.APP_TOKEN || !safeEqual(auth, `Bearer ${env.APP_TOKEN}`)) {
      return json({ error: 'unauthorized' }, 401);
    }

    if (isTr) {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad_json' }, 400);
      }
      const { text, from, to } = body || {};
      if (!(from in LANG_NAME) || !(to in LANG_NAME) || from === to) return json({ error: 'bad_lang' }, 400);
      if (typeof text !== 'string' || !text.trim()) return json({ error: 'empty' }, 400);
      if (text.length > MAX_TEXT) return json({ error: 'too_large' }, 413);
      try {
        return json({ text: await translateText(env, text.trim(), from, to) });
      } catch (e) {
        return json({ error: 'upstream', detail: String(e?.message || e).slice(0, 300) }, 502);
      }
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
