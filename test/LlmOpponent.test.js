/**
 * LLM opponent: snapshot, answer parsing and validation, timeout / error fallback, and the proxy.
 * No real network calls: fetch is replaced by small fakes.
 */

const path = require('path');
const cardData = require(path.join('..', 'public', 'assets', 'cards.json'));
const Game = require('../src/Game');
const { snapshotForLlm } = require('../src/LlmSnapshot');
const { SYSTEM_PROMPT } = require('../src/LlmPrompt');
const { getOpponentDecision } = require('../src/Opponent');
const {
  getLlmDecision, extractJson, matchLegalAction, resetLlmBreaker, isLlmBreakerOpen
} = require('../src/services/llmOpponent');
const { handleOpponentRequest, getStatus, GENERATION, FALLBACK_MODEL, BACKUP_MODEL, DEFAULT_MODEL } = require('../src/services/openrouterProxy');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A game where it is the opponent's (player 1) Main Phase and they have something on the mat. */
function opponentMainPhase() {
  const game = Game.create({ cardData, pokemon: ['charizard', 'gengar'], rng: mulberry32(3) });
  game.dispatch({ actionType: 'SETUP_DONE' }, 0);
  game.dispatch({ actionType: 'SETUP_DONE' }, 1);
  game.dispatch({ actionType: 'END_MAIN' }, 0);
  game.dispatch({ actionType: 'SKIP_ATTACK' }, 0);
  game.dispatch({ actionType: 'END_TURN', discardIds: game.player(0).hand.slice(5).map(c => c.id) }, 0);
  return game;   // player 1's turn, MAIN phase
}

/** fetch fake that answers with `content` the way /api/opponent does. */
const answering = (content, extra = {}) => jest.fn(async () => ({
  ok: true, status: 200, json: async () => ({ content, model: 'fake/model', ...extra })
}));

describe('snapshotForLlm', () => {
  test('is plain JSON with the board, the cards, a short log and the legal actions', () => {
    const game = opponentMainPhase();
    const snap = snapshotForLlm(game, 1);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);   // serializable, no class instances
    expect(snap.phase).toBe('MAIN');
    expect(snap.yourTurn).toBe(true);
    expect(snap.you.pokemon).toBe('Gengar');
    expect(snap.enemy.pokemon).toBe('Charizard');
    expect(snap.recentLog.length).toBeLessThanOrEqual(3);
    expect(snap.legalActions.length).toBeGreaterThan(0);
    for (const id of snap.you.hand) expect(snap.cards[id]).toBeDefined();
    expect(snap.cards[snap.you.hand[0]].effect).toEqual(expect.any(String));
  });

  test('hides the other player\'s hand and deck order', () => {
    const game = opponentMainPhase();
    const snap = snapshotForLlm(game, 1);
    expect(snap.enemy.hand).toMatch(/hidden/);
    const text = JSON.stringify(snap);
    for (const c of game.player(0).hand) expect(text).not.toContain(`"${c.id}"`);
  });

  test('legal actions are only ones the engine allows right now', () => {
    const game = opponentMainPhase();
    const snap = snapshotForLlm(game, 1);
    expect(snap.legalActions.map(a => a.actionType)).toContain('END_MAIN');
    for (const a of snap.legalActions) {
      const { note, ...action } = a;   // eslint-disable-line no-unused-vars
      expect(game.canDo(action, 1)).toBe(true);
    }
  });

  test('includes the pending attack while the opponent is defending', () => {
    const game = Game.create({ cardData, pokemon: ['charizard', 'gengar'], rng: mulberry32(5) });
    game.dispatch({ actionType: 'SETUP_DONE' }, 0);
    game.dispatch({ actionType: 'SETUP_DONE' }, 1);
    const me = game.player(0);
    const attack = me.deck.cards.find(c => c.isAttackMove() && c.apCost <= 5);
    me.mat.attackMoves.push(attack);
    me.ap = 20;
    game.dispatch({ actionType: 'END_MAIN' }, 0);
    game.dispatch({ actionType: 'ATTACK', moveId: attack.id, target: 'opponent' }, 0);
    const snap = snapshotForLlm(game, 1);
    expect(snap.phase).toBe('DEFENSE');
    expect(snap.pendingAttack).toMatchObject({ attackedBy: 'enemy', card: attack.id });
    expect(snap.legalActions.map(a => a.actionType)).toContain('NO_DEFENSE');
  });
});

