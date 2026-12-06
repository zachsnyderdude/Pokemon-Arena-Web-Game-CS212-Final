const fs = require('node:fs');
const path = require('node:path');
const { Matchmaker } = require('../src/online/Matchmaker');

const cardData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'cards.json'), 'utf8'));

/** A fake connection that records what the server sent it. */
function client(mm, id) {
  const inbox = [];
  mm.connect(id, m => inbox.push(m));
  return {
    inbox,
    send: m => mm.receive(id, m),
    last: type => [...inbox].reverse().find(m => m.type === type),
    close: () => mm.close(id),
  };
}

function setup(opts = {}) {
  let n = 0;
  const codes = ['ABCD', 'EFGH', 'JKLM'];
  return new Matchmaker({ cardData, makeSeed: () => 42, coin: () => true, makeCode: () => codes[n++ % codes.length], ...opts });
}

describe('Matchmaker lobby', () => {
  test('Quick Match pairs the first two players waiting', () => {
    const mm = setup();
    const a = client(mm, 'a'), b = client(mm, 'b'), c = client(mm, 'c');
    a.send({ type: 'quick', pokemon: 'pikachu' });
    expect(a.last('waiting').mode).toBe('quick');
    b.send({ type: 'quick', pokemon: 'gengar' });
    const ma = a.last('matched'), mb = b.last('matched');
    expect(ma.seed).toBe(42);
    expect(ma.pokemon).toEqual(['pikachu', 'gengar']);       // same list for both, ordered by seat
    expect(mb.pokemon).toEqual(ma.pokemon);
    expect([ma.seat, mb.seat].sort()).toEqual([0, 1]);
    c.send({ type: 'quick', pokemon: 'umbreon' });           // a third player keeps waiting
    expect(c.last('waiting')).toBeTruthy();
    expect(c.last('matched')).toBeUndefined();
  });

  test('room codes: create, join, and bad codes', () => {
    const mm = setup();
    const host = client(mm, 'h'), guest = client(mm, 'g'), late = client(mm, 'l');
    host.send({ type: 'create', pokemon: 'charizard' });
    const code = host.last('waiting').code;
    expect(code).toBe('ABCD');
    guest.send({ type: 'join', code: 'zzzz', pokemon: 'umbreon' });
    expect(guest.last('error').message).toMatch(/No open room/);
    guest.send({ type: 'join', code: 'abcd', pokemon: 'umbreon' });   // case-insensitive
    expect(host.last('matched')).toBeTruthy();
    expect(guest.last('matched').pokemon).toEqual(host.last('matched').pokemon);
    late.send({ type: 'join', code, pokemon: 'gengar' });             // the room is full now
    expect(late.last('error')).toBeTruthy();
  });

  test('rejects an unknown Pokémon and double queueing', () => {
    const mm = setup();
    const a = client(mm, 'a');
    a.send({ type: 'quick', pokemon: 'mew' });
    expect(a.last('error')).toBeTruthy();
    a.send({ type: 'quick', pokemon: 'gengar' });
    a.send({ type: 'quick', pokemon: 'gengar' });
    expect(a.inbox.filter(m => m.type === 'error')).toHaveLength(2);
  });

  test('leaving the queue or closing a waiting room removes it', () => {
    const mm = setup();
    const a = client(mm, 'a'), b = client(mm, 'b');
    a.send({ type: 'quick', pokemon: 'gengar' });
    a.send({ type: 'leave' });
    b.send({ type: 'quick', pokemon: 'gengar' });
    expect(b.last('matched')).toBeUndefined();
    b.send({ type: 'leave' });
    a.send({ type: 'create', pokemon: 'gengar' });
    a.close();
    expect(mm.rooms.size).toBe(0);
  });
});

describe('Matchmaker referee', () => {
  function started() {
    const mm = setup();
    const a = client(mm, 'a'), b = client(mm, 'b');
    a.send({ type: 'quick', pokemon: 'pikachu' });
    b.send({ type: 'quick', pokemon: 'gengar' });
    return { mm, players: [a, b] };       // coin() is true, so a (first in the queue) has seat 0
  }

  test('relays a legal action to the other player and refuses the wrong seat', () => {
    const { players: [a, b] } = started();
    expect(a.last('matched').seat).toBe(0);
    b.send({ type: 'action', action: { actionType: 'SETUP_DONE' } });       // legal in setup for either seat
    expect(a.last('action')).toEqual({ type: 'action', seat: 1, action: { actionType: 'SETUP_DONE' } });
    a.send({ type: 'action', action: { actionType: 'SETUP_DONE' } });
    // Now it is turn 1, seat 0's upkeep/main. Seat 1 trying to level up out of turn is refused.
    b.send({ type: 'action', action: { actionType: 'LEVEL_UP' } });
    expect(b.last('rejected')).toBeTruthy();
    expect(a.inbox.filter(m => m.type === 'action' && m.action.actionType === 'LEVEL_UP')).toHaveLength(0);
  });

  test('an illegal action is refused and not relayed', () => {
    const { players: [a, b] } = started();
    a.send({ type: 'action', action: { actionType: 'NOT_A_REAL_ACTION' } });
    expect(a.last('rejected')).toBeTruthy();
    expect(b.last('action')).toBeUndefined();
  });

  test('forfeit ends the game for both', () => {
    const { players: [a, b] } = started();
    a.send({ type: 'forfeit' });
    expect(a.last('gameOver')).toMatchObject({ winnerSeat: 1, reason: 'forfeit' });
    expect(b.last('gameOver')).toMatchObject({ winnerSeat: 1, reason: 'forfeit' });
  });

  describe('disconnects', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('forfeits after the grace period', () => {
      const { mm, players: [a, b] } = started();
      a.close();
      expect(b.last('opponentLeft').graceMs).toBe(mm.graceMs);
      jest.advanceTimersByTime(mm.graceMs + 10);
      expect(b.last('gameOver')).toMatchObject({ winnerSeat: 1, reason: 'forfeit' });
    });

    test('coming back in time resumes the game and replays the log', () => {
      const { mm, players: [a, b] } = started();
      const token = a.last('matched').token;
      b.send({ type: 'action', action: { actionType: 'SETUP_DONE' } });
      a.close();
      jest.advanceTimersByTime(mm.graceMs - 1000);
      const a2 = client(mm, 'a2');
      a2.send({ type: 'resume', token });
      const r = a2.last('resumed');
      expect(r.seat).toBe(0);
      expect(r.seed).toBe(42);
      expect(r.log).toEqual([{ seat: 1, action: { actionType: 'SETUP_DONE' } }]);
      expect(b.last('opponentBack')).toBeTruthy();
      jest.advanceTimersByTime(mm.graceMs * 2);
      expect(b.last('gameOver')).toBeUndefined();
    });

    test('an unknown token cannot resume', () => {
      const mm = setup();
      const c = client(mm, 'c');
      c.send({ type: 'resume', token: 'nope' });
      expect(c.last('error')).toBeTruthy();
    });
  });
});
