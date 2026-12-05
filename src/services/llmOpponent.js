/**
 * LLM opponent service: asks a language model (through our own /api/opponent proxy) which legal
 * action to take, and checks the answer against the engine's list of legal moves.
 *
 *   const { action, reasoning, model } = await getLlmDecision(game, { actor: 1 });
 *   game.dispatch(action, 1);
 *
 * Nothing here knows the game rules. The request holds the board snapshot and the legal moves the
 * engine produced (LlmSnapshot.js); the answer is only accepted if it equals one of those moves.
 * On ANY problem (network error, HTTP error / 429, timeout, malformed JSON, an illegal move) this
 * throws, and Opponent.js falls back to the offline random bot, so a match can never get stuck.
 *
 * Requests are single-turn and stateless: [system, user] each time, no chat history.
 */

const { snapshotForLlm } = require('./../LlmSnapshot');
const { SYSTEM_PROMPT } = require('./../LlmPrompt');

const DEFAULT_ENDPOINT = '/api/opponent';
const DEFAULT_TIMEOUT_MS = 30000;   // longer than the server proxy's own 25 s OpenRouter timeout
const MAX_FAILURES = 3;     // after this many failures in a row the LLM is switched off for the game
const MAX_REASONING = 200;

// consecutive failures per game
const breakers = new WeakMap();

/** Forget earlier failures (e.g. when the player switches the LLM back on). */
function resetLlmBreaker(game) {
  breakers.delete(game);
}

/** True once the LLM has failed `maxFailures` times in a row in this game (it is then switched off). */
function isLlmBreakerOpen(game, maxFailures = MAX_FAILURES) {
  const breaker = breakers.get(game);
  return !!breaker && breaker.failures >= maxFailures;
}

/** Pull the JSON object out of a model reply, tolerating ```json fences and stray prose. */
function extractJson(text) {
  if (typeof text !== 'string') throw new Error('The model sent no text.');
  let t = text.trim();
  const fenced = t.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced) t = fenced[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('The model did not answer with a JSON object.');
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    throw new Error('The model sent malformed JSON.');
  }
}

const canonicalOptions = (options) => {
  if (!options || typeof options !== 'object') return '';
  const keys = Object.keys(options).filter(k => options[k] !== false && options[k] !== null && options[k] !== undefined).sort();
  return keys.length ? JSON.stringify(keys.map(k => [k, options[k]])) : '';
};

/**
 * Find the legal action the model chose. Returns the engine's own action object (so the dispatched
 * action is always exactly a legal one), or null if the answer is not a legal move.
 */
function matchLegalAction(parsed, legalActions) {
  if (!parsed || typeof parsed !== 'object' || typeof parsed.actionType !== 'string') return null;
  const sameMove = legalActions.filter(a =>
    a.actionType === parsed.actionType &&
    (a.moveId ?? null) === (parsed.moveId ?? null) &&
    (parsed.target === undefined || parsed.target === null || String(a.target ?? '') === String(parsed.target))
  );
  const wanted = canonicalOptions(parsed.options);
  const matches = sameMove.filter(a => canonicalOptions(a.options) === wanted);
  if (matches.length !== 1) return null;     // none = illegal, several = ambiguous (e.g. a stat with no target)
  const { note, ...action } = matches[0];    // eslint-disable-line no-unused-vars
  return action;
}

async function postWithTimeout(fetchImpl, endpoint, body, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error(`The LLM did not answer within ${timeoutMs / 1000} seconds.`);
    throw new Error(`Could not reach the LLM service (${err && err.message ? err.message : 'network error'}).`);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask the LLM for the next action of player `actor`.
 * @returns {Promise<{ action: object, reasoning: string, model?: string }>}
 * @throws Error with a readable reason when the answer cannot be used
 */
async function getLlmDecision(game, {
  actor = 1,
  endpoint = DEFAULT_ENDPOINT,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch,
  maxFailures = MAX_FAILURES
} = {}) {
  const breaker = breakers.get(game) || { failures: 0 };
  breakers.set(game, breaker);
  if (breaker.failures >= maxFailures) {
    throw new Error(`The LLM opponent was switched off for this game after ${maxFailures} failures in a row.`);
  }

  try {
    const snapshot = snapshotForLlm(game, actor);
    if (snapshot.legalActions.length === 0) throw new Error('There is no legal action to choose from.');

    const res = await postWithTimeout(fetchImpl, endpoint, {
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(snapshot) }
      ]
    }, timeoutMs);

    let payload = null;
    try { payload = await res.json(); } catch { /* handled below */ }
    if (!res.ok) throw new Error(`LLM service error ${res.status}${payload && payload.error ? `: ${payload.error}` : ''}`);

    const parsed = extractJson(payload && payload.content);
    const action = matchLegalAction(parsed, snapshot.legalActions);
    if (!action) throw new Error(`The LLM chose a move that is not legal: ${JSON.stringify(parsed).slice(0, 120)}`);

    breaker.failures = 0;
    const reasoning = typeof parsed.reasoning === 'string' ? parsed.reasoning.trim().slice(0, MAX_REASONING) : '';
    return { action, reasoning, model: payload.model };
  } catch (err) {
    breaker.failures += 1;
    throw err;
  }
}

module.exports = {
  getLlmDecision,
  resetLlmBreaker,
  isLlmBreakerOpen,
  extractJson,
  matchLegalAction,
  DEFAULT_ENDPOINT,
  DEFAULT_TIMEOUT_MS,
  MAX_FAILURES
};
