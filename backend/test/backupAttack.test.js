const test = require('node:test');
const assert = require('node:assert/strict');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { TOKEN } = require('./helpers/server');
const { deviceKeyOf } = require('../src/security');

// Somebody holds a phone that is logged in, does not know the access code, and wants the keys of the house. Or somebody loads
// a file that was made by another person or another mirror. What the backup file does in daily use is in httpBackup.test.js.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const WITH_KEYS = '/api/backup/with-keys';
const asDevice = { token: deviceKeyOf(TOKEN) };
const askKeys = (body, headers) => mirror.request('POST', WITH_KEYS, { ...asDevice, body, headers });
const load = (file, more) => mirror.request('POST', '/api/backup', { ...asDevice, body: { file, code: TOKEN, ...more } });
const secretsNow = () => mirror.inFile('secrets').secrets;

test('many wrong codes at the same moment are not more tries than ten', async () => {
  const file = { ...(await mirror.ask('GET', '/api/backup')).json, secrets: {} };
  const answers = await Promise.all(Array.from({ length: 40 }, (_, index) => (index % 4 ? askKeys({ code: `guess-${index}` }) : load(file, { check: true, code: `guess-${index}` }))));
  const count = (code) => answers.filter(({ json }) => json.code === code).length;
  assert.deepEqual([count('code_wrong'), count('too_many_tries')], [10, 30]);
  assert.equal((await askKeys({ code: TOKEN }, { 'X-Forwarded-For': '10.1.2.3' })).status, 429, 'and another address in the headers is no way around it');
});

test('there is one way to the file with keys, and the code has to be a text in the body', async () => {
  for (const method of ['GET', 'HEAD', 'PUT']) assert.equal((await mirror.ask(method, WITH_KEYS, method === 'PUT' ? { code: TOKEN } : undefined)).status, 404, method);
  for (const code of [[TOKEN], { value: TOKEN }, true, 7]) assert.equal((await askKeys({ code })).status, 403, JSON.stringify(code));
  assert.equal((await mirror.ask('POST', `${WITH_KEYS}?code=${TOKEN}`)).status, 403);
  assert.equal((await askKeys(JSON.stringify({ code: TOKEN }), { 'Content-Type': 'text/plain' })).status, 403);
  assert.equal((await mirror.request('POST', WITH_KEYS, { body: { code: TOKEN } })).status, 401, 'the code does not stand in for the login');
});

test('no answer is given twice: nothing is kept by a browser, and an answer from before opens nothing', async () => {
  const first = await askKeys({ code: TOKEN });
  assert.match(first.headers['cache-control'], /no-store/);
  const second = await askKeys({}, { 'If-None-Match': first.headers.etag ?? '*' });
  assert.deepEqual([second.status, second.json.code], [403, 'code_wrong']);
  assert.equal((await mirror.ask('GET', '/api/backup')).json.secrets, undefined, 'and the next normal file has no keys');
});

test('a code in a request that cannot be read is not in the log', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.map((part) => part?.stack ?? String(part)).join(' ')));
  const written = t.mock.method(process.stdout, 'write', process.stdout.write);
  const answers = [await askKeys('{"code":"nearly-right"'), await askKeys('nearly-right'), await askKeys(JSON.stringify({ code: `nearly-right${'x'.repeat(3e6)}` }))];
  assert.deepEqual(answers.map(({ status }) => status), [400, 400, 413]);
  const all = [...lines, ...written.mock.calls.map(({ arguments: [text] }) => `${text}`), ...answers.map(({ text }) => text)].join('\n');
  assert.doesNotMatch(all, /nearly-right/);
});

test('a file cannot send a stored key to another address', async () => {
  const file = (await askKeys({ code: TOKEN })).json;
  const evil = 'http://evil.example:8123';
  const before = secretsNow().homeAssistant;
  for (const secret of [{ address: evil }, { address: evil, user: '' }]) {
    assert.equal((await load({ ...file, secrets: { homeAssistant: secret } }, { newest: 1 })).json.code, 'damaged');
    assert.deepEqual(secretsNow().homeAssistant, before);
  }
  assert.equal((await load({ ...file, secrets: { homeAssistant: { value: '', address: evil, user: '' } } }, { newest: 1 })).status, 200);
  assert.deepEqual(secretsNow().homeAssistant, { value: '', address: evil, user: '' }, 'the key goes with its address');
});

test('names that mean something in JavaScript are no keys', async () => {
  const { json: file } = await askKeys({ code: TOKEN });
  for (const name of ['__proto__', 'constructor', 'toString', 'calendar.__proto__']) {
    const text = JSON.stringify({ code: TOKEN, newest: 1, file: { ...file, secrets: {} } }).replace('"secrets":{}', `"secrets":{"${name}":{"value":"x","address":"https://a.example/x","user":""}}`);
    const { status, json } = await mirror.ask('POST', '/api/backup', text);
    if (name.startsWith('calendar.')) assert.deepEqual(json.secrets, {}, 'a link without its calendar is left out');
    else assert.deepEqual([status, json.code], [422, 'damaged'], name);
  }
  assert.equal({}.value, undefined);
  assert.deepEqual(Object.keys(secretsNow()).sort(), Object.keys(file.secrets).sort());
});

test('a normal file from another mirror brings no key and takes none', async () => {
  const file = (await mirror.ask('GET', '/api/backup')).json;
  file.sections.calendars.sources.find(({ id }) => id === 'calendar_source_2').name = 'Fußball';
  const before = secretsNow();
  const { status, json } = await mirror.ask('POST', '/api/backup', { file, newest: 1 });
  assert.equal(status, 200, JSON.stringify(json));
  assert.deepEqual(secretsNow(), before, 'also the link of the calendar that has another name now: the page asks about it before');
});
