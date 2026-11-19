/**
 * Vercel serverless function: POST /api/opponent
 *
 * Receives { messages: [system, user] } from the game, calls OpenRouter with the API key from the
 * server-side environment variable OPENROUTER_API_KEY (set it in the Vercel project settings), and
 * returns { content, model }. The key is never sent to the browser.
 * The same code runs in the Vite dev server (client/vite.config.js), so local and deployed behave alike.
 */
const { handleOpponentRequest, getStatus } = require('../src/services/openrouterProxy');

module.exports = async function handler(req, res) {
  // GET = "is the LLM configured?" (the game asks once at start-up; never reveals the key)
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(getStatus(process.env));
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Use GET or POST.' });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const result = await handleOpponentRequest(body, process.env);
  return res.status(result.status).json(result.body);
};
