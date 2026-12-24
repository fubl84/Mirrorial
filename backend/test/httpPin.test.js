const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { TOKEN } = require('./helpers/server');
const { deviceKeyOf } = require('../src/security');

// The PIN of the family over HTTP. It stands in for the access code wherever a person types it, and nobody gets it from a device
// that is logged in. Waiting, a broken file and a full disk are in pin.test.js, with a clock of the test.

const KEY = deviceKeyOf(TOKEN);
const PIN = '482913';
const NEW_PIN = '730164';
const WRONG = '591827';

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(async () => {
  await mirror.close();
  process.env.MIRRORIAL_ACCESS_TOKEN = TOKEN;
});

const asDevice = (method, urlPath, body) => mirror.request(method, urlPath, { token: KEY, body });
const choose = (code, pin, token = KEY) => mirror.request('POST', '/api/security/pin', { token, body: { code, pin } });
const login = (code, from) => mirror.request('POST', '/api/security/login', { body: { code }, from });
const add = (code) => asDevice('POST', '/api/security/device-key', { code });
const withKeys = (code) => asDevice('POST', '/api/backup/with-keys', { code });
const hasPin = async () => (await mirror.request('GET', '/api/security/status')).json.hasPin;
const said = ({ status, json }) => [status, json.code];
const setPin = async () => assert.deepEqual((await choose(TOKEN, PIN)).json, { hasPin: true });
const lock = async (attempt) => { for (let count = 1; count <= 5; count += 1) assert.equal((await attempt(WRONG)).status, 403); };

test('the first PIN needs the access code: neither a stranger nor a device that is logged in can choose it', async () => {
  assert.equal(await hasPin(), false);
  assert.equal((await choose(TOKEN, PIN, '')).status, 401, 'also with the code, because somebody who has it can log in first');
  for (const code of [undefined, '', 'wrong', KEY, PIN, [TOKEN]]) assert.equal((await choose(code, PIN)).status, 403, `${code}`);
  assert.equal(await hasPin(), false);
  await setPin();
  assert.equal(await hasPin(), true);
  assert.equal((await asDevice('GET', '/api/state')).json.hasPin, true);
});

test('the PIN opens what the access code opened, and the access code still does', async () => {
  await setPin();
  const file = (await withKeys(PIN)).json;
  assert.ok(file.secrets['routes.google']);
  for (const code of [PIN, ' 482 913 ', TOKEN]) {
    assert.deepEqual((await login(code)).json, { deviceKey: KEY });
    assert.deepEqual((await add(code)).json, { deviceKey: KEY });
    assert.equal((await withKeys(code)).status, 200);
    assert.equal((await asDevice('POST', '/api/backup', { file, check: true, code })).status, 200);
  }
  assert.deepEqual(said(await asDevice('POST', '/api/backup', { file, check: true, code: WRONG })), [403, 'code_wrong']);
});

test('the PIN alone is no login: only the key that the mirror gives for it is', async () => {
  await setPin();
  assert.equal((await mirror.request('GET', '/api/settings', { token: PIN })).status, 401);
  const { json } = await mirror.request('GET', '/api/security/status', { token: PIN });
  assert.deepEqual([json.authenticated, json.deviceKey], [false, undefined]);
  assert.equal((await mirror.request('GET', '/api/settings', { token: (await login(PIN)).json.deviceKey })).status, 200);
});

test('another PIN needs the old one or the access code, and then the old one is over', async () => {
  await setPin();
  assert.deepEqual(said(await choose(WRONG, NEW_PIN)), [403, 'code_wrong']);
  assert.deepEqual(said(await choose(undefined, NEW_PIN)), [403, 'code_wrong']);
  assert.equal((await choose(PIN, NEW_PIN)).status, 200);
  assert.deepEqual([(await add(PIN)).status, (await add(NEW_PIN)).status], [403, 200]);
  assert.equal((await choose(TOKEN, PIN)).status, 200, 'the access code is the way back for a PIN that was forgotten');
  assert.deepEqual([(await add(NEW_PIN)).status, (await add(PIN)).status], [403, 200]);
});

test('an easy PIN is refused with the reason, also the birthday of somebody who lives here', async () => {
  const { birthdate } = mirror.inFile('household').members.find((member) => member.birthdate);
  const [year, month, day] = birthdate.split('-');
  for (const [pin, code] of [['48291', 'pin_short'], ['geheim', 'pin_digits'], ['123456', 'pin_simple'], [`${day}${month}${year}`, 'pin_birthday'], [undefined, 'pin_short']]) {
    assert.deepEqual(said(await choose(TOKEN, pin)), [422, code]);
  }
  assert.equal(await hasPin(), false);
});

test('digits that are too few for a PIN are no try', async () => {
  await setPin();
  for (let count = 1; count <= 12; count += 1) assert.deepEqual(said(await login(count % 2 ? '48291' : '482 91')), [403, 'code_short']);
  for (const code of [PIN, TOKEN]) assert.equal((await login(code)).status, 200);
});

test('without a PIN six digits are no try, and the answer says that there is none', async () => {
  for (let count = 1; count <= 12; count += 1) assert.deepEqual(said(await login(WRONG)), [403, 'no_pin']);
  assert.equal((await login(TOKEN)).status, 200);
});