describe('answer parsing', () => {
  test('extractJson reads plain JSON, code fences and JSON surrounded by prose', () => {
    expect(extractJson('{"actionType":"END_MAIN"}')).toEqual({ actionType: 'END_MAIN' });
    expect(extractJson('```json\n{"actionType":"END_MAIN"}\n```')).toEqual({ actionType: 'END_MAIN' });
    expect(extractJson('Sure! Here is my move: {"actionType":"END_MAIN","reasoning":"go"} Good luck.')).toMatchObject({ actionType: 'END_MAIN' });
  });

  test('extractJson rejects text with no JSON or broken JSON', () => {
    expect(() => extractJson('I will attack!')).toThrow(/JSON/);
    expect(() => extractJson('{"actionType": }')).toThrow(/malformed/);
    expect(() => extractJson(undefined)).toThrow();
  });

  test('matchLegalAction accepts only legal moves and returns the engine\'s own object', () => {
    const legal = [
      { actionType: 'ATTACK', moveId: 'hex', target: 'opponent', note: 'x' },
      { actionType: 'DEFEND', moveId: 'fly' },
      { actionType: 'DEFEND', moveId: 'fly', options: { rockyHelmet: true } },
      { actionType: 'ALLOCATE_STAT', target: 'attack' },
      { actionType: 'ALLOCATE_STAT', target: 'defense' },
      { actionType: 'END_MAIN' }
    ];
    expect(matchLegalAction({ actionType: 'ATTACK', moveId: 'hex', target: 'opponent', reasoning: 'r' }, legal))
      .toEqual({ actionType: 'ATTACK', moveId: 'hex', target: 'opponent' });             // note / reasoning stripped
    expect(matchLegalAction({ actionType: 'ATTACK', moveId: 'hex' }, legal)).not.toBeNull(); // target may be left out when unambiguous
    expect(matchLegalAction({ actionType: 'DEFEND', moveId: 'fly' }, legal)).toEqual({ actionType: 'DEFEND', moveId: 'fly' });
    expect(matchLegalAction({ actionType: 'DEFEND', moveId: 'fly', options: { rockyHelmet: true } }, legal).options).toEqual({ rockyHelmet: true });
    expect(matchLegalAction({ actionType: 'DEFEND', moveId: 'fly', options: { rockyHelmet: false } }, legal)).toEqual({ actionType: 'DEFEND', moveId: 'fly' });
    expect(matchLegalAction({ actionType: 'ALLOCATE_STAT', target: 'defense' }, legal)).toMatchObject({ target: 'defense' });
    // not legal
    expect(matchLegalAction({ actionType: 'ATTACK', moveId: 'ember', target: 'opponent' }, legal)).toBeNull();
    expect(matchLegalAction({ actionType: 'LEVEL_UP' }, legal)).toBeNull();
    expect(matchLegalAction({ actionType: 'DEFEND', moveId: 'fly', options: { escapeRope: true } }, legal)).toBeNull();
    // ambiguous: which stat?
    expect(matchLegalAction({ actionType: 'ALLOCATE_STAT' }, legal)).toBeNull();
    expect(matchLegalAction(null, legal)).toBeNull();
    expect(matchLegalAction({ moveId: 'hex' }, legal)).toBeNull();
  });
});

