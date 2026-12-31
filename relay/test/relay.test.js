import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { test } from 'node:test';
import { createCounter, createVisitors } from '../limits.js';
import { createRelay } from '../server.js';
import {
  HOUR, WORD, joinMirror, letterId, makePhone, noise, noteOf, startRelay, statusOf,
} from './helpers/ends.js';

// The relay by itself. How a phone and the mirror use it is in way.test.js.

const MINUTE = 60_000;
const setUp = async (t, more) => {
  const relay = await startRelay(t, more);
  const mirror = await joinMirror(relay);
  const phone = makePhone();
  await mirror.letIn([phone]);
  return { relay, mirror, phone };
};
const folder = (t) => {
  const place = mkdtempSync(join(tmpdir(), 'mirrorial-relay-'));
  t.after(() => rmSync(place, { recursive: true, force: true }));
  return place;
};

test('the waiting question is answered as soon as a note comes, and the note stays until the mirror has it', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  const asked = performance.now();
  const waits = mirror.fetch({ wait: 30 });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  const note = noteOf(relay, mirror, phone);
  assert.equal((await note.send()).status, 202);
  const [letter, ...others] = (await waits).json.letters;
  assert.ok(performance.now() - asked < 5000);
  assert.deepEqual([letter.id, letter.kind, letter.body, others], [note.id, 'note', note.body, []]);

  assert.equal((await mirror.fetch()).json.letters.length, 1, 'the answer can have been lost');
  assert.deepEqual((await mirror.fetch({ got: [note.id], receipts: [mirror.receipt(note, phone)] })).json.letters, []);
  const { json } = await statusOf(relay, mirror, phone);
  assert.equal(JSON.parse(json.receipts[0].body).state, 'shown');
  assert.match(json.signKey, /^[\w-]{87}$/);
  relay.time += HOUR;
  assert.deepEqual((await statusOf(relay, mirror, phone)).json.receipts, [], 'the receipt goes with the note');
});

test('everything that is not known gets the same answer', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  const other = await joinMirror(relay);
  const stranger = makePhone();
  const slot = noise(32);
  await mirror.letIn([phone], slot, relay.time + 10 * MINUTE);
  const pair = (to, code) => relay.ask('/1/pair', { to, slot: code, enc: noise(65), ct: noise(1040) });
  const answers = {
    'a stranger': await noteOf(relay, mirror, stranger).send(),
    'another key': await noteOf(relay, mirror, phone, { signer: stranger }).send(),
    'an address that nobody has': await noteOf(relay, { address: noise(16) }, phone).send(),
    'the address of another mirror': await noteOf(relay, other, phone).send(),
    'no signature': await relay.ask('/1/note', noteOf(relay, mirror, phone).body),
    'a signature that is none': await relay.ask('/1/note', noteOf(relay, mirror, phone).body, { headers: { 'x-signature': '%%' } }),
    'no JSON': await relay.ask('/1/note', '{'),
    'a list': await relay.ask('/1/note', '[]'),
    'names of JavaScript': await relay.ask('/1/note', { to: '__proto__', from: 'constructor' }),
    'the status of a stranger': await statusOf(relay, mirror, stranger),
    'a wrong code': await pair(mirror.address, noise(32)),
    'a code at another address': await pair(other.address, slot),
    'a code at no address': await pair(noise(16), slot),
    'a wrong word': (await joinMirror(relay, { word: 'another-word-for-tests' })).login,
    'a mirror without a session': await relay.ask('/1/letters', { got: [], receipts: [], wait: 0 }),
    'another session': await relay.ask('/1/phones', { phones: [], slot: null, slotEnds: null }, { headers: { authorization: `Bearer ${noise(24)}` } }),
  };
  const seen = ({ status, text, headers: { date, ...headers } }) => JSON.stringify([status, text, headers]);
  const [expected] = Object.values(answers).map(seen);
  assert.match(expected, /^\[403,/);
  Object.entries(answers).forEach(([what, answer]) => assert.equal(seen(answer), expected, what));
});

