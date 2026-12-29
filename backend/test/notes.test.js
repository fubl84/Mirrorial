const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createNotes, tagOf } = require('../src/notes/store');
const { endsFrom } = require('../src/notes/times');

// The notes of the mirror: how long they stay, what a wrong clock may do to them, and what the display hears of them.

const MINUTE = 60000;
const wall = (text) => Date.parse(`${text}+01:00`); // Berlin in winter
const note = (id, more = {}) => ({ id: `note_0000000${id}`, text: `Nachricht ${id}`, from: null, lasts: 'half_hour', writesItself: true, ...more });

const setUp = (t, { at = '2026-03-18T07:02:00', isSure = true, file } = {}) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-notes-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const place = path.join(folder, 'notes.json');
  if (file) fs.writeFileSync(place, typeof file === 'string' ? file : JSON.stringify(file));
  const mirror = { time: wall(at), isSure, ran: 0 };
  const start = () => createNotes({ path: place, isClockSure: () => mirror.isSure, timeZone: async () => 'Europe/Berlin', now: () => mirror.time, passed: () => mirror.ran });
  let notes = start();
  return {
    mirror,
    restart: () => { notes = start(); },
    pass: (ms) => { mirror.time += ms; mirror.ran += ms; },
    add: (...args) => notes.add(note(...args)),
    remove: (id) => notes.remove(`note_0000000${id}`),
    show: (id) => notes.show(`note_0000000${id}`),
    ids: async () => (await notes.list()).map(({ id }) => Number(id.at(-1))),
    onGlass: async () => (await notes.nextOnGlass('', 0)).map(({ id }) => Number(id.at(-1))),
    list: () => notes.list(),
    next: (...args) => notes.nextOnGlass(...args),
    inFile: () => JSON.parse(fs.readFileSync(place, 'utf8')).notes,
    place,
  };
};

test('the four times, by the clock on the wall of the mirror', () => {
  const ends = (at, zone = 'Europe/Berlin') => Object.values(endsFrom(Date.parse(at), zone)).map((end) => new Date(end).toISOString().slice(0, 16));
  assert.deepEqual(ends('2026-03-18T06:02:00Z'), ['2026-03-18T06:32', '2026-03-18T08:02', '2026-03-18T23:00', '2026-03-19T19:00']);
  // Half past midnight belongs to the new day, and the clocks go forward in the night after it.
  assert.deepEqual(ends('2026-03-27T23:30:00Z').slice(2), ['2026-03-28T23:00', '2026-03-29T18:00']);
  assert.deepEqual(ends('2026-03-18T06:02:00Z', 'America/New_York').slice(2), ['2026-03-19T04:00', '2026-03-20T00:00']);
});

test('a note stands until its end, and is then gone from the file too', async (t) => {
  const { add, ids, pass, inFile } = setUp(t);
  await add(1);
  assert.deepEqual(inFile(), [{ ...note(1), sent: '2026-03-18T06:02:00.000Z', until: '2026-03-18T06:32:00.000Z', isShown: false, source: 'home' }]);
  pass(30 * MINUTE - 1);
  assert.deepEqual(await ids(), [1]);
  pass(1);
  assert.deepEqual([await ids(), inFile()], [[], []]);
});

test('a restart keeps them, and only its owner can read the file', async (t) => {
  const { add, ids, restart, place } = setUp(t);
  await add(1);
  await add(2, { lasts: 'tomorrow' });
  restart();
  assert.deepEqual(await ids(), [1, 2]);
  assert.equal(fs.statSync(place).mode & 0o777, 0o600);
});

test('a broken file is an empty one, and one broken note does not take the others along', async (t) => {
  const good = { ...note(1), sent: '2026-03-18T06:00:00.000Z', until: '2026-03-18T23:00:00.000Z', isShown: true, source: 'home' };
  for (const file of ['{"notes": [', '[]', '{"notes": 7}']) assert.deepEqual(await setUp(t, { file }).ids(), [], file);
  const { ids } = setUp(t, { file: { notes: [null, 'x', {}, { ...good, until: 'bald' }, { ...good, text: 5 }, { ...good, lasts: 'ewig' }, { ...good, until: null }, good] } });
  assert.deepEqual(await ids(), [1]);
});