describe('getLlmDecision', () => {
  test('sends a single-turn [system, user] request and returns the chosen legal action with its reasoning', async () => {
    const game = opponentMainPhase();
    const fetchImpl = answering('```json\n{"actionType":"END_MAIN","reasoning":"Nothing worth doing this turn."}\n```');
    const d = await getLlmDecision(game, { actor: 1, fetchImpl });
    expect(d.action).toEqual({ actionType: 'END_MAIN' });
    expect(d.reasoning).toBe('Nothing worth doing this turn.');
    expect(d.model).toBe('fake/model');

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/opponent');
    const body = JSON.parse(init.body);
    expect(body.messages.map(m => m.role)).toEqual(['system', 'user']);
    expect(body.messages[0].content).toBe(SYSTEM_PROMPT);
    expect(JSON.parse(body.messages[1].content).legalActions.length).toBeGreaterThan(0);
    expect(Object.keys(body)).toEqual(['messages']);   // no API key or model settings from the browser
    game.dispatch(d.action, 1);                         // and the engine accepts it
    expect(game.phase).toBe('ATTACK');
  });

  const failures = {
    'malformed JSON': () => answering('{"actionType": END_MAIN'),
    'prose only': () => answering('I think attacking is best.'),
    'an illegal move': () => answering('{"actionType":"ATTACK","moveId":"notACard","target":"opponent"}'),
    'a move that is legal for the other player only': () => answering('{"actionType":"DEFEND","moveId":"fly"}'),
    'an HTTP 429': () => jest.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: 'OpenRouter answered 429' }) })),
    'an HTTP 500 with no body': () => jest.fn(async () => ({ ok: false, status: 500, json: async () => { throw new Error('no body'); } })),
    'a network error': () => jest.fn(async () => { throw new Error('offline'); })
  };
  for (const [name, make] of Object.entries(failures)) {
    test(`throws (so the bot can fall back) on ${name}`, async () => {
      const game = opponentMainPhase();
      await expect(getLlmDecision(game, { actor: 1, fetchImpl: make() })).rejects.toThrow();
    });
  }

  test('gives up after the timeout', async () => {
    const game = opponentMainPhase();
    const hanging = jest.fn((url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); });
    }));
    const started = Date.now();
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: hanging, timeoutMs: 50 })).rejects.toThrow(/did not answer within/);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test('is switched off for the game after 3 failures in a row, until reset', async () => {
    const game = opponentMainPhase();
    const bad = answering('nonsense');
    expect(isLlmBreakerOpen(game)).toBe(false);
    for (let i = 0; i < 3; i++) {
      expect(isLlmBreakerOpen(game)).toBe(false);   // still on before each of the 3 failures
      await expect(getLlmDecision(game, { actor: 1, fetchImpl: bad })).rejects.toThrow();
    }
    expect(bad).toHaveBeenCalledTimes(3);
    expect(isLlmBreakerOpen(game)).toBe(true);      // the UI flips the toggle to Offline Bot on this
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: bad })).rejects.toThrow(/switched off/);
    expect(bad).toHaveBeenCalledTimes(3);   // no more requests
    resetLlmBreaker(game);
    expect(isLlmBreakerOpen(game)).toBe(false);
    const good = answering('{"actionType":"END_MAIN"}');
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: good })).resolves.toBeDefined();
  });

  test('a success resets the failure count', async () => {
    const game = opponentMainPhase();
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: answering('x') })).rejects.toThrow();
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: answering('x') })).rejects.toThrow();
    await getLlmDecision(game, { actor: 1, fetchImpl: answering('{"actionType":"END_MAIN"}') });
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: answering('x') })).rejects.toThrow(/JSON/);
    await expect(getLlmDecision(game, { actor: 1, fetchImpl: answering('x') })).rejects.toThrow(/JSON/);   // not "switched off" yet
  });
});

