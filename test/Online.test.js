/**
 * Online play runs the same game in two browsers from a shared seed and relays the actions. These tests
 * protect that idea: the same seed + the same actions must give an identical game, including reshuffles.
 */
const fs = require('node:fs');
const path = require('node:path');
const Game = require('../src/Game');
const { seededRng } = require('../src/SeededRng');
const { chooseRandomAction } = require('../src/Opponent');

const cardData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'cards.json'), 'utf8'));

const snapshot = (g) => JSON.stringify(g.state);

/** Play one whole game with a random bot on both seats; returns the actions in order. */
function playRandomGame(g, pick, maxActions = 4000) {
  const log = [];
  for (let n = 0; n < maxActions && !g.winner && g.phase !== 'GAME_OVER'; n++) {
    const actor = g.phase === 'SETUP' ? (g.state.setupReady[0] ? 1 : 0) : g.decisionMaker();
    const action = chooseRandomAction(g.getValidActions(actor), pick);
    g.dispatch(action, actor);
    log.push({ actor, action });
  }
  return log;
}

describe('online determinism', () => {
  test.each([1, 2, 3])('two games with seed %i stay identical through a whole match', (seed) => {
    const pokemon = ['pikachu', 'umbreon'];
    const host = Game.create({ cardData, pokemon, rng: seededRng(seed) });
    const guest = Game.create({ cardData, pokemon, rng: seededRng(seed) });
    expect(snapshot(guest)).toBe(snapshot(host));

    const pickRng = seededRng(seed + 100);
    const log = playRandomGame(host, pickRng);
    expect(log.length).toBeGreaterThan(20);
    for (const { actor, action } of log) guest.dispatch(action, actor);   // replay on the other "browser"
    expect(snapshot(guest)).toBe(snapshot(host));
  });

  test('checking moves (canDo / getValidActions) never changes the shared random state', () => {
    const pokemon = ['charizard', 'gengar'];
    const a = Game.create({ cardData, pokemon, rng: seededRng(7) });
    const b = Game.create({ cardData, pokemon, rng: seededRng(7) });
    for (let i = 0; i < 5; i++) { a.getValidActions(0); a.getValidActions(1); }   // only one side peeks
    const pickA = seededRng(9), pickB = seededRng(9);
    const logA = playRandomGame(a, pickA, 300);
    for (const { actor, action } of logA) b.dispatch(action, actor);
    expect(snapshot(b)).toBe(snapshot(a));
    void pickB;
  });
});
