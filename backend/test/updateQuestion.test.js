const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createQuestion } = require('../src/updates/question');
const { makeKey, offerOf, signLatest, startUpdateServer } = require('./helpers/updateServer');

// When the mirror asks by itself whether there is a new version, and what it remembers.

const HOUR = 60 * 60 * 1000;
const key = makeKey();

const start = async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-question-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const server = await startUpdateServer(t);
  server.files['latest.json'] = signLatest(offerOf(), key.pem);
  const clock = { now: Date.parse('2027-01-11T08:00:00Z') };
  const setting = { daily: true };
  const file = path.join(folder, 'cache/update-question.json');
  // Each one is a start of the backend.
  const open = (keys = [key.name]) => createQuestion({ file, server: server.url, keys, isAllowed: async () => setting.daily, now: () => clock.now, log: () => {} });
  return { server, clock, setting, file, open, asked: () => server.requests.length };
};

test('it asks once a day, also when the mirror is off every night', async (t) => {
  const { clock, open, asked } = await start(t);
  assert.deepEqual(await open().read(), { askedAt: null, problem: null, latest: null });
  await open().look();
  assert.equal(asked(), 1);
  for (const hours of [1, 10, 12.9]) { clock.now += hours * HOUR; await open().look(); }
  assert.equal(asked(), 1, 'a new start alone is no reason');
  clock.now += 0.2 * HOUR;
  await open().look();
  assert.equal(asked(), 2);
  const { askedAt, problem, latest } = await open().read();
  assert.deepEqual([askedAt, problem, latest.version], [new Date(clock.now).toISOString(), null, '2.4.0']);
});

test('it does not ask by itself when somebody has switched that off, and still when somebody asks', async (t) => {
  const { setting, open, asked } = await start(t);
  setting.daily = false;
  const question = open();
  await question.look();
  assert.equal(asked(), 0);
  await question.ask();
  assert.equal((await question.read()).latest.version, '2.4.0');
});

test('without an internet it tries again after an hour, and keeps the offer that it had', async (t) => {
  const { server, clock, open, asked } = await start(t);
  const question = open();
  await question.ask();
  server.answer = (request, response) => { response.destroy(); return true; };
  clock.now += 25 * HOUR;
  await question.look();
  const { askedAt, problem, latest } = await question.read();
  assert.deepEqual([askedAt, problem, latest.version], ['2027-01-11T08:00:00.000Z', 'network', '2.4.0'], 'the time is the one of the last good answer');
  assert.deepEqual(await open().read(), { askedAt, problem, latest }, 'also after a new start');
  clock.now += 0.5 * HOUR;
  await question.look();
  assert.equal(asked(), 2);
  clock.now += 0.6 * HOUR;
  await question.look();
  assert.equal(asked(), 3);
});

test('a mirror that never got an answer says why, and has no time for it', async (t) => {
  const { server, open } = await start(t);
  server.answer = (request, response) => { response.destroy(); return true; };
  await open().ask();
  assert.deepEqual(await open().read(), { askedAt: null, problem: 'network', latest: null });
});

test('a server that answers with a refusal is reached, so the network is not to blame, and it is asked again after an hour', async (t) => {
  const { server, clock, open, asked } = await start(t);
  const question = open();
  await question.ask();
  for (const status of [403, 404, 500, 503]) {
    server.answer = (request, response) => { response.writeHead(status).end('no'); return true; };
    clock.now += 1.1 * HOUR;
    await question.ask();
    const { problem, latest } = await question.read();
    assert.deepEqual([problem, latest.version], ['unreadable', '2.4.0'], `${status}`);
  }
  server.answer = (request, response) => { response.writeHead(302, { Location: 'https://login.example.org/' }).end(); return true; };
  await question.ask();
  assert.equal((await question.read()).problem, 'network', 'that is a hotel');
  server.answer = (request, response) => { response.writeHead(500).end(); return true; };
  await question.ask();
  const before = asked();
  clock.now += 1.1 * HOUR;
  await question.look();
  assert.equal(asked(), before + 1);
});

test('an older answer than the one that is known takes no offer away', async (t) => {
  const { server, clock, open } = await start(t);
  const question = open();
  await question.ask();
  for (const [version, stays] of [['2.3.9', '2.4.0'], ['2.4.1', '2.4.1'], ['2.4.0', '2.4.1']]) {
    server.files['latest.json'] = signLatest(offerOf({ version }), key.pem);
    clock.now += HOUR;
    await question.ask();
    const known = await question.read();
    assert.deepEqual([known.latest.version, known.problem, known.askedAt], [stays, null, new Date(clock.now).toISOString()]);
    assert.deepEqual(await open().read(), known, 'also after a new start');
  }
});

test('an answer that is not signed or cannot be read says so and changes no offer', async (t) => {
  const { server, clock, open } = await start(t);
  const question = open();
  await question.ask();
  const { askedAt } = await question.read();
  for (const [text, problem] of [[signLatest(offerOf({ version: '9.9.9' }), makeKey().pem), 'not_signed'], ['<html>Welcome to the hotel</html>', 'unreadable']]) {
    server.files['latest.json'] = text;
    clock.now += HOUR;
    await question.ask();
    const known = await question.read();
    assert.deepEqual([known.problem, known.latest.version, known.askedAt], [problem, '2.4.0', askedAt]);
  }
  server.files['latest.json'] = signLatest(offerOf(), key.pem);
  await question.ask();
  assert.equal((await question.read()).problem, null);
});

test('what lies in the cache is not believed: a changed file or a key that is gone is no offer', async (t) => {
  const { file, open } = await start(t);
  await open().ask();
  const other = await open([makeKey().name]).read();
  assert.deepEqual([other.latest, other.problem], [null, 'not_signed'], 'and it says why');
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...stored, text: stored.text.replace('2.4.0', '2.4.9') }));
  assert.equal((await open().read()).latest, null);
  for (const text of ['', '{', 'null', '[]', '{"triedAt":"soon"}']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(await open().read(), { askedAt: null, problem: null, latest: null }, text);
  }
});

test('a clock that was wrong does not keep it from asking', async (t) => {
  const { clock, open, asked } = await start(t);
  clock.now += 400 * 24 * HOUR;
  await open().ask();
  clock.now -= 400 * 24 * HOUR;
  await open().look();
  assert.equal(asked(), 2);
});

test('two that ask at the same time are one question', async (t) => {
  const { open, asked } = await start(t);
  const question = open();
  await Promise.all([question.ask(), question.ask(), question.look()]);
  assert.equal(asked(), 1);
});
