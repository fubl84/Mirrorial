const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');

// The earlier states: GET /api/history and the way back.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const files = () => fs.readdirSync(mirror.dataFile('history')).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
const setColor = (color) => mirror.save('mirror', ({ theme }) => { theme.accentColor = color; });
const setLanguage = (language) => mirror.save('system', ({ system }) => { system.displayLocale = language; });
const goBack = (id, newest) => mirror.ask('POST', `/api/history/${id}/restore`, { newest });

test('a mirror that nobody has changed yet has one state', async () => {
  const { newest, states } = await mirror.states();
  assert.equal(newest, 1);
  assert.deepEqual(states.map(({ id, changes, secrets }) => ({ id, changes, secrets })), [{ id: 1, changes: [], secrets: [] }]);
  assert.ok(Math.abs(Date.parse(states[0].at) - Date.now()) < 5000);
});

test('every save is one state that says what is different, with the name of the person or the part', async () => {
  const { sections: { mirror: wall, people } } = await mirror.readSettings();
  wall.value.modules.weather_1.config = { ...wall.value.modules.weather_1.config, location: 'Oldenburg', lat: 53.14, lon: 8.21 };
  people.value.household.members[2].places.school = { label: 'Schule', address: '', location: null };
  people.value.household.calendarRoles['familie-lindenweg@group.calendar.google.com'] = { role: 'info', info: 'other', work: false, mayLeave: false };
  assert.equal((await mirror.ask('PUT', '/api/settings', { mirror: wall, people })).status, 200);
  const { newest, states: [state] } = await mirror.states();
  assert.equal(newest, 2);
  const weather = contract('answers').find(({ name }) => name === 'the states of the mirror').answer.states[0].changes;
  assert.deepEqual(state.changes.filter(({ module }) => module), weather);
  const others = state.changes.filter(({ module }) => !module);
  assert.ok(others.some((change) => change.path === '/household/members/member_3/places/school/address' && change.name === 'Mia'));
  assert.ok(others.some((change) => change.path.startsWith('/household/calendarRoles/familie-lindenweg@group.calendar.google.com') && change.name === 'Familie'));
});

test('a state says whether something was added, removed or changed', async () => {
  const kinds = async () => Object.fromEntries((await mirror.states()).states[0].changes.map(({ path: place, kind }) => [place, kind]));
  await mirror.save('people', ({ household }) => {
    household.savedPlaces.push({ ...household.savedPlaces[0], id: 'place_new', name: 'Schwimmbad', tags: ['Freibad'] });
    household.members = household.members.filter(({ id }) => id !== 'member_4');
    household.members[0].name = 'Lena K.';
  });
  const { members } = contract('after').household;
  assert.deepEqual(await kinds(), { '/household/savedPlaces/place_new': 'added', '/household/members/member_4': 'removed', [`/household/members/${members[0].id}/name`]: 'changed' });
  await mirror.save('people', ({ household }) => { household.members.reverse(); });
  assert.deepEqual(await kinds(), { '/household/members': 'changed' });
});

test('an answer to the brief is called like what it is about', async () => {
  const answer = (id, match) => mirror.ask('POST', '/api/brief/rules', { rule: { id, origin: 'answer', match, hide: true } });
  await answer('answer-1', { scope: 'words', words: ['Turnen', 'Yoga'] });
  await answer('answer-2', { scope: 'series', uid: 'chor', title: 'Chorprobe' });
  const { states: [{ changes }] } = await mirror.states();
  assert.deepEqual(changes.map(({ name }) => name), ['Turnen, Yoga', 'Chorprobe']);
});

test('undo brings back exactly what was there, as a new state, and can be undone', async () => {
  const before = await mirror.readSettings();
  await setColor('#123456');
  const undone = await goBack(1, 2);
  assert.equal(undone.status, 200);
  assert.deepEqual(undone.json, { sections: { mirror: before.sections.mirror }, newest: 3 });
  assert.deepEqual(await mirror.readSettings(), before);
  assert.equal((await goBack(2, 3)).json.sections.mirror.value.theme.accentColor, '#123456');
  assert.deepEqual((await mirror.states()).states.map(({ id }) => id), [4, 3, 2, 1]);
});

test('an undo that comes after somebody else saved takes nothing back', async () => {
  await setColor('#123456');
  await setLanguage('en');
  const late = await goBack(1, 2);
  assert.equal(late.status, 409);
  assert.deepEqual(late.json, await mirror.states());
  assert.equal(late.json.newest, 3);
  const { sections } = await mirror.readSettings();
  assert.deepEqual([sections.mirror.value.theme.accentColor, sections.system.value.system.displayLocale], ['#123456', 'en']);
});