test('a login works once more only with a new question', async (t) => {
  const { relay } = await setUp(t);
  const mirror = await joinMirror(relay);
  assert.equal(mirror.login.status, 200);
  const { question } = (await relay.ask('/1/hello', {})).json;
  relay.time += 61_000;
  assert.equal((await relay.ask('/1/login', { signKey: noise(65), sealKey: noise(65), question, word: WORD })).status, 403);
  const before = mirror.session;
  await mirror.logIn();
  assert.equal((await relay.ask('/1/letters', { got: [], receipts: [], wait: 0 }, { headers: { authorization: `Bearer ${before}` } })).status, 403, 'only the last session counts');
});

test('the same login a second time is worth nothing, and does not throw the mirror out', async (t) => {
  const { relay, mirror } = await setUp(t);
  assert.equal((await relay.ask('/1/login', ...mirror.said)).status, 403);
  assert.equal((await mirror.fetch()).status, 200);
});

test('a code is good for one phone, and for ten minutes', async (t) => {
  const { relay, mirror } = await setUp(t);
  const [slot, late] = [noise(32), noise(32)];
  const pair = (code) => relay.ask('/1/pair', { to: mirror.address, slot: code, enc: noise(65), ct: noise(1040) });
  await mirror.letIn([], slot, relay.time + 10 * MINUTE);
  assert.deepEqual([(await pair(slot)).status, (await pair(slot)).status], [202, 403]);
  assert.deepEqual((await mirror.fetch()).json.letters.map(({ kind }) => kind), ['pair']);
  await mirror.letIn([], late, relay.time + 24 * HOUR);
  relay.time += 11 * MINUTE;
  assert.equal((await pair(late)).status, 403, 'also when the mirror wants it to be open for longer');
});

test('a phone that is removed is a stranger at once', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  assert.equal((await statusOf(relay, mirror, phone)).status, 200);
  await mirror.letIn([]);
  assert.deepEqual([(await statusOf(relay, mirror, phone)).status, (await noteOf(relay, mirror, phone).send()).status], [403, 403]);
});

test('the limits', async (t) => {
  const { relay, mirror, phone } = await setUp(t, { limits: { visitor: { most: 1000, time: MINUTE } } });
  const other = makePhone();
  await mirror.letIn([phone, other]);
  const codes = [];
  const send = async (from, more) => {
    const note = noteOf(relay, mirror, from, more);
    const { status } = await note.send();
    if (status === 202) await mirror.fetch({ got: [note.id] });
    return status;
  };
  for (let count = 0; count < 21; count += 1) codes.push(await send(phone));
  assert.deepEqual(codes, [...Array(20).fill(202), 429], '20 letters in an hour from one phone');
  assert.equal(await send(other), 202, 'another phone is not held up by it');
  relay.time += HOUR + 1;
  assert.equal(await send(phone), 202);

  const same = noteOf(relay, mirror, other);
  for (let count = 0; count < 30; count += 1) assert.equal((await same.send()).status, 202, 'the same note once more is no other one');
  assert.equal((await mirror.fetch()).json.letters.length, 1);

  for (const [what, more] of Object.entries({ 'over already': { until: relay.time }, 'three days': { until: relay.time + 72 * HOUR }, 'no time': { until: 'x' }, 'no id': { id: 'x' } })) {
    assert.equal(await send(other, more), 422, what);
  }
  assert.equal((await relay.ask('/1/note', 'x'.repeat(5000))).status, 413);
  assert.equal((await mirror.ask('/1/letters', { got: [], receipts: [], wait: 0, more: 'x'.repeat(70_000) })).status, 413);
});

test('at most 20 notes wait for a mirror that is off', async (t) => {
  const { relay, mirror } = await setUp(t);
  const phones = [makePhone(), makePhone()];
  await mirror.letIn(phones);
  const codes = [];
  for (let count = 0; count < 21; count += 1) codes.push((await noteOf(relay, mirror, phones[count % 2]).send()).status);
  assert.deepEqual([codes.filter((code) => code === 202).length, codes.at(-1)], [20, 429]);
  assert.equal((await mirror.fetch()).json.letters.length, 10, 'they come in small parts');
});