describe('getOpponentDecision (LLM first, offline bot as the safety net)', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); });

  test('uses the LLM answer when it is legal', async () => {
    const game = opponentMainPhase();
    global.fetch = answering('{"actionType":"END_MAIN","reasoning":"Go to attack."}');
    const d = await getOpponentDecision(game, { actor: 1, llm: {} });
    expect(d).toMatchObject({ source: 'llm', action: { actionType: 'END_MAIN' }, reasoning: 'Go to attack.' });
  });

  test('falls back to a random LEGAL move (and warns) when the LLM fails', async () => {
    const game = opponentMainPhase();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    for (const bad of [
      answering('garbage'),
      jest.fn(async () => { throw new Error('offline'); }),
      jest.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: 'rate limited' }) })),
      answering('{"actionType":"ATTACK","moveId":"x","target":"opponent"}')
    ]) {
      global.fetch = bad;
      resetLlmBreaker(game);
      const d = await getOpponentDecision(game, { actor: 1, llm: {}, rng: mulberry32(9) });
      expect(d.source).toBe('fallback');
      expect(d.warning).toEqual(expect.any(String));
      expect(game.canDo(d.action, 1)).toBe(true);
    }
    expect(warn).toHaveBeenCalled();
  });

  test('without the llm option it is the offline bot and never calls fetch', async () => {
    const game = opponentMainPhase();
    global.fetch = jest.fn();
    const d = await getOpponentDecision(game, { actor: 1, delayMs: 0, rng: mulberry32(2) });
    expect(d.source).toBe('mock');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('a whole game with an LLM that always answers badly still finishes (the bot takes over)', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    global.fetch = answering('not json');
    const game = Game.create({ cardData, pokemon: ['pikachu', 'umbreon'], rng: mulberry32(21) });
    const rng = mulberry32(77);
    let guard = 0;
    while (!game.winner && guard++ < 1500) {
      const actor = game.phase === 'SETUP' ? (game.state.setupReady[0] ? 1 : 0) : game.decisionMaker();
      const d = await getOpponentDecision(game, { actor, delayMs: 0, rng, llm: actor === 1 ? {} : null });
      game.dispatch(d.action, actor);
    }
    expect(game.winner).not.toBeNull();
  }, 120000);
});

