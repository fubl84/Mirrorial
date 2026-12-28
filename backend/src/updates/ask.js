// Asks a backend on this mirror, the one that runs or the one in a trial.

const http = require('node:http');

const PATIENCE = 60000;

//   where   { port }, or { socketPath } for the one in a trial
//   -> { status, text }, status 0 when nobody answers
const ask = (where, path, token) => new Promise((resolve) => {
  const request = http.get({
    host: '127.0.0.1', ...where, path, timeout: PATIENCE, headers: { Host: '127.0.0.1', Authorization: `Bearer ${token}` },
  }, (answer) => {
    const chunks = [];
    answer.on('data', (chunk) => chunks.push(chunk));
    answer.on('end', () => resolve({ status: answer.statusCode, text: Buffer.concat(chunks).toString() }));
    answer.on('error', () => resolve({ status: 0, text: '' }));
  });
  request.on('timeout', () => request.destroy(new Error('silent')));
  request.on('error', () => resolve({ status: 0, text: '' }));
});

const askJson = async (...question) => {
  const { status, text } = await ask(...question);
  try {
    return status === 200 ? JSON.parse(text) : null;
  } catch (error) {
    return null;
  }
};

// Whoever has the card for the display has read the settings.
const hasCard = async (where, token) => {
  const answer = await askJson(where, '/api/display/context', token);
  return Boolean(answer?.card) && typeof answer.card === 'object';
};
const hasPage = async (where, token) => /<script/.test((await ask(where, '/', token)).text);
// When the display has drawn its first picture after a start. It says so itself.
const drawnAt = async (where, token) => (await askJson(where, '/api/display/status', token))?.updatedAt ?? null;

module.exports = { drawnAt, hasCard, hasPage };