test('a mirror cannot store what it likes', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  const note = noteOf(relay, mirror, phone);
  for (const [path, value] of [
    ['/1/phones', { phones: Array.from({ length: 11 }, () => [makePhone().id, makePhone().key]), slot: null, slotEnds: null }],
    ['/1/phones', { phones: [['x', 'y']], slot: null, slotEnds: null }], ['/1/phones', { phones: 'x', slot: null, slotEnds: null }], ['/1/phones', { phones: [], slot: 'x', slotEnds: 1 }],
    ['/1/letters', { got: ['../x'], receipts: [], wait: 0 }], ['/1/letters', { got: [], receipts: [mirror.receipt(note, phone, { body: 'x'.repeat(401) })], wait: 0 }],
    ['/1/letters', { got: [], receipts: [mirror.receipt(note, phone, { until: relay.time + 72 * HOUR })], wait: 0 }], ['/1/letters', { got: Array(61).fill(letterId()), receipts: [], wait: 0 }], ['/1/letters', {}],
  ]) assert.equal((await mirror.ask(path, value)).status, 400, JSON.stringify(value).slice(0, 80));
  assert.equal((await statusOf(relay, mirror, phone)).status, 200, 'the list of before still counts');
});

test('a mirror that fills all that it can leaves room for the others', async (t) => {
  const file = join(folder(t), 'relay.sqlite');
  const free = { most: 10_000, time: HOUR };
  const { relay, mirror, phone } = await setUp(t, { file, limits: { visitor: free, session: free, phone: free, mirror: free } });
  const codes = [];
  for (let count = 0; count < 25; count += 1) {
    const slot = noise(32);
    await mirror.letIn([phone], slot, relay.time + 10 * MINUTE);
    codes.push((await relay.ask('/1/pair', { to: mirror.address, slot, enc: noise(65), ct: noise(2850) })).status);
  }
  assert.deepEqual([codes.filter((code) => code === 202).length, codes.at(-1)], [20, 429], 'phones that ask to be let in count like notes');
  for (let count = 0; count < 12; count += 1) {
    const receipts = Array.from({ length: 60 }, () => ({ id: letterId(), phone: phone.id, until: relay.time + 48 * HOUR, body: 'x'.repeat(400), signature: noise(64) }));
    assert.equal((await mirror.fetch({ receipts })).status, 200);
  }
  relay.sweep();
  assert.ok(statSync(file).size < 160 * 4096, `${statSync(file).size}`);
});

test('there is room for a number of mirrors, and one that gives up its address makes room', async (t) => {
  const { relay, mirror, phone } = await setUp(t, { limits: { mirrors: 2 } });
  assert.deepEqual([(await joinMirror(relay)).login.status, (await joinMirror(relay)).login.status], [200, 403]);
  assert.equal((await mirror.logIn()).status, 200, 'one that is in comes in again');
  await mirror.ask('/1/leave', {});
  assert.deepEqual([(await statusOf(relay, mirror, phone)).status, (await mirror.fetch()).status], [403, 403]);
  assert.equal((await joinMirror(relay)).login.status, 200);
});

test('a mirror that has not come for 90 days is forgotten, and one that comes is not', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  const [silent, itsPhone] = [await joinMirror(relay), makePhone()];
  await silent.letIn([itsPhone]);
  for (let day = 0; day < 91; day += 1) {
    relay.time += 24 * HOUR;
    await mirror.fetch();
    relay.sweep();
  }
  assert.deepEqual([(await statusOf(relay, mirror, phone)).status, (await statusOf(relay, silent, itsPhone)).status], [200, 403]);
});

test('of two waiting questions of one mirror the last one waits, and one that is broken off loses nothing', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  const first = mirror.fetch({ wait: 60 });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  const leaves = new AbortController();
  const second = mirror.fetch({ wait: 60, signal: leaves.signal });
  assert.deepEqual((await first).json.letters, []);
  leaves.abort();
  await assert.rejects(second);
  await noteOf(relay, mirror, phone).send();
  assert.equal((await mirror.fetch({ wait: 60 })).json.letters.length, 1);
});