describe('/api/opponent proxy (server side)', () => {
  const messages = [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }];
  // the proxy logs upstream problems for the host's log viewer; keep the test output clean
  beforeEach(() => { jest.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { jest.restoreAllMocks(); });
  const ok = (content = '{"actionType":"END_MAIN"}', model = 'nvidia/nemotron-3.5-lightning:free') =>
    jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ model, choices: [{ message: { content } }] }) }));

  test('GET status says whether a key is configured, without revealing it', () => {
    expect(getStatus({})).toEqual({ configured: false, model: DEFAULT_MODEL });
    expect(getStatus({ OPENROUTER_API_KEY: '' }).configured).toBe(false);
    expect(getStatus({ OPENROUTER_API_KEY: '   ' }).configured).toBe(false);
    expect(getStatus(undefined).configured).toBe(false);
    const ready = getStatus({ OPENROUTER_API_KEY: 'sk-secret', OPENROUTER_MODEL: 'openai/gpt-4o-mini' });
    expect(ready).toEqual({ configured: true, model: 'openai/gpt-4o-mini' });
    expect(JSON.stringify(ready)).not.toContain('sk-secret');
  });

  test('refuses to run without a server-side API key', async () => {
    const r = await handleOpponentRequest({ messages }, {}, ok());
    expect(r.status).toBe(500);
    expect(r.body.error).toMatch(/OPENROUTER_API_KEY/);
  });

  test('rejects anything that is not exactly [system, user]', async () => {
    const env = { OPENROUTER_API_KEY: 'k' };
    expect((await handleOpponentRequest(null, env, ok())).status).toBe(400);
    expect((await handleOpponentRequest({ messages: [messages[1]] }, env, ok())).status).toBe(400);
    expect((await handleOpponentRequest({ messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] }, env, ok())).status).toBe(400);
  });

  test('calls OpenRouter with the configured model, the backup + openrouter/free fallbacks and the fixed generation settings', async () => {
    const fetchImpl = ok();
    const r = await handleOpponentRequest({ messages, temperature: 2, max_tokens: 9999, model: 'evil/model', reasoning: { enabled: true } }, { OPENROUTER_API_KEY: 'secret' }, fetchImpl);
    expect(r).toEqual({ status: 200, body: { content: '{"actionType":"END_MAIN"}', model: 'nvidia/nemotron-3.5-lightning:free' } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer secret');
    const sent = JSON.parse(init.body);
    expect(sent.model).toBe(DEFAULT_MODEL);
    expect(sent.models).toEqual([DEFAULT_MODEL, BACKUP_MODEL, FALLBACK_MODEL]);
    expect(sent.temperature).toBe(0.35);
    expect(sent.max_tokens).toBe(800);
    expect(sent.reasoning).toEqual({ enabled: false });   // "thinking" made free models time out
    expect(GENERATION).toEqual({ temperature: 0.35, max_tokens: 800, reasoning: { enabled: false } });
    expect(sent).not.toHaveProperty('top_p');
    expect(sent).not.toHaveProperty('top_k');
    expect(sent).not.toHaveProperty('frequency_penalty');
    expect(sent.messages).toEqual(messages);          // caller-supplied settings are ignored
  });

  test('OPENROUTER_MODEL changes the primary model; the fallback stays last', async () => {
    const fetchImpl = ok();
    await handleOpponentRequest({ messages }, { OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'openai/gpt-4o-mini' }, fetchImpl);
    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(sent.model).toBe('openai/gpt-4o-mini');
    expect(sent.models).toEqual(['openai/gpt-4o-mini', BACKUP_MODEL, FALLBACK_MODEL]);
    const same = ok();
    await handleOpponentRequest({ messages }, { OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: BACKUP_MODEL }, same);
    expect(JSON.parse(same.mock.calls[0][1].body).models).toEqual([BACKUP_MODEL, FALLBACK_MODEL]);   // no duplicates
  });

  test("passes OpenRouter's own error text back to the game and logs it", async () => {
    const env = { OPENROUTER_API_KEY: 'k' };
    const r = await handleOpponentRequest({ messages }, env, jest.fn(async () => ({
      ok: false, status: 503,
      json: async () => ({ error: { code: 503, message: 'Provider returned error', metadata: { raw: 'No endpoints available' } } })
    })));
    expect(r).toEqual({ status: 502, body: { error: 'OpenRouter answered 503: Provider returned error: No endpoints available' } });
    expect(console.error).toHaveBeenCalledWith('[opponent proxy] OpenRouter answered', 503, 'Provider returned error: No endpoints available');
  });

  test('says so when the model ran out of tokens before answering', async () => {
    const r = await handleOpponentRequest({ messages }, { OPENROUTER_API_KEY: 'k' }, jest.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({ model: 'some/model', choices: [{ finish_reason: 'length', message: { content: '' } }] })
    })));
    expect(r.status).toBe(502);
    expect(r.body.error).toMatch(/used all its tokens/);
  });

  test('maps upstream problems to short errors (and never leaks the key)', async () => {
    const env = { OPENROUTER_API_KEY: 'topsecret' };
    const limited = await handleOpponentRequest({ messages }, env, jest.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));
    expect(limited.status).toBe(429);
    const broken = await handleOpponentRequest({ messages }, env, jest.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    expect(broken.status).toBe(502);
    const empty = await handleOpponentRequest({ messages }, env, jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [] }) })));
    expect(empty.status).toBe(502);
    const down = await handleOpponentRequest({ messages }, env, jest.fn(async () => { throw new Error('ECONNRESET topsecret'); }));
    expect(down.status).toBe(502);
    for (const r of [limited, broken, empty, down]) expect(JSON.stringify(r)).not.toContain('topsecret');
  });
});
