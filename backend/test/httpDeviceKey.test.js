const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { TOKEN } = require('./helpers/server');
const { deviceKeyOf } = require('../src/security');

// A device keeps a key and not the access code. Here somebody has found a device that is logged in: the key opens the admin, and
// there is no way from it to the code or to the backup file with keys.

const KEY = deviceKeyOf(TOKEN);
const ANOTHER_CODE = 'another-code-of-the-house';

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(async () => {
  await mirror.close();
  process.env.MIRRORIAL_ACCESS_TOKEN = TOKEN;
});

const asDevice = (method, urlPath, body) => mirror.request(method, urlPath, { token: KEY, body });
const status = async (token) => (await mirror.request('GET', '/api/security/status', { token })).json;
const add = (code, token = KEY) => mirror.request('POST', '/api/security/device-key', { token, body: { code } });
const withKeys = (code) => asDevice('POST', '/api/backup/with-keys', { code });

test('the access code brings the key, as often as somebody asks, and the key brings itself', async () => {
  const answers = await Promise.all([status(TOKEN), status(TOKEN)]);
  assert.deepEqual(answers, Array(2).fill({ authenticated: true, method: 'token', authRequired: false, hasPin: false, deviceKey: KEY }));
  assert.match(KEY, /^[0-9a-f]{64}$/);
  assert.deepEqual(await status(KEY), { authenticated: true, method: 'device', authRequired: false, hasPin: false, deviceKey: KEY });
});

test('nobody else gets the key', async () => {
  for (const token of ['', 'not-the-code-of-this-house', KEY.slice(1), KEY.toUpperCase()]) {
    assert.deepEqual(await status(token), { authenticated: false, method: null, authRequired: true, hasPin: false }, token);
  }
});

test('the key opens the admin: reading, saving, the earlier states and the normal backup file', async () => {
  const { sections: { mirror: { revision, value } } } = (await asDevice('GET', '/api/settings')).json;
  value.theme.accentColor = '#123456';
  assert.equal((await asDevice('PUT', '/api/settings', { mirror: { revision, value } })).status, 200);
  for (const path of ['/api/state', '/api/history', '/api/backup', '/api/calendars', '/api/settings/old-copies']) assert.equal((await asDevice('GET', path)).status, 200, path);
});

test('scripts and a display on another device go on with the access code', async () => {
  assert.equal((await mirror.request('GET', '/api/settings', { token: TOKEN })).status, 200);
  assert.equal((await mirror.request('GET', '/api/display/context', { token: TOKEN })).status, 200);
});

test('the key is not the code: no file with keys, no loading of one, no other device', async () => {
  const { json: file } = await mirror.ask('POST', '/api/backup/with-keys', { code: TOKEN });
  const answers = [await withKeys(KEY), await asDevice('POST', '/api/backup', { file, check: true, code: KEY }), await add(KEY)];
  assert.deepEqual(answers.map((answer) => [answer.status, answer.json.code]), Array(3).fill([403, 'code_wrong']));
});

test('another device is added with the access code only', async () => {
  for (const code of ['', undefined, 'wrong', 7, [TOKEN], { value: TOKEN }]) {
    const { status: said, json } = await add(code);
    assert.deepEqual([said, json], [403, { error: 'No other device was added', details: 'This is neither the PIN nor the access code of the mirror.', code: 'code_wrong' }], JSON.stringify(code));
  }
  await add(TOKEN); // the count begins again
  const { status: said, json, headers } = await add(` ${TOKEN} `);
  assert.deepEqual([said, json, headers['cache-control']], [200, { deviceKey: KEY }, 'no-store']);
  assert.equal((await add(TOKEN, '')).status, 401, 'the code does not stand in for the login');
  for (const method of ['GET', 'PUT']) assert.equal((await asDevice(method, '/api/security/device-key', method === 'PUT' ? { code: TOKEN } : undefined)).status, 404);
});

test('the tries for another device and for the backup file are the same ten', async () => {
  for (let count = 1; count <= 5; count += 1) assert.deepEqual([(await add('a')).status, (await withKeys('b')).status], [403, 403]);
  for (const answer of [await add(TOKEN), await withKeys(TOKEN)]) assert.deepEqual([answer.status, answer.json.code], [429, 'too_many_tries']);
  assert.equal((await asDevice('GET', '/api/settings')).status, 200, 'and nothing else is closed');
});