test('it only answers questions at its own addresses, and gives out no file', async (t) => {
  const { relay } = await setUp(t);
  for (const [method, path] of [['GET', '/'], ['GET', '/index.html'], ['GET', '/1/status'], ['POST', '/'], ['POST', '/1/constructor'], ['POST', '/1/status?x=1'], ['PUT', '/1/note'], ['GET', '/../store.js']]) {
    const answer = await fetch(`${relay.url()}${path}`, { method });
    assert.deepEqual([answer.status, await answer.text()], [404, '{"error":"nothing_here"}'], `${method} ${path}`);
  }
});

test('a closed note that is over or fetched leaves nothing in the file, and the rest is there after a restart', async (t) => {
  const file = join(folder(t), 'relay.sqlite');
  const { relay, mirror, phone } = await setUp(t, { file });
  const [fetched, over, waits] = [noteOf(relay, mirror, phone), noteOf(relay, mirror, phone, { until: relay.time + MINUTE }), noteOf(relay, mirror, phone)];
  for (const note of [fetched, over, waits]) await note.send();
  await mirror.fetch({ got: [fetched.id] });
  relay.time += 2 * MINUTE;
  relay.sweep();
  const kept = [file, `${file}-wal`].map((each) => readFileSync(each).toString('latin1')).join('');
  await relay.restart();
  assert.deepEqual([fetched, over, waits].map(({ ct }) => kept.includes(ct)), [false, false, true]);
  assert.equal((await mirror.fetch()).status, 403, 'a session is not in the file');
  await mirror.logIn();
  assert.deepEqual((await mirror.fetch()).json.letters.map(({ id }) => id), [waits.id]);
  assert.equal((await statusOf(relay, mirror, phone)).status, 200);
});

test('who is asking: a header counts only from a proxy of the list, and only what that proxy has seen', () => {
  const visitorOf = createVisitors('127.0.0.1, 172.30.80.0/24, 2001:db8:1::/48');
  const from = (remoteAddress, header) => visitorOf({ socket: { remoteAddress }, headers: header === undefined ? {} : { 'x-forwarded-for': header } });
  assert.equal(from('203.0.113.9', '198.51.100.1'), '203.0.113.9', 'no proxy, so the header is an invention');
  assert.equal(from('172.30.80.2', '198.51.100.1'), '198.51.100.1');
  assert.equal(from('::ffff:172.30.80.2', '198.51.100.1'), '198.51.100.1');
  assert.equal(from('172.30.80.2', '1.2.3.4, 5.6.7.8, 198.51.100.1'), '198.51.100.1', 'the visitor has written what stands before it');
  assert.equal(from('172.30.80.2', '1.2.3.4, 198.51.100.1, 127.0.0.1'), '198.51.100.1', 'two proxies');
  assert.equal(from('172.30.80.2'), '172.30.80.2');
  assert.equal(from('172.30.80.2', ' , rubbish'), 'rubbish', 'then all of these count as one');
  assert.equal(from('172.30.81.2', '198.51.100.1'), '172.30.81.2', 'beside the network');
  // One home, however many addresses it takes.
  assert.equal(from('2001:db8:1::5', '2001:db8:2:3:aaaa::1'), '2001:db8:2:3');
  assert.equal(from('2001:db8:2:3::99'), from('2001:0db8:0002:0003:ffff:1:2:3'));
  assert.notEqual(from('2001:db8:2:4::99'), from('2001:db8:2:3::99'));
  for (const wrong of ['proxy.example.org', '10.0.0.0/33', '10.0.0.0/x', '::1/200']) assert.throws(() => createVisitors(wrong), /no address/, wrong);
});

