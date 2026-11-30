import worker from './worker.mjs';
import assert from 'node:assert/strict';

const wav = new Uint8Array(5000).fill(1);
const req = (path, { token = 't0ken', body = wav, method = 'POST' } = {}) =>
  new Request('https://x.dev' + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: method === 'POST' ? body : undefined });

let seen;
const env = { APP_TOKEN: 't0ken', AI: { run: async (m, i) => { seen = { m, i }; return { result: { text: '  السلام عليكم ' } }; } } };

let r = await worker.fetch(req('/stt?lang=ar'), env);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { text: 'السلام عليكم' });
assert.equal(seen.m, '@cf/openai/whisper-large-v3-turbo');
assert.equal(seen.i.language, 'ar');
assert.ok(typeof seen.i.audio === 'string' && !seen.i.audio.startsWith('data:'));

r = await worker.fetch(req('/stt?lang=ar'), { ...env, STT_MODEL: 'gpt-4o-transcribe' });
assert.equal(seen.m, 'openai/gpt-4o-transcribe');
assert.ok(seen.i.file.startsWith('data:audio/wav;base64,'));

assert.equal((await worker.fetch(req('/stt?lang=ar', { token: 'bad' }), env)).status, 401);
assert.equal((await worker.fetch(req('/stt?lang=ar', { token: '' }), env)).status, 401);
assert.equal((await worker.fetch(req('/stt?lang=fr'), env)).status, 400);
assert.equal((await worker.fetch(req('/stt?lang=de', { body: new Uint8Array(10) }), env)).status, 400);
assert.equal((await worker.fetch(req('/stt?lang=de', { body: new Uint8Array(2_100_000) }), env)).status, 413);
assert.equal((await worker.fetch(req('/nope', { method: 'GET' }), env)).status, 404);
assert.equal((await worker.fetch(req('/health', { method: 'GET' }), env)).status, 200);
assert.equal((await worker.fetch(req('/stt?lang=de'), { ...env, APP_TOKEN: undefined })).status, 401);

// upstream failure -> 502 without leaking audio
const bad = { APP_TOKEN: 't0ken', AI: { run: async () => { throw new Error('boom'); } } };
r = await worker.fetch(req('/stt?lang=de'), bad);
assert.equal(r.status, 502);

// OpenAI direct mode
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  assert.equal(u, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(o.headers.authorization, 'Bearer sk-test');
  assert.equal(o.body.get('language'), 'de');
  assert.equal(o.body.get('model'), 'gpt-4o-transcribe');
  return new Response(JSON.stringify({ text: 'Guten Tag' }), { status: 200 });
};
r = await worker.fetch(req('/stt?lang=de'), { APP_TOKEN: 't0ken', OPENAI_API_KEY: 'sk-test' });
assert.deepEqual(await r.json(), { text: 'Guten Tag' });
globalThis.fetch = realFetch;
// translation endpoint
const trReq = (body, token = 't0ken') => new Request('https://x.dev/translate', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const trEnv = { APP_TOKEN: 't0ken', AI: { run: async (m, i) => { seen = { m, i }; return { choices: [{ message: { content: ' Guten Tag, wie geht es Ihnen? ' } }] }; } } };
r = await worker.fetch(trReq({ text: 'مرحبا كيف حالك', from: 'ar', to: 'de' }), trEnv);
assert.equal(r.status, 200);
assert.deepEqual(await r.json(), { text: 'Guten Tag, wie geht es Ihnen?' });
assert.equal(seen.m, '@cf/google/gemma-4-26b-a4b-it');
assert.equal(seen.i.messages[1].content, 'مرحبا كيف حالك');
assert.equal((await worker.fetch(trReq({ text: 'x', from: 'ar', to: 'ar' }), trEnv)).status, 400);
assert.equal((await worker.fetch(trReq({ text: '', from: 'ar', to: 'de' }), trEnv)).status, 400);
assert.equal((await worker.fetch(trReq({ text: 'x'.repeat(2001), from: 'ar', to: 'de' }), trEnv)).status, 413);
assert.equal((await worker.fetch(trReq({ text: 'x', from: 'ar', to: 'de' }, 'bad'), trEnv)).status, 401);
const emptyEnv = { APP_TOKEN: 't0ken', AI: { run: async () => ({ choices: [{ message: { content: '<think>x</think>' } }] }) } };
assert.equal((await worker.fetch(trReq({ text: 'x', from: 'ar', to: 'de' }), emptyEnv)).status, 502);
console.log('worker tests passed');