test('many wrong codes at the same moment are not more tries than ten', async () => {
  const answers = await Promise.all(Array.from({ length: 40 }, (_, index) => (index % 2 ? add(`guess-${index}`) : withKeys(`guess-${index}`))));
  const count = (code) => answers.filter(({ json }) => json.code === code).length;
  assert.deepEqual([count('code_wrong'), count('too_many_tries')], [10, 30]);
});

test('somebody with the key cannot try codes at the login without an end', async () => {
  for (let time = 1; time <= 10; time += 1) {
    assert.equal((await status(`guess-number-${time}`)).authenticated, false);
    if (time < 10) assert.equal((await asDevice('GET', '/api/settings')).status, 200);
  }
  assert.equal((await mirror.request('GET', '/api/security/status', { token: TOKEN })).status, 429);
});

test('wrong tries of somebody else at the same address, as behind a proxy, do not lock a device out', async () => {
  for (let time = 1; time <= 12; time += 1) await status(`guess-number-${time}`);
  assert.equal((await mirror.request('GET', '/api/security/status', { token: 'one-more-guess' })).status, 429);
  assert.equal((await asDevice('GET', '/api/settings')).status, 200);
});

test('with another access code every device is logged out, and the login brings another key', async () => {
  process.env.MIRRORIAL_ACCESS_TOKEN = ANOTHER_CODE;
  await mirror.restart();
  for (const token of [KEY, TOKEN]) assert.equal((await mirror.request('GET', '/api/settings', { token })).json.code, 'code_wrong');
  const { deviceKey } = await status(ANOTHER_CODE);
  assert.notEqual(deviceKey, KEY);
  assert.equal((await mirror.request('GET', '/api/settings', { token: deviceKey })).status, 200);
});

test('with the same access code a restart logs nobody out', async () => {
  await mirror.restart();
  assert.equal((await asDevice('GET', '/api/settings')).status, 200);
});

// Every address that can be read, also those that somebody adds later.
const readable = () => require('../index').app._router.stack.flatMap(({ route }) => (route?.methods.get && typeof route.path === 'string' && route.path.startsWith('/api') ? [route.path] : []));

test('no answer and no line of the log gives the access code to somebody with the key', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.map((part) => part?.stack ?? String(part)).join(' ')));
  const written = t.mock.method(process.stdout, 'write', process.stdout.write);
  fs.writeFileSync(mirror.dataFile('access-token'), `${TOKEN}\n`); // as on a real mirror
  await add(TOKEN); // somebody of the house has just added a phone
  await withKeys(TOKEN);

  const paths = readable();
  assert.ok(paths.length > 15 && paths.includes('/api/settings'), paths.join(' '));
  const filled = paths.map((path) => path.replace(/:\w+/g, 'access-token'));
  const answers = [];
  for (const path of [...filled, '/api/settings/old-copies/..%2Faccess-token', '/preview/..%2F..%2Faccess-token', '/access-token']) answers.push([path, await asDevice('GET', path)]);
  for (const [method, path, body] of [
    ['DELETE', '/api/settings/old-copies/access-token'], ['DELETE', '/api/settings/old-copies/..%2Faccess-token'], ['PUT', '/api/secrets/access-token', { value: 'x' }],
    ['POST', '/api/security/device-key', '{"code":'], ['POST', '/api/security/device-key', {}], ['POST', '/api/backup/with-keys', {}], ['PUT', '/api/settings', { accessToken: 1 }],
  ]) answers.push([`${method} ${path}`, await asDevice(method, path, body)]);
  for (const [path, { text, headers }] of answers) assert.ok(!`${text}${JSON.stringify(headers)}`.includes(TOKEN), path);
  const all = [...lines, ...written.mock.calls.map(({ arguments: [text] }) => `${text}`)].join('\n');
  assert.match(all, /device-key/, 'the log was looked at');
  assert.ok(!all.includes(TOKEN) && !all.includes(KEY));
});
