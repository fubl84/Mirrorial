const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { refusal, TOKEN } = require('./helpers/server');

// The examples of the contract, asked of the real backend. A text in <> stands for something long, and is only compared by kind.

const LINK = 'https://club.example.org/geheim-turnen.ics';
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen Halle 2', 'END:VCALENDAR', ''].join('\r\n');

// The mirror stands at state 17. Something in it is different from what is in the backup files.
const startMirror = async () => {
  const mirror = await startFamilyMirror((files) => {
    delete files.secrets.secrets.homeAssistant;
    files.secrets.secrets['routes.google'].value = 'geheim-anders';
    files.config.theme.accentColor = '#123456';
    return files;
  });
  fs.mkdirSync(mirror.dataFile('history'), { recursive: true });
  fs.writeFileSync(mirror.dataFile('history/17.json'), JSON.stringify({ id: 17, at: '2026-03-18T06:01:20.000Z', changes: [], secrets: [], isAnswer: false, values: {} }));
  return mirror;
};

const readFiles = async () => {
  const mirror = await startFamilyMirror();
  const file = (await mirror.ask('GET', '/api/backup')).json;
  const withKeys = (await mirror.ask('POST', '/api/backup/with-keys', { code: TOKEN })).json;
  await mirror.close();
  const { people, ...sections } = file.sections;
  return {
    '<the file>': file, '<the file with keys>': withKeys, '<all but people>': sections, '<the access code>': TOKEN,
  };
};

const filled = (value, texts) => JSON.parse(JSON.stringify(value), (key, each) => texts[each] ?? each);
const isPlaceholder = (value) => typeof value === 'string' && value.startsWith('<');
// Lays the placeholders and what is new each time over the real answer.
const alike = (example, real) => {
  if (isPlaceholder(example)) return real !== undefined && typeof real === 'object' ? example : real;
  if (Array.isArray(example) || typeof example !== 'object' || example === null) return real;
  return Object.fromEntries(Object.entries(real ?? {}).map(([name, value]) => [name, name === 'madeAt' ? example[name] : alike(example[name], value)]));
};

const play = async (mirror, { name, request, status, answer }, texts = {}) => {
  const got = await mirror.ask(request.method, request.path, request.body && filled(request.body, texts));
  const id = got.json?.id;
  const json = id && answer.id ? JSON.parse(got.text.replaceAll(id, answer.id)) : got.json;
  assert.deepEqual([got.status, alike(answer, json)], [status, answer], name);
};

test('the backup file', async (t) => {
  const texts = await readFiles();
  const mirror = await startMirror();
  t.after(() => mirror.close());
  for (const example of contract('backup')) await play(mirror, example, texts);
});

test('adding a calendar', async (t) => {
  for (const example of contract('calendars')) {
    const mirror = await startMirror();
    mirror.network.answer = (url) => (url === LINK ? ICS : refusal(401));
    await play(mirror, example).finally(mirror.close);
  }
});

test('removing a key, and the old copies that still hold it', async (t) => {
  const mirror = await startMirror();
  t.after(() => mirror.close());
  const folder = mirror.dataFile('before-admin');
  fs.mkdirSync(folder);
  fs.writeFileSync(`${folder}/config.json`, JSON.stringify({ services: { routes: { apiKey: 'geheim-anders' } } }));
  const examples = ['a key is removed', 'what is kept beside the settings', 'an old copy is deleted'].map((wanted) => contract('answers').find(({ name }) => name === wanted));
  fs.utimesSync(folder, ...Array(2).fill(new Date(examples[1].answer.oldCopies[0].at)));
  for (const example of examples) await play(mirror, example);
});

test('going back', async (t) => {
  const mirror = await startMirror();
  t.after(() => mirror.close());
  const { status, answer } = contract('answers').find(({ name }) => name === 'back, but there is a newer state');
  const late = await mirror.ask('POST', '/api/history/15/restore', { newest: 16 });
  assert.deepEqual([late.status, Object.keys(late.json), late.json.newest], [status, Object.keys(answer), answer.newest]);
});
