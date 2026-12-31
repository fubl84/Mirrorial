const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { startRelay, until } = require('./helpers/relay');

// The card "Notes from outside" over HTTP. What goes on between a phone, the relay and the mirror is in relay/test/way.test.js.

const start = async (t) => {
  const [mirror, relay] = [await startFamilyMirror(), await startRelay(t)];
  t.after(async () => {
    await mirror.ask('PUT', '/api/phones', { isOn: false }); // else its line would go on
    await mirror.close();
  });
  const put = async (body) => (await mirror.ask('PUT', '/api/phones', body)).json;
  return {
    mirror, relay, put, switchOn: async () => {
      await put({ server: `${relay.url}/#a-word-only-for-tests` });
      await put({ isOn: true });
      await until(async () => (await mirror.ask('GET', '/api/phones')).json.connection.state === 'works');
    },
    invite: (body = {}) => mirror.ask('POST', '/api/phones/pairing', { code: mirror.token, person: 'member_4', ...body }),
  };
};

test('without being switched on it asks nobody, and there is no file', async (t) => {
  const { mirror, relay, put } = await start(t);
  const { json } = await mirror.ask('GET', '/api/phones');
  assert.deepEqual(json, { isOn: false, relay: '', isForgotten: true, most: 10, connection: { state: 'off', answered: null }, phones: [], pairing: null });
  assert.equal(fs.existsSync(mirror.dataFile('phones.json')), false);
  assert.deepEqual([(await mirror.ask('PUT', '/api/phones', { isOn: true })).json.code, (await mirror.ask('POST', '/api/phones/new-address')).json.code], ['no_server', 'no_server']);
  assert.equal((await put({ server: relay.url })).relay, relay.url);
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.deepEqual(relay.asked, [], 'an address alone is no reason either');
});

test('the address of the server', async (t) => {
  const { mirror, put } = await start(t);
  for (const [server, code] of [
    ['', 'no_address'], ['http://notes.example.org', 'not_https'], ['https://notes.example.org/page', 'no_address'], ['https://notes.example.org/?a=1', 'no_address'], ['file:///etc/passwd', 'no_address'],
    ['https://user:secret@notes.example.org', 'no_address'], ['https://notes.example.org/#two words', 'no_address'], ['javascript:alert(1)', 'no_address'],
  ]) {
    const { status, json } = await mirror.ask('PUT', '/api/phones', { server });
    assert.deepEqual([status, json.code], [400, code], server);
  }
  assert.equal((await mirror.ask('PUT', '/api/phones', {})).json.code, 'wrong_type');
  assert.equal((await put({ server: ' notes.example.org/#a-word-only-for-tests ' })).relay, 'https://notes.example.org');
  const kept = () => JSON.parse(fs.readFileSync(mirror.dataFile('phones.json'), 'utf8'));
  const before = kept();
  await put({ server: 'https://notes.example.org' });
  assert.deepEqual(kept(), before, 'the page does not show the word, so it can be missing');
  assert.doesNotMatch((await mirror.ask('GET', '/api/phones')).text, /a-word/);
  await put({ server: 'https://other.example.org' });
  assert.notEqual(kept().keys.sign.public, before.keys.sign.public, 'another server gets another mirror');
});

