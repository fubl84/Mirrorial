const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { refusal } = require('./helpers/server');

// The examples of the contract, asked of the real backend. A text in <> stands for something long, and is only compared by kind.

const LINK = 'https://club.example.org/geheim-turnen.ics';
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen Halle 2', 'END:VCALENDAR', ''].join('\r\n');

// The mirror stands at state 17.
const startMirror = async () => {
  const mirror = await startFamilyMirror();
  fs.mkdirSync(mirror.dataFile('history'), { recursive: true });
  fs.writeFileSync(mirror.dataFile('history/17.json'), JSON.stringify({ id: 17, at: '2026-03-18T06:01:20.000Z', changes: [], secrets: [], isAnswer: false, values: {} }));
  return mirror;
};

const isPlaceholder = (value) => typeof value === 'string' && value.startsWith('<');
// Lays the placeholders and what is new each time over the real answer.
const alike = (example, real) => {
  if (isPlaceholder(example)) return real !== undefined && typeof real === 'object' ? example : real;
  if (Array.isArray(example) || typeof example !== 'object' || example === null) return real;
  return Object.fromEntries(Object.entries(real ?? {}).map(([name, value]) => [name, name === 'madeAt' ? example[name] : alike(example[name], value)]));
};

const play = async (mirror, { name, request, status, answer }) => {
  const got = await mirror.ask(request.method, request.path, request.body);
  const id = got.json?.id;
  const json = id && answer.id ? JSON.parse(got.text.replaceAll(id, answer.id)) : got.json;
  assert.deepEqual([got.status, alike(answer, json)], [status, answer], name);
};

test('adding a calendar', async (t) => {
  for (const example of contract('calendars')) {
    const mirror = await startMirror();
    mirror.network.answer = (url) => (url === LINK ? ICS : refusal(401));
    await play(mirror, example).finally(mirror.close);
  }
});

test('going back', async (t) => {
  const mirror = await startMirror();
  t.after(() => mirror.close());
  const { status, answer } = contract('answers').find(({ name }) => name === 'back, but there is a newer state');
  const late = await mirror.ask('POST', '/api/history/15/restore', { newest: 16 });
  assert.deepEqual([late.status, Object.keys(late.json), late.json.newest], [status, Object.keys(answer), answer.newest]);
});
