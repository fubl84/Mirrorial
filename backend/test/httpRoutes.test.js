const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer } = require('./helpers/server');

let server;
test.before(async () => { server = await startServer({ trustLocal: false }); });
test.after(async () => { await server.close(); });

const auth = () => ({ token: server.token });
const post = (route, body) => server.request('POST', route, { ...auth(), body });

test('the page can choose between four providers for the AI', async () => {
  const { status, json } = await server.request('GET', '/api/llm/providers', auth());
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(json.providers).sort(), ['anthropic', 'custom', 'google', 'openai']);
});

test('system commands: unknown commands are refused, and the burst limit applies', async () => {
  const unknown = await post('/api/system/format-disk', {});
  assert.equal(unknown.status, 400);
  assert.equal(unknown.json.code, 'no_such_command');

  let limited = null;
  for (let index = 0; index < 8 && !limited; index += 1) {
    const res = await post('/api/system/format-disk', {});
    if (res.status === 429) {
      limited = res;
    }
  }
  assert.ok(limited, 'the 5-per-minute limit on /api/system/* must kick in');
});

test('Google sign-in: the ticket is issued to an authenticated caller, works once, and is bound to the caller origin', async () => {
  const init = await server.request('POST', '/api/auth/google/init', { ...auth(), headers: { origin: 'http://192.168.1.20:5173' }, body: {} });
  assert.equal(init.status, 200);
  assert.match(init.json.ticket, /^[A-Za-z0-9_-]{20,}$/);
  assert.ok(init.json.startPath.includes(init.json.ticket));
  assert.doesNotMatch(init.json.startPath, new RegExp(server.token), 'the access token never appears in a URL');

  // First use passes the ticket check (it then stops because Google is not configured in this test).
  const first = await server.request('GET', init.json.startPath);
  assert.equal(first.status, 400);
  assert.match(first.text, /"code":"not_set_up"/);
  assert.match(first.text, /192\.168\.1\.20:5173/, 'the popup reports back to the origin that started the flow');

  // Second use: the ticket is gone.
  const second = await server.request('GET', init.json.startPath);
  assert.equal(second.status, 401);
});
