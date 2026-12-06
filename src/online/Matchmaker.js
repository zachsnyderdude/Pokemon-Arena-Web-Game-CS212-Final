/**
 * Matchmaker.js: online play without any network code, so it can be tested directly.
 *
 * It does two jobs:
 *   1. Lobby: pairs players (Quick Match queue, or a 4-letter room code a friend types in).
 *   2. Referee: the engine is deterministic, so both players run the same game from a shared seed. Every
 *      action is also run on a server-side copy of the game here. An illegal action or an action from the
 *      wrong seat is refused, and the server knows when the game is over.
 *
 * A connection is { send(msg) }. The network layer (wsServer.js) calls connect / receive / close.
 *
 * Client -> server messages                         Server -> client messages
 *   { type:'quick',  pokemon }                        { type:'waiting', mode:'quick' | 'room', code? }
 *   { type:'create', pokemon }                        { type:'matched', code, token, seat, seed, pokemon:[seat0, seat1] }
 *   { type:'join',   code, pokemon }                  { type:'action', seat, action }       (the other player's move)
 *   { type:'leave' }                                  { type:'rejected', message }
 *   { type:'action', action }                        { type:'opponentLeft', graceMs } / { type:'opponentBack' }
 *   { type:'forfeit' }                                { type:'gameOver', winnerSeat, reason }
 *   { type:'resume', token }                          { type:'resumed', ...matched, log:[{ seat, action }] }
 *                                                     { type:'error', message }
 */
const crypto = require('node:crypto');
const Game = require('../Game');
const { seededRng } = require('../SeededRng');

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // no I or O (look like 1 and 0)
const DEFAULT_GRACE_MS = 60 * 1000;
const FINISHED_KEEP_MS = 5 * 60 * 1000;
const MAX_ACTIONS = 5000;                          // a safety cap on one match's action log