test('a phone is added only with the PIN or the access code, and only when the relay answers', async (t) => {
  const { mirror, relay, invite, switchOn } = await start(t);
  assert.equal((await invite()).json.code, 'is_off');
  await switchOn();
  for (const code of [undefined, '', '000000', 'wrong-code-of-somebody']) assert.equal((await invite({ code })).status, 403, `${code}`);
  assert.equal((await mirror.ask('GET', '/api/phones')).json.pairing, null);
  for (const [who, code] of [[{ person: 'member_77' }, 'no_such_person'], [{ person: undefined }, 'missing'], [{ person: undefined, name: '\u202e' }, 'missing'], [{ person: undefined, name: 'a'.repeat(25) }, 'too_long'], [{ person: { id: 'member_4' } }, 'no_such_person']]) {
    assert.equal((await invite(who)).json.code, code, JSON.stringify(who));
  }
  const { status, json } = await invite();
  assert.equal(status, 200);
  assert.ok(json.link.startsWith(`${relay.url}/#1.`));
  assert.deepEqual([json.pairing.step, json.pairing.number], ['open', undefined]);
  const told = relay.asked.filter(({ path }) => path === '/1/phones').at(-1).body;
  assert.match(told.slot, /^[\w-]{43}$/);
  assert.ok(!json.link.includes(told.slot), 'the relay hears of the secret only that it exists');
  assert.doesNotMatch((await mirror.ask('GET', '/api/phones')).text, /#1\./, 'the link is given out once');
  assert.equal((await mirror.ask('POST', '/api/phones/pairing/yes', { number: '000000' })).json.code, 'nobody_asks');
  assert.equal((await mirror.ask('DELETE', '/api/phones/pairing')).json.pairing, null);
  await until(() => relay.asked.filter(({ path }) => path === '/1/phones').at(-1).body.slot === null);
});

test('a stranger reads and changes nothing', async (t) => {
  const { mirror } = await start(t);
  for (const [method, address] of [['GET', '/api/phones'], ['PUT', '/api/phones'], ['POST', '/api/phones/pairing'], ['POST', '/api/phones/pairing/yes'], ['DELETE', '/api/phones/pairing'], ['DELETE', '/api/phones/x'], ['POST', '/api/phones/new-address']]) {
    assert.equal((await mirror.request(method, address, { body: method === 'GET' ? undefined : { code: mirror.token } })).status, 401, `${method} ${address}`);
  }
});

test('keys and phones are for the mirror alone: in no backup, no section and no earlier state', async (t) => {
  const { mirror, switchOn } = await start(t);
  const { sections } = await mirror.readSettings();
  await switchOn();
  const file = mirror.dataFile('phones.json');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const { keys, word } = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual((await mirror.readSettings()).sections, sections);
  const { text: backup } = await mirror.ask('GET', '/api/backup');
  const { text: withKeys } = await mirror.ask('POST', '/api/backup/with-keys', { code: mirror.token });
  const { text: before } = await mirror.ask('GET', '/api/history');
  assert.match(withKeys, /secrets/);
  for (const secret of [keys.sign.private, keys.seal.private, word]) assert.ok(![backup, withKeys, before].some((text) => text.includes(secret)));
});

test('switching off and changing the relay delete everything there, and the page hears when that did not work', async (t) => {
  const { mirror, relay, put, switchOn } = await start(t);
  const waits = () => until(() => relay.paths().at(-1) === 'waits');
  const kept = () => JSON.parse(fs.readFileSync(mirror.dataFile('phones.json'), 'utf8')).keys;
  await switchOn();
  await waits();
  const keys = kept();
  assert.equal((await put({ isOn: false })).isForgotten, true);
  assert.equal(relay.paths().at(-1), 'leave');
  await put({ isOn: true });
  await waits();
  assert.deepEqual(kept(), keys, 'it stays the same mirror');
  assert.equal((await put({ server: 'https://notes.example.org' })).isForgotten, true);
  assert.equal(relay.paths().at(-1), 'leave');
  await put({ isOn: false });

  await switchOn();
  await waits();
  let count = 0;
  relay.answers['/1/leave'] = () => { count += 1; return count === 1 ? [403, { error: 'refused' }] : [200, {}]; };
  assert.equal((await put({ isOn: false })).isForgotten, true, 'the relay has started again and knows no session');
  assert.deepEqual(relay.paths().slice(-2), ['login', 'leave']);

  await put({ isOn: true });
  await waits();
  relay.answers['/1/leave'] = () => null;
  assert.equal((await put({ isOn: false })).isForgotten, false);
  assert.equal((await put({ isOn: true })).isForgotten, true);
});

test('the relay does not take this mirror: nobody can make a code, and there is nothing to delete there', async (t) => {
  const { mirror, relay, put, invite } = await start(t);
  relay.answers['/1/login'] = () => [403, { error: 'refused' }];
  await put({ server: `${relay.url}/#a-word-with-a-mistake` });
  await put({ isOn: true });
  await until(async () => (await mirror.ask('GET', '/api/phones')).json.connection.state === 'refused');
  assert.equal((await invite()).json.code, 'relay_refuses');
  assert.equal((await put({ isOn: false })).isForgotten, true);
});

test('switched off, it hangs up at once, and a new address tells the relay to forget the old one', async (t) => {
  const { mirror, relay, put, switchOn } = await start(t);
  await switchOn();
  await mirror.ask('POST', '/api/phones/new-address');
  await until(() => relay.paths().includes('leave'));
  await until(() => relay.paths().at(-1) === 'waits' && relay.paths().filter((path) => path === 'login').length === 2);
  assert.equal((await put({ isOn: false })).connection.state, 'off');
  const { length } = relay.asked;
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  assert.equal(relay.asked.length, length);
});

test('a relay that sends the mirror somewhere else, or endless text, gets nothing', async (t) => {
  const { mirror, relay, put } = await start(t);
  relay.answers['/1/hello'] = () => [302, { question: 'q' }];
  await put({ server: `${relay.url}/#a-word-only-for-tests` });
  await put({ isOn: true });
  await until(async () => (await mirror.ask('GET', '/api/phones')).json.connection.state === 'silent');
  assert.deepEqual(relay.paths(), ['hello']);
  relay.answers['/1/hello'] = () => [200, { question: 'q'.repeat(200_000) }];
  await put({ isOn: false });
  await put({ isOn: true });
  await until(async () => (await mirror.ask('GET', '/api/phones')).json.connection.state === 'silent');
  assert.deepEqual(relay.paths(), ['hello', 'hello', 'hello'], 'once more to be forgotten there');
});