test('without the right time nothing is deleted, and nothing is shown that may be over', async (t) => {
  const { mirror, add, ids, onGlass, pass, restart, list } = setUp(t);
  await add(1);
  await add(2, { lasts: 'tomorrow' });
  // The mirror was off for five hours and starts with the time at which it was switched off. Or with one far ahead.
  restart();
  Object.assign(mirror, { isSure: false, time: wall('2031-01-01T00:00:00') });
  assert.deepEqual([await ids(), await onGlass()], [[1, 2], []]);
  // What somebody writes now is new in any case.
  await add(3);
  assert.deepEqual([await ids(), await onGlass()], [[1, 2, 3], [3]]);
  assert.deepEqual((await list()).at(-1).until, null);
  pass(4 * MINUTE);
  Object.assign(mirror, { isSure: true, time: wall('2026-03-18T12:00:00') });
  assert.deepEqual([await ids(), await onGlass()], [[2, 3], [2, 3]]);
  // Its time counts from sending, four minutes before the mirror knew the time.
  assert.deepEqual((await list()).at(-1).until, '2026-03-18T11:26:00.000Z');
});

test('a note from before the time was known survives a restart, and counts from then on', async (t) => {
  const { mirror, add, onGlass, restart, list } = setUp(t, { isSure: false, at: '2025-01-01T00:00:00' });
  await add(1);
  restart();
  assert.deepEqual(await onGlass(), [1]);
  Object.assign(mirror, { isSure: true, time: wall('2026-03-18T12:00:00') });
  assert.equal((await list())[0].until, '2026-03-18T11:30:00.000Z');
});

test('there are at most 20, and one that is over makes room', async (t) => {
  const { add, ids, pass } = setUp(t);
  for (let count = 0; count < 20; count += 1) await add(`${count}`.padStart(2, '0'), { lasts: count ? 'today' : 'half_hour' });
  await assert.rejects(() => add(99), { status: 409, code: 'too_many_notes', facts: { most: 20 } });
  pass(30 * MINUTE);
  await add(99);
  assert.equal((await ids()).length, 20);
});

test('the same note twice is there once, and taking away one that is gone is no error', async (t) => {
  const { add, ids, remove } = setUp(t);
  await add(1);
  await add(1);
  await add(2);
  assert.deepEqual(await ids(), [1, 2]);
  await remove(1);
  await remove(1);
  assert.deepEqual(await ids(), [2]);
});

test('only the first display that shows it may write it, once', async (t) => {
  const { add, show, restart } = setUp(t);
  await add(1);
  await add(2, { writesItself: false });
  const first = await Promise.all([show(1), show(1), show(2), show(7)]);
  restart();
  assert.deepEqual([first, await show(1)], [[true, false, false, false], false]);
});

test('the display waits, and hears at once of a new note and of one that is taken away', async (t) => {
  const { add, remove, show, next } = setUp(t);
  const nothing = tagOf([]);
  assert.deepEqual(await next(nothing, 20), []);
  const first = next(nothing, 60000);
  await add(1);
  const list = await first;
  assert.deepEqual(list.map(({ text }) => text), ['Nachricht 1']);
  // That it was shown is no news for the display.
  await show(1);
  assert.equal(tagOf(await next(tagOf(list), 20)), tagOf(list));
  const second = next(tagOf(list), 60000);
  await remove(1);
  assert.deepEqual(await second, []);
});

test('a memory card that is full refuses a note, and what stands there can still be read', async (t) => {
  const { add, ids, pass, place } = setUp(t);
  await add(1);
  fs.rmSync(place);
  fs.mkdirSync(place); // nothing can be written there any more
  await assert.rejects(() => add(2));
  assert.deepEqual(await ids(), [1]);
  pass(31 * MINUTE);
  assert.deepEqual(await ids(), []);
});

test('the text is what the mirror can write', async () => {
  const { tidy, lettersIn } = await import('../src/notes/text.mjs');
  const same = ['Bin in 20 Minuten zu Hause ♥', 'Übergröße für Čapek, „ja“ – 5 €!', '<b>fett</b> https://example.org', '☺☀★☕ © 2026'];
  for (const text of same) assert.equal(tidy(text), text);
  for (const [text, tidied] of [
    ['  zwei\n\nZeilen\t ', 'zwei Zeilen'],
    ['Kuss ❤️ 😘 🙂 ⭐️', 'Kuss ♥ ♥ ☺ ★'],
    ['👨‍👩‍👧 Feier 🎉 1️⃣ 👍🏽 🇩🇪', 'Feier 1'],
    ['a\u202Eb\u200Bc\u0000d\uFEFFe\u2066f', 'abcdef'],
    ['e\u0301', '\u00e9'],
    ['Z\u0302\u0302\u0302\u0302\u0302algo', '\u1e90\u0302\u0302algo'],
    ['\u200B\u3164 ', ''],
  ]) assert.equal(tidy(text), tidied, JSON.stringify(text));
  assert.equal(lettersIn('ab♥𝒞'), 4);
});
