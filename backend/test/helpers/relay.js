const http = require('node:http');

// A relay for tests that says yes to everything and lets a mirror wait. The real one needs a newer Node than the mirror, so what both
// say to each other is tested in relay/test/way.test.js.
//
//   const relay = await startRelay(t);
//   relay.asked                                   -> [{ path, body, headers }]
//   relay.answers['/1/login'] = () => [403, {}]   -> another answer. Without a list nothing comes at all
//   relay.bring(letter)                           -> the waiting question is answered with it
const startRelay = async (t) => {
  const relay = { asked: [], answers: {} };
  let waiting = null;
  const usual = {
    '/1/hello': () => [200, { question: 'q' }],
    '/1/login': () => [200, { session: 's' }],
    '/1/phones': () => [200, {}],
    '/1/leave': () => [200, {}],
    '/1/letters': ({ wait }) => (wait ? new Promise((resolve) => { waiting = resolve; }) : [200, { letters: [] }]),
  };
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (part) => { text += part; }).on('end', async () => {
      const body = JSON.parse(text);
      relay.asked.push({ path: req.url, body, headers: req.headers });
      const answer = await (relay.answers[req.url] ?? usual[req.url])(body);
      if (!answer) return req.socket.destroy();
      return res.writeHead(answer[0], { 'Content-Type': 'application/json' }).end(typeof answer[1] === 'string' ? answer[1] : JSON.stringify(answer[1]));
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  relay.url = `http://127.0.0.1:${server.address().port}`;
  relay.bring = (...letters) => waiting([200, { letters }]);
  relay.paths = () => relay.asked.map(({ path, body }) => (path === '/1/letters' && body.wait ? 'waits' : path.slice(3)));
  return relay;
};

const until = async (isSo) => {
  for (let tries = 0; tries < 400; tries += 1) {
    const value = await isSo();
    if (value) return value;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error(`It did not happen: ${isSo}`);
};

module.exports = { startRelay, until };