test('the same way back a second time does nothing and is no save of somebody else', async () => {
  const before = await mirror.readSettings();
  await setColor('#123456');
  // Two people press at the same moment, or the answer got lost and somebody presses again.
  const answers = [...await Promise.all([goBack(1, 2), goBack(1, 2)]), await goBack(1, 2)];
  assert.deepEqual(answers.map(({ status, json }) => [status, json.newest]), [[200, 3], [200, 3], [200, 3]]);
  const { rules, ...sections } = answers[2].json.sections;
  assert.deepEqual(sections, before.sections, 'a page that heard nothing gets all of it');
  assert.equal((await mirror.states()).newest, 3);
});

// As if the states until now had been made so many days earlier.
const makeOlder = (days) => files().forEach((name) => {
  const file = mirror.dataFile(`history/${name}`);
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...state, at: new Date(Date.parse(state.at) - days * 86400000).toISOString() }));
});

test('after an evening with many saves the mirror of the days before is still there', async () => {
  const colorOf = (day, count) => `#0000${day}${count}`;
  for (let day = 9; day >= 1; day -= 1) {
    for (let count = 1; count <= 2; count += 1) await setColor(colorOf(day, count));
    makeOlder(1);
  }
  const before = (await mirror.states()).newest;
  for (let count = 1; count <= 20; count += 1) await setColor(`#1111${`${count}`.padStart(2, '0')}`);
  const { newest, states } = await mirror.states();
  assert.equal(states.length, 20 + 7);
  const older = states.slice(20).map(({ id }) => id);
  assert.deepEqual(older, [0, 1, 2, 3, 4, 5, 6].map((day) => before - 2 * day), 'the last state of each of the seven days');
  assert.equal((await goBack(older[0], newest)).json.sections.mirror.value.theme.accentColor, colorOf(1, 2));
});

test('a state says that it is an earlier one again, and which', async () => {
  await setColor('#123456');
  const [{ cause, at }, { at: first }] = (await mirror.states()).states;
  assert.equal(cause, null);
  await goBack(1, 2);
  const { states } = await mirror.states();
  assert.deepEqual(states.map((state) => state.cause), [{ kind: 'restore', at: first }, null, null]);
  await goBack(2, 3);
  assert.deepEqual((await mirror.states()).states[0].cause, { kind: 'restore', at });
});

test('the 21st state pushes out the first, which can then not come back', async () => {
  for (let count = 1; count <= 20; count += 1) await setColor(`#0000${`${count}`.padStart(2, '0')}`);
  const { newest, states } = await mirror.states();
  assert.deepEqual([newest, states.length, states.at(-1).id], [21, 20, 2]);
  assert.equal(files().length, 20);
  const gone = await goBack(1, 21);
  assert.deepEqual([gone.status, gone.json.code], [404, 'no_such_state']);
  assert.equal((await goBack(2, 21)).json.sections.mirror.value.theme.accentColor, '#000001');
});

test('twenty answers in one evening are one state, and a save in between starts a new one', async () => {
  const answerQuestion = (number) => mirror.ask('POST', '/api/brief/rules', { rule: { id: `answer-${number}`, origin: 'answer', match: { scope: 'words', words: [`Termin ${number}`] }, hide: true } });
  await setColor('#123456');
  let newest;
  for (let number = 1; number <= 20; number += 1) {
    const { status, json } = await answerQuestion(number);
    assert.equal(status, 200, JSON.stringify(json));
    newest = json.newest;
  }
  const { states, newest: present } = await mirror.states();
  assert.equal(newest, present, 'the page needs the number for its undo');
  assert.equal(states.length, 3);
  assert.ok(states[0].changes.every(({ path: place, kind }) => place.startsWith('/services/context/') && kind === 'added'));
  assert.equal((await goBack(states[1].id, present)).status, 200);
  const kept = (await mirror.ask('GET', '/api/brief/rules')).json.rules.map(({ id }) => id);
  assert.deepEqual(kept.filter((id) => id.startsWith('answer-')), []);
  await answerQuestion(21);
  assert.equal((await mirror.states()).states.length, 5);
  assert.equal((await mirror.ask('DELETE', '/api/brief/rules/answer-21')).status, 200);
  const { states: [{ changes }] } = await mirror.states();
  assert.deepEqual(changes.map(({ path: place, kind }) => [place.split('/').at(-1), kind]), [['answer-21', 'removed']], 'it is the same state still');
});

