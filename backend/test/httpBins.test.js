const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const { startFamilyMirror } = require('./helpers/familyMirror');
const { anthropicAnswer } = require('./helpers/fakeLlm');
const { eventually, startWeekMirror } = require('./helpers/weekMirror');

// The bins with dates by hand, over HTTP: from the settings page onto the mirror, and where they must not go.

const glass = { id: 'bin_1', name: 'Altglas', color: '', first: '2026-03-18', everyWeeks: 8, moved: [] };
const paper = { id: 'bin_2', name: 'Altpapier', color: '#a855f7', first: '2026-03-06', everyWeeks: 2, moved: [{ from: '2026-04-03', to: '2026-04-04' }] };

test('what somebody enters by hand is on the mirror with the next answer', async (t) => {
  const mirror = await startWeekMirror();
  t.after(() => mirror.close());
  const asked = [];
  mirror.network.answer = (url, params, body) => {
    if (!url.startsWith('https://api.anthropic.com/')) return mirror.answerAsPlanned(url, params);
    asked.push(body);
    return anthropicAnswer(JSON.stringify({ items: [] }));
  };
  await mirror.request('PUT', '/api/secrets/ai.anthropic', { token: mirror.token, body: { value: 'sk-secret-0123456789', untested: true } });
  await mirror.save('connections', ({ services }) => { Object.assign(services.llm, { provider: 'anthropic', model: 'claude-haiku-5-5' }); });
  await mirror.save('brief', ({ services }) => { services.llm = { enabled: true, privacyMode: 'full' }; });
  mirror.goTo('2026-03-17', '18:00');
  await mirror.sync();
  const [eventsBefore, calendarsBefore] = [await mirror.get('/api/display/calendar/events'), await mirror.get('/api/calendars')];
  assert.deepEqual((await mirror.context()).bins.map(({ day, name }) => `${day} ${name}`), ['2026-03-17 Restmüll', '2026-03-20 Papiertonne']);

  await mirror.save('people', ({ household }) => { household.bins = [glass, paper]; });
  const { bins } = await eventually(async () => {
    const answer = await mirror.context();
    assert.ok(answer.card.lines.some(({ when, main }) => when.time === 'Abend' && main === 'Altglas rausstellen'));
    return answer;
  });
  assert.deepEqual(bins.slice(0, 5), [
    { day: '2026-03-17', name: 'Restmüll', color: '#a1a1aa' },
    { day: '2026-03-18', name: 'Altglas', color: '#2dd4bf' },
    { day: '2026-03-20', name: 'Papiertonne', color: '#a855f7' }, // the calendar has it too, and the family chose the colour
    { day: '2026-04-04', name: 'Altpapier', color: '#a855f7' },
    { day: '2026-04-17', name: 'Altpapier', color: '#a855f7' },
  ]);
  const line = (await mirror.get('/api/brief/explain')).lines.find(({ key }) => key.startsWith('bins:'));
  assert.deepEqual(line.evidence, [{ what: 'start', value: '2026-03-18', evidence: 'user', calendar: '' }]);

  // Nobody else gets them: no calendar on the mirror, no list, no question, no AI.
  await mirror.sync();
  assert.deepEqual(await mirror.get('/api/display/calendar/events'), eventsBefore);
  const { calendars } = await mirror.get('/api/calendars');
  assert.deepEqual(calendars, calendarsBefore.calendars);
  assert.doesNotMatch(JSON.stringify(await mirror.get('/api/brief/questions')), /Altglas|Altpapier/);
  assert.ok(asked.length > 0);
  assert.doesNotMatch(asked.join(), /Altglas|Altpapier|bins-by-hand/);
});

test('without the reminder in the brief the part of the mirror still has its dates', async (t) => {
  const mirror = await startWeekMirror();
  t.after(() => mirror.close());
  mirror.goTo('2026-03-17', '18:00');
  await mirror.save('people', ({ household }) => { household.bins = [glass]; });
  await mirror.save('brief', ({ services }) => { services.context.signals.household = false; });
  await eventually(async () => {
    const { bins, card } = await mirror.context();
    assert.doesNotMatch(JSON.stringify(card), /Altglas/);
    assert.ok(bins.some(({ name }) => name === 'Altglas'));
  });
});

// ---- the settings ----

const start = async (t, change) => {
  const mirror = await startFamilyMirror(change);
  t.after(() => mirror.close());
  return mirror;
};
const binsOf = async (mirror) => (await mirror.readSettings()).sections.people.value.household.bins;

