const http = require('node:http');
const test = require('node:test');
const assert = require('node:assert/strict');

const { createHttp } = require('../src/live');

// A real server on a random port: { status, headers, body } for every request, or nothing at all.
const startServer = async (t, answer) => {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ url: req.url, headers: req.headers });
    if (answer) {
      res.writeHead(answer.status ?? 200, answer.headers);
      res.end(answer.body ?? '{}');
    }
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return { url: `http://127.0.0.1:${server.address().port}/`, requests };
};

test('a request says which app asks and where its project is, and nothing that leads to the user', async (t) => {
  const { url, requests } = await startServer(t, { body: '{"ok":true}' });
  assert.deepEqual(await createHttp().getJson(url, { params: { a: 1 } }), { ok: true });
  assert.match(requests[0].headers['user-agent'], /^Mirrorial\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/fubl84\/Mirrorial\)$/);
  assert.equal(requests[0].url, '/?a=1');
});

[
  [401, 'auth'], [403, 'auth'], [429, 'limit'], [500, 'network'], [503, 'network'], [400, 'format'], [404, 'format'],
].forEach(([status, kind]) => {
  test(`HTTP ${status} is ${kind}`, async (t) => {
    const { url } = await startServer(t, { status });
    await assert.rejects(createHttp().getJson(url), { name: 'ProviderError', kind, status });
  });
});

test('"Retry-After" is read in seconds and as a date', async (t) => {
  const waitFor = async (value) => {
    const { url } = await startServer(t, { status: 429, headers: { 'Retry-After': value } });
    return createHttp().getJson(url).catch((error) => error.retryAfterMs);
  };
  assert.equal(await waitFor('7200'), 7200 * 1000);
  const twoHours = await waitFor(new Date(Date.now() + 7200000).toUTCString());
  assert.ok(Math.abs(twoHours - 7200000) < 5000);
  assert.equal(await waitFor('soon'), 0);
});

test('a page instead of data, and an answer that is too large, cannot be read', async (t) => {
  const page = await startServer(t, { headers: { 'Content-Type': 'text/html' }, body: '<html>Please log in</html>' });
  await assert.rejects(createHttp().getJson(page.url), { kind: 'format', sample: '<html>Please log in</html>' });
  const large = await startServer(t, { body: JSON.stringify({ text: 'x'.repeat(700 * 1024) }) });
  await assert.rejects(createHttp().getJson(large.url), { kind: 'format' });
});

test('no server and no answer in time are a network problem', async (t) => {
  const { url } = await startServer(t, null);
  await assert.rejects(createHttp().getJson(url, { signal: AbortSignal.timeout(50) }), { kind: 'network' });
  await assert.rejects(createHttp().getJson('http://127.0.0.1:1/'), { kind: 'network' });
});
