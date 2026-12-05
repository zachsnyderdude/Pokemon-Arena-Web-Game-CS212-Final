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
 *   OPENROUTER_MODEL     optional, default nvidia/nemotron-3.5-lightning:free
 *
 * Model choice (Dec 2026 benchmark on the real game prompt): the Nemotron 3.5 free models answered a
 * legal move in ~0.5-1 s with reasoning off; the free Gemma 4 models were rate-limited (429) and, being
 * reasoning models, timed out or ran out of tokens while "thinking". Reasoning is therefore switched off.
 */

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning:free';
const BACKUP_MODEL = 'nvidia/nemotron-3.5-super-vl:free';   // tried next if the main model is busy / down
const FALLBACK_MODEL = 'openrouter/free';   // last resort: OpenRouter picks any available free model
const UPSTREAM_TIMEOUT_MS = 25000;          // under the game's own 30 s timeout (free models can be slow to start)
const MAX_CHARS = 60000;
const MAX_ERROR_CHARS = 200;

// Reasoning off: the game wants one short JSON answer, and "thinking" made free models time out or
// use up max_tokens before writing any answer.
const GENERATION = Object.freeze({ temperature: 0.35, max_tokens: 800, reasoning: Object.freeze({ enabled: false }) });

/** OpenRouter's own error text (it never contains the key), shortened; '' when there is none. */
async function upstreamError(res) {
  try {
    const data = await res.json();
    const err = data && data.error;
    const msg = err && (err.metadata && err.metadata.raw ? `${err.message}: ${err.metadata.raw}` : err.message);
    return typeof msg === 'string' ? msg.slice(0, MAX_ERROR_CHARS) : '';
  } catch {
    return '';
  }
}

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
  const models = [...new Set([model, BACKUP_MODEL, FALLBACK_MODEL])];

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
      // OpenRouter's reason goes to the server log (Render: Logs tab) and back to the game
      const detail = await upstreamError(res);
      console.error('[opponent proxy] OpenRouter answered', res.status, detail);
      return { status: res.status === 429 ? 429 : 502, body: { error: `OpenRouter answered ${res.status}${detail ? `: ${detail}` : ''}` } };
    }
    const data = await res.json();
    const choice = data && data.choices && data.choices[0];
    const content = choice && choice.message && choice.message.content;
    if (typeof content !== 'string' || content.trim() === '') {
      const used = (data && data.model) || model;
      const error = choice && choice.finish_reason === 'length'
        ? `The model (${used}) used all its tokens before answering.`
        : `OpenRouter returned an empty answer (${used}).`;
      console.error('[opponent proxy]', error);
      return { status: 502, body: { error } };
    }
    return { status: 200, body: { content, model: data.model || model } };
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    const error = timedOut ? `OpenRouter timed out after ${UPSTREAM_TIMEOUT_MS / 1000} s.` : 'Could not reach OpenRouter.';
    console.error('[opponent proxy]', error, timedOut ? '' : (err && err.message) || '');
    return { status: timedOut ? 504 : 502, body: { error } };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { handleOpponentRequest, getStatus, DEFAULT_MODEL, BACKUP_MODEL, FALLBACK_MODEL, GENERATION, UPSTREAM_TIMEOUT_MS };