test('settings from version 2.0 without bins have none, and nothing needs to be carried over', async (t) => {
  const mirror = await start(t, (files) => {
    delete files.household.bins;
    return files;
  });
  assert.deepEqual(await binsOf(mirror), []);
  assert.equal((await mirror.save('people', ({ household }) => { household.members[3].birthdate = '2021-05-05'; })).status, 200);
  assert.deepEqual(mirror.inFile('household').bins, []);
  assert.deepEqual((await mirror.states()).states[0].changes.map(({ path }) => path), ['/household/members/member_4/birthdate']);
});

test('a bin is stored as it is sent, and a save says what was changed', async (t) => {
  const mirror = await start(t);
  await mirror.save('people', ({ household }) => { household.bins = [glass, paper]; });
  assert.deepEqual(mirror.inFile('household').bins, [glass, paper]);
  await mirror.save('people', ({ household }) => { household.bins[0].moved = [{ from: '2026-03-18', to: '' }]; });
  await mirror.save('people', ({ household }) => { household.bins.pop(); });
  assert.deepEqual((await mirror.states()).states.slice(0, 3).map(({ changes }) => changes.map(({ path, kind, name }) => [path, kind, name])), [
    [['/household/bins/bin_2', 'removed', 'Altpapier']],
    [['/household/bins/bin_1/moved', 'changed', 'Altglas']],
    [['/household/bins/bin_1', 'added', 'Altglas'], ['/household/bins/bin_2', 'added', 'Altpapier']],
  ]);
  const { newest, states } = await mirror.states();
  assert.equal((await mirror.ask('POST', `/api/history/${states[1].id}/restore`, { newest })).status, 200);
  assert.equal((await binsOf(mirror)).length, 2, 'and it can be undone');
});

test('what cannot be is refused with its place', async (t) => {
  const mirror = await start(t);
  const wrong = [
    [{ name: ' ' }, 'name', 'missing'],
    [{ color: 'grey' }, 'color', 'unreadable'],
    [{ first: '' }, 'first', 'missing'],
    [{ first: '2026-02-30' }, 'first', 'unreadable'],
    [{ everyWeeks: -1 }, 'everyWeeks', 'out_of_range'],
    [{ everyWeeks: 9 }, 'everyWeeks', 'out_of_range'],
    [{ everyWeeks: 1.5 }, 'everyWeeks', 'out_of_range'],
    [{ moved: [{ from: '', to: '' }] }, 'moved/0/from', 'unreadable'],
    [{ moved: [{ from: '2026-04-03', to: 'Samstag' }] }, 'moved/0/to', 'unreadable'],
    [{ moved: [{ from: '2026-04-03' }] }, 'moved/0/to', 'missing'],
    [{ weekday: 3 }, 'weekday', 'unknown'],
  ];
  for (const [part, place, code] of wrong) {
    const { status, json } = await mirror.save('people', ({ household }) => { household.bins = [{ ...paper, ...part }]; });
    assert.deepEqual([status, json], [422, [{ path: `/household/bins/bin_2/${place}`, code }]], JSON.stringify(part));
  }
  assert.deepEqual(await binsOf(mirror), []);
});

test('the backup file has the bins, and one from version 2.0 without any can still be loaded', async (t) => {
  const mirror = await start(t);
  await mirror.save('people', ({ household }) => { household.bins = [glass, paper]; });
  const file = (await mirror.ask('GET', '/api/backup')).json;
  assert.deepEqual(file.sections.people.household.bins, [glass, paper]);

  const older = structuredClone(file);
  delete older.sections.people.household.bins;
  const newest = async () => (await mirror.states()).newest;
  assert.equal((await mirror.ask('POST', '/api/backup', { file: older, newest: await newest() })).status, 200);
  assert.deepEqual(await binsOf(mirror), []);
  assert.equal((await mirror.ask('POST', '/api/backup', { file, newest: await newest() })).status, 200);
  assert.deepEqual(await binsOf(mirror), [glass, paper]);
});

test('a state from before the update can come back', async (t) => {
  const mirror = await start(t);
  await mirror.save('people', ({ household }) => { household.bins = [glass]; });
  const [now, before] = (await mirror.states()).states;
  const file = mirror.dataFile(`history/${before.id}.json`);
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete state.values.people.household.bins;
  fs.writeFileSync(file, JSON.stringify(state));
  assert.equal((await mirror.ask('POST', `/api/history/${before.id}/restore`, { newest: now.id })).status, 200);
  assert.deepEqual(await binsOf(mirror), []);
});