test('going back does not bring back a key, and says so', async () => {
  await setColor('#123456');
  await mirror.ask('DELETE', '/api/secrets/routes.google');
  await setLanguage('en');
  const { states } = await mirror.states();
  assert.deepEqual(states.map(({ id, secrets }) => [id, secrets]), [[3, []], [2, ['routes.google']], [1, []]]);
  await goBack(1, 3);
  assert.equal((await mirror.readSettings()).secrets['routes.google'], false);
});

test('a calendar that was removed comes back with its link, its owner and its colour', async () => {
  const before = await mirror.readSettings();
  await mirror.save('calendars', (value) => { value.sources = value.sources.filter(({ id }) => id !== 'calendar_source_1'); });
  assert.equal((await mirror.readSettings()).secrets['calendar.calendar_source_1'], undefined);
  const { json } = await goBack(1, 2);
  assert.deepEqual(Object.keys(json.sections).sort(), ['brief', 'calendars', 'people'], 'the brief had it in its list');
  assert.deepEqual(await mirror.readSettings(), before);
});

test('the link of a removed calendar goes when no state knows the calendar any more', async () => {
  await mirror.save('calendars', (value) => { value.sources = value.sources.filter(({ id }) => id !== 'calendar_source_1'); });
  const hasLink = () => 'calendar.calendar_source_1' in mirror.inFile('secrets').secrets;
  for (let count = 1; count <= 18; count += 1) await setColor(`#0000${`${count}`.padStart(2, '0')}`);
  assert.equal(hasLink(), true);
  await setColor('#ffffff');
  assert.equal(hasLink(), false);
  assert.equal('calendar.calendar_source_2' in mirror.inFile('secrets').secrets, true);
});

test('what somebody changed by hand in a file is in the state before the next save', async () => {
  await setColor('#123456');
  const file = path.join(mirror.dir, 'config.json');
  const config = mirror.inFile('config');
  config.system.rotation = 0;
  fs.writeFileSync(file, JSON.stringify(config));
  await setLanguage('en');
  assert.deepEqual((await mirror.states()).states[0].changes.map((change) => change.path), ['/system/displayLocale']);
  await goBack(2, 3);
  const { sections: { system } } = await mirror.readSettings();
  assert.deepEqual([system.value.system.rotation, system.value.system.displayLocale], [0, 'de']);
});

test('a broken file of one state does not take the others away', async () => {
  await setColor('#123456');
  await setLanguage('en');
  fs.writeFileSync(mirror.dataFile('history/2.json'), '{"id":2,');
  assert.deepEqual((await mirror.states()).states.map(({ id }) => id), [3, 1]);
  assert.equal((await goBack(2, 3)).status, 404);
  assert.equal((await goBack(1, 3)).status, 200);
});

test('when the file of the present state is broken, going back still works', async () => {
  const before = await mirror.readSettings();
  await setColor('#123456');
  fs.writeFileSync(mirror.dataFile('history/2.json'), '');
  const { newest, states } = await mirror.states();
  assert.deepEqual([newest, states.map(({ id }) => id)], [2, [2, 1]]);
  assert.equal((await goBack(1, newest)).status, 200);
  assert.deepEqual(await mirror.readSettings(), before);
});

test('no number, no body', async () => {
  for (const id of ['x', '../1', '1.5', '-1']) assert.ok([404, 409].includes((await mirror.ask('POST', `/api/history/${encodeURIComponent(id)}/restore`, { newest: 1 })).status), id);
  await setColor('#123456');
  assert.equal((await mirror.ask('POST', '/api/history/1/restore')).status, 409);
});

test('"Show it now" of the festive days reaches the wall, and is no change: no state, no conflict, and the next save keeps it', async () => {
  const before = await mirror.readSettings();
  const { shown } = mirror.inFile('config');
  const { json: { until } } = await mirror.ask('POST', '/api/festive/try-out', { mode: 'christmas', look: 'paper' });
  const tryOut = { mode: 'christmas', look: 'paper', animations: false, until };
  assert.deepEqual([mirror.inFile('config').festive.tryOut, mirror.inFile('config').shown], [tryOut, shown]);
  assert.deepEqual(await mirror.readSettings(), before);
  assert.equal((await mirror.states()).newest, 1);
  assert.equal((await setColor('#123456')).status, 200);
  assert.deepEqual(mirror.inFile('config').festive.tryOut, tryOut);
});
