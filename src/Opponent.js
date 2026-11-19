/**
 * Mock opponent decision function.
 *
 *   const action = await getOpponentAction(game);
 *   game.dispatch(action, 1);
 *
 * It pretends to be a slow remote decision maker: it waits ~1.5 seconds (simulated network
 * latency), asks the engine which actions are legal right now (game.getValidActions), and
 * returns one of them at random as a small JSON object:
 *
 *   { actionType: 'PLACE_MOVE', moveId: 'ember', target: 'attack' }
 *   { actionType: 'DEFEND', moveId: 'fly', options: { rockyHelmet: true } }   (optional answers to card choices)
 *
 * This is the ONE place to swap in a real LLM later: send it the game state and the list of valid
 * actions, and return the action it picks in the same shape. Nothing else needs to change,
 * because the engine validates every action the same way for every player.
 *
 * No network access and no API keys are used here.
 */

const { getLlmDecision } = require('./services/llmOpponent');

const DEFAULT_LATENCY_MS = 1500;

// How likely each kind of action is to be picked (relative weights). 0 = only if nothing else is legal.
const WEIGHTS = {
  SETUP_PLACE: 10,
  SETUP_DONE: 1,
  PLACE_MOVE: 6,
  USE_ITEM: 3,
  LEVEL_UP: 3,
  ALLOCATE_STAT: 5,
  DRAW_EXTRA: 1,
  SELL_CARD: 1,
  END_MAIN: 3,
  ATTACK: 6,
  SKIP_ATTACK: 1,
  DEFEND: 4,
  NO_DEFENSE: 1,
  END_TURN: 5,
  SYNC_PAY: 2,
  SYNC_DECLINE: 2,
  // Rarely useful for a random player; only picked when forced (e.g. to get down to 5 cards)
  DISCARD_CARD: 0,
  DISCARD_MAT: 0,
  DISCARD_HELD: 0,
  MOVE_MAT: 0
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pick one action at random, using the weights above (falls back to a uniform pick). */
function chooseRandomAction(validActions, rng = Math.random) {
  if (validActions.length === 0) return null;

  // During setup: keep placing until there is nothing left to place, then say we are ready
  const placements = validActions.filter(a => a.actionType === 'SETUP_PLACE');
  if (placements.length) return placements[Math.floor(rng() * placements.length)];

  // End of turn: if the hand is too big END_TURN is not legal, so the discards are what is left
  const weights = validActions.map(a => WEIGHTS[a.actionType] ?? 1);
  const total = weights.reduce((n, w) => n + w, 0);
  if (total === 0) return validActions[Math.floor(rng() * validActions.length)];

  let roll = rng() * total;
  for (let i = 0; i < validActions.length; i++) {
    roll -= weights[i];
    if (roll < 0) return validActions[i];
  }
  return validActions[validActions.length - 1];
}

/**
 * @param {Game} game               the game session (needs getValidActions)
 * @param {object} [options]
 * @param {number} [options.actor=1]          which player this opponent controls
 * @param {number} [options.delayMs=1500]     simulated thinking / network time
 * @param {Function} [options.rng]            random source (for repeatable tests)
 * @returns {Promise<{actionType: string, moveId?: string, target?: string|number}>}
 */
async function getOpponentAction(game, options = {}) {
  return (await getOpponentDecision(game, options)).action;
}

/**
 * Like getOpponentAction, but also says who decided and why:
 *   { action, source: 'llm' | 'mock' | 'fallback', reasoning?, model?, warning? }
 *
 * With `options.llm` (an object of LLM settings, e.g. {} for the defaults) the LLM is asked first
 * (see services/llmOpponent.js). If it fails in any way (network error, 429, timeout, bad JSON, an
 * illegal move) a warning is logged and the offline random bot plays instead, so the game never
 * gets stuck. The free setup placements at the start are always done by the offline bot.
 */
async function getOpponentDecision(game, { actor = 1, delayMs = DEFAULT_LATENCY_MS, rng = Math.random, llm = null } = {}) {
  let warning = null;
  if (llm && game.phase !== 'SETUP') {
    try {
      const decision = await getLlmDecision(game, { actor, ...llm });
      return { action: decision.action, source: 'llm', reasoning: decision.reasoning, model: decision.model };
    } catch (err) {
      warning = err && err.message ? err.message : String(err);
      console.warn('[LLM opponent] falling back to the offline bot:', warning);
    }
  }

  if (!warning && delayMs > 0) await sleep(delayMs);   // simulated thinking time of the offline bot

  const valid = game.getValidActions(actor);
  const picked = chooseRandomAction(valid, rng);
  if (!picked) {
    throw new Error('The opponent has no legal action to take');
  }

  // Return a clean JSON object with only the documented fields
  const action = { actionType: picked.actionType };
  if (picked.moveId !== undefined) action.moveId = picked.moveId;
  if (picked.target !== undefined) action.target = picked.target;
  if (picked.options !== undefined) action.options = picked.options;
  return warning ? { action, source: 'fallback', warning } : { action, source: 'mock' };
}

module.exports = { getOpponentAction, getOpponentDecision, chooseRandomAction, DEFAULT_LATENCY_MS };
