const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');

// The notes over HTTP, from the page to the display. What time and clock do to them is in notes.test.js.

const NOW = '2026-03-18T06:02:00.000Z';
const start = async (t, { change, timeSync = path.join(os.tmpdir(), 'no-such-folder') } = {}) => {
  process.env.MIRRORIAL_TIMESYNC_DIR = timeSync;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
  const mirror = await startFamilyMirror(change);
  t.after(mirror.close);
  return mirror;
};
const letter = (more = {}) => ({ text: 'Hallo', from: 'member_4', lasts: 'today', writesItself: false, ...more });

test('the examples of the contract, which the display and the page read too', async (t) => {
  const mirror = await start(t);
  for (const { name, request, status, answer } of contract('notes')) {
    const got = await mirror.ask(request.method, request.path, request.body);
    assert.deepEqual([got.status, got.json], [status, answer], name);
  }
});

test('a note survives a restart, and is in no backup file, no section and no earlier state', async (t) => {
  const mirror = await start(t);
  const [before, states] = [(await mirror.readSettings()).sections, await mirror.states()];
  await mirror.ask('POST', '/api/notes', letter({ text: 'Geheimer Gruß' }));
  await mirror.restart();
  assert.deepEqual((await mirror.ask('GET', '/api/notes')).json.notes.map(({ text, from }) => [text, from.name]), [['Geheimer Gruß', 'Benni']]);
  assert.deepEqual((await mirror.readSettings()).sections, before);
  assert.deepEqual(await mirror.states(), states);
  assert.doesNotMatch((await mirror.ask('GET', '/api/backup')).text, /Geheimer Gruß/);
});

test('a name that may not be on the mirror is not sent there', async (t) => {
  const mirror = await start(t, {
    change: (files) => {
      files.household.members.find(({ id }) => id === 'member_4').shareInBrief = false;
      return files;
    },
  });
  const { json } = await mirror.ask('POST', '/api/notes', letter());
  assert.deepEqual([json.notes[0].from.id, json.notes[0].from.name], ['member_4', '']);
  const { json: shown } = await mirror.ask('GET', '/api/display/notes');
  assert.deepEqual([shown.notes[0].text, shown.notes[0].name, shown.notes[0].color], ['Hallo', '', json.notes[0].from.color]);
});

test('what cannot be on the mirror is refused, and nothing is kept of it', async (t) => {
  const mirror = await start(t);
  for (const [more, code] of [
    [{ text: undefined }, 'wrong_type'], [{ text: ['a'] }, 'wrong_type'], [{ text: '\u202e \u200b' }, 'missing'], [{ text: 'ä'.repeat(141) }, 'too_long'],
    [{ text: '\u200b'.repeat(5000) }, 'too_long'], [{ from: 'member_77' }, 'no_such_person'], [{ from: { id: 'member_1' } }, 'no_such_person'],
    [{ lasts: 'forever' }, 'not_a_choice'], [{ lasts: 'constructor' }, 'not_a_choice'], [{ id: '../../config' }, 'unreadable'],
  ]) {
    const { status, json } = await mirror.ask('POST', '/api/notes', letter(more));
    assert.deepEqual([status, json.code], [400, code], JSON.stringify(more).slice(0, 80));
  }
  assert.equal((await mirror.ask('POST', '/api/notes', letter({ text: 'ä'.repeat(140) }))).status, 200);
  assert.equal((await mirror.ask('POST', '/api/notes', letter({ from: null, text: 'Von niemand' }))).json.notes[0].from, null);
});

test('text stays text: neither tags nor addresses mean anything', async (t) => {
  const mirror = await start(t);
  const text = '<img src=x onerror=alert(1)> {{7*7}} https://example.org';
  await mirror.ask('POST', '/api/notes', letter({ text }));
  assert.equal((await mirror.ask('GET', '/api/display/notes')).json.notes[0].text, text);
});

test('a stranger can neither read nor write one', async (t) => {
  const mirror = await start(t);
  for (const [method, address] of [['GET', '/api/notes'], ['POST', '/api/notes'], ['DELETE', '/api/notes/note_00000001'], ['GET', '/api/display/notes'], ['POST', '/api/display/notes/note_00000001/shown']]) {
    assert.equal((await mirror.request(method, address, { body: method === 'POST' ? letter() : undefined })).status, 401, `${method} ${address}`);
  }
});

test('the waiting question of the display is answered as soon as somebody writes', async (t) => {
  const mirror = await start(t);
  const { tag } = (await mirror.ask('GET', '/api/display/notes')).json;
  const asked = performance.now();
  const answer = mirror.ask('GET', `/api/display/notes?after=${encodeURIComponent(tag)}&wait=30`);
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  await mirror.ask('POST', '/api/notes', letter());
  assert.deepEqual((await answer).json.notes.map(({ text, name, color }) => [text, name, color]), [['Hallo', 'Benni', '#74d9ac']]);
  assert.ok(performance.now() - asked < 2000);
});

test('a mirror that does not know the time says so, and shows what is new', async (t) => {
  const timeSync = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-timesync-'));
  t.after(() => fs.rmSync(timeSync, { recursive: true, force: true }));
  const mirror = await start(t, { timeSync });
  const { json } = await mirror.ask('POST', '/api/notes', letter());
  assert.deepEqual([json.ends, json.notes[0].sent, json.notes[0].until], [null, null, null]);
  assert.equal((await mirror.ask('GET', '/api/display/notes')).json.notes.length, 1);
  fs.writeFileSync(path.join(timeSync, 'synchronized'), '');
  assert.equal((await mirror.ask('GET', '/api/notes')).json.notes[0].until, '2026-03-18T23:00:00.000Z');
});