test('too many questions from one visitor, whatever that visitor writes into the header', async (t) => {
  const relay = await startRelay(t, { limits: { visitor: { most: 5, time: MINUTE } }, proxies: '192.0.2.1' });
  const codes = [];
  for (let count = 0; count < 7; count += 1) codes.push((await relay.ask('/1/hello', {}, { headers: { 'x-forwarded-for': `198.51.100.${count}` } })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  relay.time += MINUTE + 1;
  assert.equal((await relay.ask('/1/hello', {})).status, 200);

  const behind = await startRelay(t, { limits: { visitor: { most: 1, time: MINUTE } } });
  const ask = async (header) => (await behind.ask('/1/hello', {}, { headers: { 'x-forwarded-for': header } })).status;
  assert.deepEqual([await ask('198.51.100.1'), await ask('198.51.100.2'), await ask('203.0.113.5, 198.51.100.2')], [200, 200, 429]);
});

test('with a gate only what came through the proxy is heard, and without one everything is', async (t) => {
  const gate = 'what-only-the-proxy-adds';
  const ask = async (relay, headers) => (await relay.ask('/1/hello', {}, { headers })).status;
  const relay = await startRelay(t, { gate });
  assert.deepEqual([await ask(relay, {}), await ask(relay, { 'X-Mirrorial-Gate': 'something-else-that-is-long' }), await ask(relay, { 'X-Forwarded-For': '198.51.100.1' })], [404, 404, 404]);
  assert.equal(await ask(relay, { 'X-Mirrorial-Gate': gate }), 200);
  for (const none of [undefined, '']) assert.equal(await ask(await startRelay(t, { gate: none }), { 'X-Mirrorial-Gate': gate }), 200, 'a proxy that adds it already does no harm');
  assert.throws(() => createRelay({ file: ':memory:', word: WORD, gate: 'short' }), /16/);
});

test('a visitor who asks without end does not stop the mirror at the same address', async (t) => {
  const { relay, mirror } = await setUp(t);
  let last;
  for (let count = 0; count < 301; count += 1) last = await relay.ask('/1/hello', {});
  assert.equal(last.status, 429);
  const codes = [];
  for (let count = 0; count < 121; count += 1) codes.push((await mirror.fetch()).status);
  assert.deepEqual([codes[0], codes.at(-1)], [200, 429], 'and a mirror has a limit too');
});

test('too many visitors at once: the oldest is forgotten, and no new one is refused', () => {
  let time = 0;
  const counter = createCounter({ most: 1, time: 100 }, () => time, 3);
  assert.deepEqual(['a', 'a', 'b', 'c', 'd', 'd', 'c'].map(counter.take), [true, false, true, true, true, false, false]);
  assert.equal(counter.take('a'), true, 'it is the price of it');
  time = 101;
  counter.sweep();
  assert.deepEqual(['b', 'c', 'd'].map(counter.take), [true, true, true]);
});

test('a visitor who stops in the middle of a question does no harm', async (t) => {
  const { relay, mirror, phone } = await setUp(t);
  await new Promise((resolve) => {
    const asked = request(`${relay.url()}/1/note`, { method: 'POST', headers: { 'Content-Length': 2000 } });
    asked.on('error', resolve);
    asked.write('{"to":');
    setTimeout(() => asked.destroy(new Error('gone')), 50);
  });
  assert.equal((await statusOf(relay, mirror, phone)).status, 200);
});

test('without a word it does not start, and the file is for its user alone', async (t) => {
  assert.throws(() => createRelay({ file: ':memory:', word: '' }), /word/);
  assert.throws(() => createRelay({ file: ':memory:', word: 'short' }), /word/);
  const file = join(folder(t), 'relay.sqlite');
  const start = (env) => spawn(process.execPath, [new URL('../start.js', import.meta.url).pathname], { env: { PATH: process.env.PATH, MIRRORIAL_RELAY_FILE: file, MIRRORIAL_RELAY_PORT: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const ended = (child) => new Promise((resolve) => { child.on('exit', resolve); });
  assert.equal(await ended(start({})), 1);
  const child = start({ MIRRORIAL_RELAY_WORD: WORD });
  await new Promise((resolve) => { child.stdout.once('data', resolve); });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  child.kill('SIGTERM');
  assert.equal(await ended(child), 0);
});
