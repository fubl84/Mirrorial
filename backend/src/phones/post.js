// One question to the relay. It follows no redirect, and it takes no long answer: the relay is not trusted.

const http = require('node:http');
const https = require('node:https');

const MOST = 100_000; // letters of an answer. Ten closed notes are 20 000
const PATIENCE = 20_000; // ms, on top of what the relay is asked to wait
const KEEP_ALIVE = 60_000; // a router at home forgets a quiet connection, and nobody would notice

const agents = { 'http:': new http.Agent({ keepAlive: true, maxSockets: 2 }), 'https:': new https.Agent({ keepAlive: true, maxSockets: 2 }) };

//   wait    seconds that the relay may let pass before it answers
//   signal  ends it
//   -> { status, json }. Throws when there was no answer, or one that is no JSON
const post = (relay, path, body, { signature = '', session = '', wait = 0, signal } = {}) => new Promise((resolve, reject) => {
  const url = new URL(path, relay);
  const request = (url.protocol === 'https:' ? https : http).request(url, {
    method: 'POST',
    agent: agents[url.protocol],
    signal,
    headers: {
      'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...(signature && { 'X-Signature': signature }), ...(session && { Authorization: `Bearer ${session}` }),
    },
  }, (answer) => {
    let text = '';
    answer.setEncoding('utf8').on('data', (part) => {
      text += part;
      if (text.length > MOST) request.destroy(new Error('The answer is too long.'));
    }).on('end', () => {
      try { resolve({ status: answer.statusCode, json: JSON.parse(text) }); } catch { reject(new Error(`The answer ${answer.statusCode} is no JSON.`)); }
    }).on('error', reject);
  });
  const timer = setTimeout(() => request.destroy(new Error('There was no answer.')), wait * 1000 + PATIENCE);
  request.on('socket', (socket) => socket.setKeepAlive(true, KEEP_ALIVE));
  request.on('close', () => clearTimeout(timer));
  request.on('error', reject);
  request.end(body);
});

module.exports = { post };