test('a stranger who tries PINs locks only strangers out, from every address, and the access code still opens', async () => {
  await setPin();
  const answers = [];
  for (let count = 1; count <= 5; count += 1) answers.push((await login(WRONG, `127.0.0.${count}`)).json);
  assert.deepEqual(answers.map(({ triesLeft }) => triesLeft), [4, 3, 2, 1, 0]);
  assert.equal(answers[4].waitSeconds, 15 * 60);
  const locked = await login(PIN, '127.0.0.77');
  assert.deepEqual(said(locked), [429, 'pin_locked']);
  assert.ok(locked.json.waitSeconds > 14 * 60);

  assert.equal((await add(PIN)).status, 200, 'the family goes on');
  assert.equal((await withKeys(PIN)).status, 200);
  assert.deepEqual(said(await login(PIN)), [429, 'pin_locked'], 'and does not open it for the stranger');
  assert.equal((await login(TOKEN)).status, 200);
  assert.equal((await login(PIN)).status, 200, 'after the access code the PIN works at once');
});

test('somebody who tries PINs on a found phone locks them for the house, for all ways together, and the access code still opens', async () => {
  await setPin();
  const ways = [add, withKeys, (code) => choose(code, NEW_PIN), add, withKeys];
  for (const attempt of ways) assert.deepEqual(said(await attempt(WRONG)), [403, 'code_wrong']);
  for (const attempt of ways) assert.deepEqual(said(await attempt(PIN)), [429, 'pin_locked']);
  assert.equal((await login(PIN)).status, 200, 'a new device gets in all the same');
  assert.equal((await asDevice('GET', '/api/settings')).status, 200);
  assert.equal((await withKeys(TOKEN)).status, 200);
  assert.equal((await withKeys(PIN)).status, 200);
});

test('nothing that one can do with a found phone gives new tries: a restart, a backup file, an earlier state', async () => {
  await setPin();
  const file = (await asDevice('GET', '/api/backup')).json;
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; });
  await lock(add);
  await mirror.restart();
  assert.deepEqual(said(await add(PIN)), [429, 'pin_locked']);
  const { newest, states } = await mirror.states();
  assert.equal((await asDevice('POST', `/api/history/${states[1].id}/restore`, { newest })).status, 200);
  assert.equal((await asDevice('POST', '/api/backup', { file, newest: newest + 1 })).status, 200);
  await mirror.restart();
  assert.deepEqual(said(await add(PIN)), [429, 'pin_locked']);
  assert.equal((await withKeys(TOKEN)).status, 200);
  assert.equal((await withKeys(PIN)).status, 200, 'and the PIN is still the same');
});

test('many tries at the same moment, from many addresses, are not more than five', async () => {
  await setPin();
  const answers = await Promise.all(Array.from({ length: 60 }, (_, index) => login(String(600000 + index), `127.0.0.${index + 1}`)));
  const count = (code) => answers.filter(({ json }) => json.code === code).length;
  assert.deepEqual([count('code_wrong'), count('pin_locked')], [5, 55]);
});

test('ten wrong access codes from one address close it for the access code, and not for the PIN and not for others', async () => {
  await setPin();
  for (let count = 1; count <= 10; count += 1) assert.deepEqual(said(await login(`not-the-code-${count}`)), [403, 'code_wrong']);
  assert.deepEqual(said(await login(TOKEN)), [429, 'too_many_tries']);
  assert.equal((await login(TOKEN, '127.0.0.9')).status, 200);
  assert.equal((await login(PIN)).status, 200);
});

test('with another access code all devices are out, and the PIN brings them in again', async () => {
  await setPin();
  process.env.MIRRORIAL_ACCESS_TOKEN = 'another-code-of-the-house';
  await mirror.restart();
  assert.equal((await asDevice('GET', '/api/settings')).status, 401);
  const { deviceKey } = (await login(PIN)).json;
  assert.notEqual(deviceKey, KEY);
  assert.equal((await mirror.request('GET', '/api/settings', { token: deviceKey })).status, 200);
});

// Every address that can be read, also those that somebody adds later.
const readable = () => require('../index').app._router.stack.flatMap(({ route }) => (route?.methods.get && typeof route.path === 'string' && route.path.startsWith('/api') ? [route.path] : []));
const filesIn = (folder) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));

test('neither the PIN nor its hash is in an answer, a backup, an earlier state or the log', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.map((part) => part?.stack ?? String(part)).join(' ')));
  const written = t.mock.method(process.stdout, 'write', process.stdout.write);
  const pins = [PIN, NEW_PIN];
  const answers = [await choose(TOKEN, PIN), await choose(PIN, NEW_PIN), await choose(PIN, '123456'), await login(PIN), await login(NEW_PIN), await add(PIN), await withKeys(NEW_PIN), await withKeys(PIN)];
  answers.push(await mirror.request('POST', '/api/security/login', { body: `{"code":"${PIN}"` }), await mirror.request('POST', '/api/security/pin', { token: KEY, body: `${PIN}` }));
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; });

  const { salt, hash } = mirror.inFile('pin');
  for (const urlPath of [...readable().map((each) => each.replace(/:\w+/g, 'pin.json')), '/api/settings/old-copies/..%2Fpin.json', '/preview/..%2F..%2Fpin.json', '/pin.json']) answers.push(await asDevice('GET', urlPath));
  answers.push(await asDevice('DELETE', '/api/settings/old-copies/pin.json'), await asDevice('PUT', '/api/settings', { pin: PIN }));
  const log = [...lines, ...written.mock.calls.map(({ arguments: [text] }) => `${text}`)].join('\n');
  assert.match(log, /security\/login/, 'the log was looked at');
  for (const secret of [...pins, salt, hash]) {
    for (const { text, headers } of answers) assert.ok(!`${text}${JSON.stringify(headers)}`.includes(secret));
    assert.ok(!log.includes(secret));
    const holding = filesIn(mirror.dir).filter((file) => fs.readFileSync(file, 'utf8').includes(secret)).map((file) => path.basename(file));
    assert.deepEqual(holding, pins.includes(secret) ? [] : ['pin.json']);
  }
});
