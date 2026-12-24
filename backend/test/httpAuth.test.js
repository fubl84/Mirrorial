const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer } = require('./helpers/server');

// These tests talk to the real app over a real socket. The peer is always 127.0.0.1, so "remote" behaviour is
// produced with trustLocal=false (the same switch an operator uses) and with Host/Origin headers.

let server;
test.before(async () => { server = await startServer({ trustLocal: false }); });
test.after(async () => { await server.close(); });

test('a request without a token is refused, with a hint for the remote UI', async () => {
  const res = await server.request('GET', '/api/settings');
  assert.equal(res.status, 401);
  assert.equal(res.json.authRequired, true);
  assert.match(res.headers['www-authenticate'], /Bearer/);
});

test('a wrong token is refused and the answer does not echo it', async () => {
  const res = await server.request('GET', '/api/settings', { token: 'definitely-the-wrong-token' });
  assert.equal(res.status, 401);
  assert.doesNotMatch(res.text, /definitely-the-wrong-token/);
});

test('the right token opens the API, and responses are never cached', async () => {
  const res = await server.request('GET', '/api/settings', { token: server.token });
  assert.equal(res.status, 200);
  assert.equal(res.headers['cache-control'], 'no-store');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined);
});

// Every route that the app has, so a new one cannot be forgotten here.
const routesOf = ({ app }) => app._router.stack.filter(({ route }) => route?.path.startsWith?.('/api/'))
  .flatMap(({ route }) => Object.keys(route.methods).map((method) => [method.toUpperCase(), route.path]));

test('every route but the public ones refuses a request without a token', async () => {
  const PUBLIC = ['/api/security/status', '/api/security/login', '/api/auth/google/start', '/api/auth/google/callback'];
  const routes = routesOf(require('../index')).filter(([, route]) => !PUBLIC.includes(route));
  assert.ok(routes.length > 30, `${routes.length} routes`);
  for (const [method, route] of routes) {
    const res = await server.request(method, route.replace(/:\w+/g, 'x'), { body: method === 'GET' ? undefined : {} });
    assert.equal(res.status, 401, `${method} ${route}`);
  }
});

test('only the security status, the login and the two OAuth browser steps are public', async () => {
  const status = await server.request('GET', '/api/security/status');
  assert.equal(status.status, 200);
  assert.equal(status.json.authenticated, false);
  assert.equal(status.json.authRequired, true);

  const authed = await server.request('GET', '/api/security/status', { token: server.token });
  assert.equal(authed.json.authenticated, true);
  assert.equal(authed.json.method, 'token');

  const login = await server.request('POST', '/api/security/login', { body: {} });
  assert.deepEqual([login.status, login.json.code], [403, 'code_wrong'], 'nobody gets in without the PIN or the token');

  // Public paths are reachable without a token (they have their own one-time protection) ...
  const callback = await server.request('GET', '/api/auth/google/callback');
  assert.equal(callback.status, 400, 'no state, no code: refused by the handler, not by the auth layer');
  const start = await server.request('GET', '/api/auth/google/start');
  assert.equal(start.status, 401, 'no ticket: refused by the handler');
  assert.match(start.text, /expired|sign-in/i);
});

test('the OAuth popup page never carries a wildcard target origin', async () => {
  const callback = await server.request('GET', '/api/auth/google/callback?code=x&state=nope');
  assert.equal(callback.status, 400);
  assert.doesNotMatch(callback.text, /postMessage\([^)]*['"]\*['"]/);
});

test('a bad token on a public path still reaches the handler, unauthenticated', async () => {
  const res = await server.request('GET', '/api/security/status', { token: 'wrong-wrong-wrong-wrong' });
  assert.equal(res.status, 200);
  assert.equal(res.json.authenticated, false);
});
