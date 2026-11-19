/**
 * Server-side half of the LLM opponent: turns a request from the game into an OpenRouter call.
 * Runs ONLY on a server (the Vercel function api/opponent.js, or the Vite dev server middleware),
 * never in the browser, so the API key stays secret.
 *
 *   GET  /api/opponent   -> 200 { configured: true | false, model }   (is an API key set? the key itself is never sent)
 *   POST /api/opponent   { messages: [ {role:'system', content}, {role:'user', content} ] }
 *   -> 200 { content: '<the model text>', model: '<model that answered>' }
 *   -> 4xx / 5xx { error: '<short reason>' }
 *
 * The game only sends the two messages. The model, fallback models, temperature and token limit are
 * fixed here, so the endpoint can't be used as a general-purpose relay.
 *
 * Environment (server side only, never VITE_-prefixed):
 *   OPENROUTER_API_KEY   required
 *   OPENROUTER_MODEL     optional, default google/gemma-4-31b-it:free
 */

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'google/gemma-4-31b-it:free';
const FALLBACK_MODEL = 'openrouter/free';   // OpenRouter picks another available free model on a 429 / outage
const UPSTREAM_TIMEOUT_MS = 9000;           // just under the game's own 10 s timeout
const MAX_CHARS = 60000;

const GENERATION = Object.freeze({ temperature: 0.35, max_tokens: 300 });

function validMessages(messages) {
  if (!Array.isArray(messages) || messages.length !== 2) return false;
  const [system, user] = messages;
  return system && user &&
    system.role === 'system' && user.role === 'user' &&
    typeof system.content === 'string' && typeof user.content === 'string' &&
    system.content.length + user.content.length <= MAX_CHARS;
}

/** The answer to GET /api/opponent: lets the game know whether the LLM can be used at all. */
function getStatus(env) {
  return { configured: !!(env && typeof env.OPENROUTER_API_KEY === 'string' && env.OPENROUTER_API_KEY.trim()), model: (env && env.OPENROUTER_MODEL) || DEFAULT_MODEL };
}

/**
 * @param {object} body       parsed JSON request body
 * @param {object} env        process.env (or a loaded .env)
 * @param {Function} [fetchImpl]
 * @returns {Promise<{ status: number, body: object }>}
 */
async function handleOpponentRequest(body, env, fetchImpl = globalThis.fetch) {
  const key = env && typeof env.OPENROUTER_API_KEY === 'string' ? env.OPENROUTER_API_KEY.trim() : '';
  if (!key) return { status: 500, body: { error: 'OPENROUTER_API_KEY is not set on the server.' } };
  if (!body || !validMessages(body.messages)) return { status: 400, body: { error: 'Expected exactly [system, user] messages.' } };

  const model = (env.OPENROUTER_MODEL || DEFAULT_MODEL).trim();
  const models = [...new Set([model, FALLBACK_MODEL])];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://pokemon-arena.local',
        'X-Title': 'Pokemon Arena'
      },
      body: JSON.stringify({ model, models, messages: body.messages, ...GENERATION })
    });
    if (!res.ok) {
      return { status: res.status === 429 ? 429 : 502, body: { error: `OpenRouter answered ${res.status}` } };
    }
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof content !== 'string' || content.trim() === '') {
      return { status: 502, body: { error: 'OpenRouter returned an empty answer.' } };
    }
    return { status: 200, body: { content, model: data.model || model } };
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    return { status: timedOut ? 504 : 502, body: { error: timedOut ? 'OpenRouter timed out.' : 'Could not reach OpenRouter.' } };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { handleOpponentRequest, getStatus, DEFAULT_MODEL, FALLBACK_MODEL, GENERATION };