class Matchmaker {
  /**
   * @param {object} opts
   * @param {object} opts.cardData     parsed cards.json (the server-side game needs it)
   * @param {number} [opts.graceMs]    how long a disconnected player can come back before forfeiting
   * @param {Function} [opts.makeSeed] () => integer, the shared game seed
   * @param {Function} [opts.coin]     () => boolean, who gets seat 0
   * @param {Function} [opts.makeCode] () => room code
   */
  constructor({ cardData, graceMs = DEFAULT_GRACE_MS, makeSeed, coin, makeCode } = {}) {
    this.cardData = cardData;
    this.graceMs = graceMs;
    this.makeSeed = makeSeed || (() => crypto.randomInt(1, 2 ** 31));
    this.coin = coin || (() => crypto.randomInt(2) === 0);
    this.makeCode = makeCode || (() => Array.from({ length: 4 }, () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]).join(''));
    this.conns = new Map();     // connId -> { send, queued, roomCode, seat }
    this.queue = [];            // connIds waiting for a Quick Match: { connId, pokemon }
    this.rooms = new Map();     // code -> room
    this.tokens = new Map();    // token -> { code, seat }
  }

  // ── connection lifecycle ──────────────────────────────────────
  connect(connId, send) {
    this.conns.set(connId, { send, roomCode: null, seat: null });
  }

  close(connId) {
    const conn = this.conns.get(connId);
    if (!conn) return;
    this._dequeue(connId);
    const room = conn.roomCode && this.rooms.get(conn.roomCode);
    if (room) {
      if (room.status === 'waiting') {
        this._removeRoom(room)                       // the host left before anyone joined
      } else if (room.status === 'playing' && room.seats[conn.seat].connId === connId) {
        room.seats[conn.seat].connId = null;
        this._send(room, 1 - conn.seat, { type: 'opponentLeft', graceMs: this.graceMs });
        clearTimeout(room.timers[conn.seat]);
        room.timers[conn.seat] = setTimeout(() => this._finish(room, 1 - conn.seat, 'forfeit'), this.graceMs);
      }
    }
    this.conns.delete(connId);
  }

  // ── incoming messages ─────────────────────────────────────────
  receive(connId, msg) {
    const conn = this.conns.get(connId);
    if (!conn || !msg || typeof msg !== 'object') return;
    try {
      switch (msg.type) {
        case 'quick':   return this._quick(connId, msg);
        case 'create':  return this._create(connId, msg);
        case 'join':    return this._join(connId, msg);
        case 'leave':   return this._leave(connId);
        case 'action':  return this._action(connId, msg);
        case 'forfeit': return this._forfeit(connId);
        case 'resume':  return this._resume(connId, msg);
        case 'ping':    return undefined;
        default:        return conn.send({ type: 'error', message: 'Unknown message.' });
      }
    } catch (err) {
      conn.send({ type: 'error', message: err.message });
    }
  }

  // ── lobby ─────────────────────────────────────────────────────
  _checkPokemon(pokemon) {
    if (!Game.RULE_POKEMON.includes(pokemon)) throw new Error('Pick one of the four Pokémon first.');
  }

  _checkFree(connId) {
    const conn = this.conns.get(connId);
    const room = conn.roomCode && this.rooms.get(conn.roomCode);
    if (room && room.status === 'finished') conn.roomCode = null;      // the last match is over: free to play again
    else if (room) throw new Error('You are already in a match.');
    if (this.queue.some(q => q.connId === connId)) throw new Error('You are already in the queue.');
  }

  _quick(connId, { pokemon }) {
    this._checkPokemon(pokemon);
    this._checkFree(connId);
    const other = this.queue.shift();
    if (!other) {
      this.queue.push({ connId, pokemon });
      return this.conns.get(connId).send({ type: 'waiting', mode: 'quick' });
    }
    this._start([{ connId: other.connId, pokemon: other.pokemon }, { connId, pokemon }]);
  }

  _create(connId, { pokemon }) {
    this._checkPokemon(pokemon);
    this._checkFree(connId);
    let code;
    do { code = this.makeCode(); } while (this.rooms.has(code));
    const room = { code, status: 'waiting', host: { connId, pokemon }, timers: [null, null], log: [], seats: [], game: null };
    this.rooms.set(code, room);
    this.conns.get(connId).roomCode = code;
    this.conns.get(connId).send({ type: 'waiting', mode: 'room', code });
  }

  _join(connId, { code, pokemon }) {
    this._checkPokemon(pokemon);
    this._checkFree(connId);
    const room = this.rooms.get(String(code || '').trim().toUpperCase());
    if (!room || room.status !== 'waiting') throw new Error('No open room with that code.');
    this._start([{ connId: room.host.connId, pokemon: room.host.pokemon }, { connId, pokemon }], room);
  }

  _leave(connId) {
    this._dequeue(connId);
    const conn = this.conns.get(connId);
    const room = conn.roomCode && this.rooms.get(conn.roomCode);
    if (!room) return;
    if (room.status === 'waiting') { this._removeRoom(room); conn.roomCode = null; }
    else if (room.status === 'playing') this._forfeit(connId);
    else conn.roomCode = null;
  }

  _dequeue(connId) {
    this.queue = this.queue.filter(q => q.connId !== connId);
  }

  /** Two players are ready: pick the seed and the seats, build the server's copy of the game, tell both. */
  _start([a, b], existing) {
    const flip = this.coin();                                   // who goes first (seat 0 always does)
    const [s0, s1] = flip ? [a, b] : [b, a];
    const seed = this.makeSeed();
    const pokemon = [s0.pokemon, s1.pokemon];
    let code = existing && existing.code;
    if (!code) { do { code = this.makeCode(); } while (this.rooms.has(code)); }
    const room = existing || { code, timers: [null, null] };
    Object.assign(room, {
      status: 'playing', seed, pokemon, log: [],
      game: Game.create({ cardData: this.cardData, pokemon, rng: seededRng(seed) }),
      seats: [s0, s1].map(p => ({ connId: p.connId, token: crypto.randomUUID() })),
    });
    this.rooms.set(code, room);
    room.seats.forEach((seat, i) => {
      this.tokens.set(seat.token, { code, seat: i });
      const conn = this.conns.get(seat.connId);
      conn.roomCode = code;
      conn.seat = i;
      conn.send({ type: 'matched', code, token: seat.token, seat: i, seed, pokemon });
    });
  }

  // ── playing ───────────────────────────────────────────────────
  _roomOf(connId) {
    const conn = this.conns.get(connId);
    const room = conn.roomCode && this.rooms.get(conn.roomCode);
    if (!room || room.status !== 'playing') throw new Error('You are not in a running game.');
    return { room, seat: conn.seat };
  }

  _action(connId, { action }) {
    const { room, seat } = this._roomOf(connId);
    if (!action || typeof action.actionType !== 'string') throw new Error('Bad action.');
    if (room.log.length >= MAX_ACTIONS) throw new Error('This match is too long.');
    try {
      room.game.dispatch(action, seat);                         // the referee: illegal moves throw
    } catch (err) {
      return this.conns.get(connId).send({ type: 'rejected', message: err.message });
    }
    room.log.push({ seat, action });
    this._send(room, 1 - seat, { type: 'action', seat, action });
    if (room.game.winner || room.game.phase === 'GAME_OVER') {
      const winnerSeat = room.game.state.player1 === room.game.state.winner ? 0 : 1;
      this._finish(room, winnerSeat, 'victory');
    }
  }

  _forfeit(connId) {
    const { room, seat } = this._roomOf(connId);
    this._finish(room, 1 - seat, 'forfeit');
  }

  _resume(connId, { token }) {
    const entry = this.tokens.get(token);
    const room = entry && this.rooms.get(entry.code);
    if (!room) throw new Error('That game is no longer available.');
    const conn = this.conns.get(connId);
    const { seat } = entry;
    if (room.status !== 'playing') {
      return conn.send({ type: 'gameOver', winnerSeat: room.winnerSeat, reason: room.reason });
    }
    const old = room.seats[seat].connId;
    if (old && old !== connId && this.conns.has(old)) { this.conns.get(old).roomCode = null; }
    room.seats[seat].connId = connId;
    conn.roomCode = room.code;
    conn.seat = seat;
    clearTimeout(room.timers[seat]);
    conn.send({ type: 'resumed', code: room.code, token, seat, seed: room.seed, pokemon: room.pokemon, log: room.log });
    this._send(room, 1 - seat, { type: 'opponentBack' });
  }

  _finish(room, winnerSeat, reason) {
    if (room.status !== 'playing') return;
    room.status = 'finished';
    room.winnerSeat = winnerSeat;
    room.reason = reason;
    room.timers.forEach(clearTimeout);
    this._send(room, 0, { type: 'gameOver', winnerSeat, reason });
    this._send(room, 1, { type: 'gameOver', winnerSeat, reason });
    room.cleanup = setTimeout(() => this._removeRoom(room), FINISHED_KEEP_MS);
    if (room.cleanup.unref) room.cleanup.unref();
  }

  _send(room, seat, msg) {
    const id = room.seats[seat] && room.seats[seat].connId;
    const conn = id && this.conns.get(id);
    if (conn) conn.send(msg);
  }

  _removeRoom(room) {
    clearTimeout(room.cleanup);
    room.timers.forEach(clearTimeout);
    this.rooms.delete(room.code);
    room.seats.forEach(s => {
      this.tokens.delete(s.token);
      const conn = s.connId && this.conns.get(s.connId);
      if (conn && conn.roomCode === room.code) conn.roomCode = null;
    });
    const host = room.host && this.conns.get(room.host.connId);
    if (host && host.roomCode === room.code) host.roomCode = null;
  }

  /** How many players are waiting / playing (for /api/online). */
  stats() {
    let playing = 0;
    for (const r of this.rooms.values()) if (r.status === 'playing') playing++;
    return { waiting: this.queue.length, rooms: this.rooms.size, playing };
  }
}

module.exports = { Matchmaker };
