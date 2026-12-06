/**
 * wsServer.js: puts the Matchmaker on a WebSocket at /ws (uses the `ws` library).
 * Adds what the Matchmaker should not care about: message size limit, a simple per-connection rate limit,
 * and a heartbeat (hosts like Render close idle sockets, and half-dead connections must be noticed).
 */
const crypto = require('node:crypto');
const { WebSocketServer } = require('ws');
const { Matchmaker } = require('./Matchmaker');

const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_MESSAGES_PER_SECOND = 20;
const HEARTBEAT_MS = 25 * 1000;

function attachOnline(httpServer, { cardData }) {
  const matchmaker = new Matchmaker({ cardData });
  const wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    ws.isAlive = true;
    let windowStart = Date.now();
    let count = 0;

    matchmaker.connect(id, (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); });

    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data) => {
      const now = Date.now();
      if (now - windowStart > 1000) { windowStart = now; count = 0; }
      if (++count > MAX_MESSAGES_PER_SECOND) return ws.close(1008, 'Too many messages');
      let msg;
      try { msg = JSON.parse(data.toString('utf8')); } catch { return; }
      matchmaker.receive(id, msg);
    });
    ws.on('close', () => matchmaker.close(id));
    ws.on('error', () => ws.terminate());
  });

  const beat = setInterval(() => {
    wss.clients.forEach(ws => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, HEARTBEAT_MS);
  wss.on('close', () => clearInterval(beat));
  if (beat.unref) beat.unref();

  return { matchmaker, wss };
}

module.exports = { attachOnline };
