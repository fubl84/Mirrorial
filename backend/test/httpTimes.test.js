const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');

// The times of day: what the settings hold, and what the wall gets of it.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const wallOf = ({ gridLayouts, gridLayout, shown }) => ({ gridLayouts, gridLayout, shown });
const readWall = () => wallOf(mirror.inFile('config'));
const readTimes = async () => (await mirror.readSettings()).sections.mirror.value.scenes;
const switchOn = () => mirror.save('mirror', ({ scenes }) => { scenes.enabled = true; });

test('a mirror from before has them switched off, and its first save leaves the wall as it is', async () => {
  const before = contract('after').config;
  assert.equal('scenes' in before, false);
  assert.deepEqual(await readTimes(), { enabled: false, starts: { morning: '05:00', day: '11:00', night: '21:30' }, nightLight: 50 });
  await mirror.save('people', ({ household }) => { household.members[0].nickname = 'Le'; });
  assert.equal(mirror.inFile('config').scenes.enabled, false);
  assert.deepEqual(readWall(), wallOf(before));
});

test('one switch turns them on, and the wall learns the times and what is seen', async () => {
  assert.equal((await switchOn()).status, 200);
  const { scenes, gridLayout, shown } = mirror.inFile('config');
  assert.equal(scenes.enabled, true);
  assert.deepEqual(gridLayout.modules.filter(({ seen }) => seen.night).map(({ type }) => type), ['clock', 'daily_brief']);
  assert.notEqual(shown, contract('after').config.shown);
});

test('a time that is not after the one before it is refused where it stands', async () => {
  const refused = async (starts) => {
    const { status, json } = await mirror.save('mirror', ({ scenes }) => { Object.assign(scenes.starts, starts); });
    return status === 200 ? 'stored' : json.map(({ path, code }) => `${path.replace('/scenes/starts/', '')} ${code}`).join();
  };
  assert.equal(await refused({ night: '09:30' }), 'night out_of_range');
  assert.equal(await refused({ night: '11:00' }), 'night out_of_range');
  assert.equal(await refused({ night: '05:00' }), 'night out_of_range');
  assert.equal(await refused({ day: '05:00' }), 'day out_of_range');
  assert.equal(await refused({ day: '04:00' }), 'day out_of_range');
  assert.equal(await refused({ morning: '12:00' }), 'day out_of_range');
  assert.equal(await refused({ day: '23:00' }), 'night out_of_range');
  assert.equal(await refused({ day: '' }), 'day unreadable');
  assert.deepEqual((await readTimes()).starts, { morning: '05:00', day: '11:00', night: '21:30' });
  assert.equal(await refused({ night: '00:30' }), 'stored', 'the night can begin after midnight');
});

test('the light and the switch of a tile can only be what the page offers', async () => {
  const { json } = await mirror.save('mirror', ({ scenes, modules }) => {
    scenes.nightLight = 0;
    modules.clock_1.seen.night = 'no';
    modules.rotator_1.seen = { morning: true, day: true, night: true };
  });
  assert.deepEqual(json.map(({ path, code }) => `${path} ${code}`), ['/scenes/nightLight not_a_choice', '/modules/clock_1/seen/night wrong_type', '/modules/rotator_1/seen unknown']);
});

test('a wrong order in the file, from an edit by hand, stops nobody who changes something else', async () => {
  await mirror.close();
  mirror = await startFamilyMirror((files) => {
    files.config.scenes = { enabled: true, starts: { morning: '05:00', day: '11:00', night: '09:30' } };
    return files;
  });
  assert.equal((await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; })).status, 200);
  assert.deepEqual(await readTimes(), { enabled: true, starts: { morning: '05:00', day: '11:00', night: '09:30' }, nightLight: 50 });
});

test('each switch of a tile is a change of its own, and going back brings back that one', async () => {
  await switchOn();
  await mirror.save('mirror', ({ modules }) => { modules.weather_1.seen.night = true; });
  await mirror.save('mirror', ({ modules, scenes }) => { modules.calendar_1.seen.morning = true; modules.ha_1.seen.morning = true; scenes.starts.night = '22:00'; });
  const { newest, states: [{ changes }] } = await mirror.states();
  assert.deepEqual(changes.map(({ path, kind, module }) => [path, kind, module]), [
    ['/scenes/starts/night', 'changed', ''], ['/modules/ha_1/seen/morning', 'changed', 'home_assistant'], ['/modules/calendar_1/seen/morning', 'changed', 'calendar'],
  ]);
  assert.equal((await mirror.ask('POST', `/api/history/${newest - 1}/restore`, { newest })).status, 200);
  const { modules, scenes } = (await mirror.readSettings()).sections.mirror.value;
  assert.deepEqual([modules.calendar_1.seen.morning, modules.ha_1.seen.morning, modules.weather_1.seen.night, scenes.starts.night], [false, false, true, '21:30']);
});

const takeOut = (section) => {
  delete section.scenes;
  Object.values(section.modules).forEach((module) => { delete module.seen; });
};

test('a backup and an earlier state from before the times switch them off, and the wall is as it was then', async () => {
  const before = readWall();
  const file = (await mirror.ask('GET', '/api/backup')).json;
  takeOut(file.sections.mirror);
  await switchOn();
  await mirror.save('mirror', ({ modules }) => { modules.clock_1.seen.day = false; });
  assert.notDeepEqual(readWall(), before);
  assert.equal((await mirror.ask('POST', '/api/backup', { file, newest: 3 })).status, 200);
  assert.deepEqual([(await readTimes()).enabled, readWall()], [false, before]);

  await switchOn();
  const name = mirror.dataFile('history/1.json');
  const state = JSON.parse(fs.readFileSync(name, 'utf8'));
  takeOut(state.values.mirror);
  fs.writeFileSync(name, JSON.stringify(state));
  assert.equal((await mirror.ask('POST', '/api/history/1/restore', { newest: 5 })).status, 200);
  assert.deepEqual([(await readTimes()).enabled, readWall()], [false, before]);
});

// ---- One hour ----

const show = async (scene) => (await mirror.ask('POST', '/api/scenes/now', { scene })).json;
const readNow = async () => (await mirror.ask('GET', '/api/state')).json.mirror.now;

test('one hour of a time of day reaches the wall and every phone, and is no change: no state, no conflict', async () => {
  await switchOn();
  const [before, { shown }, { newest }] = [await mirror.readSettings(), mirror.inFile('config'), await mirror.states()];
  const asked = Date.now();
  const { success, until } = await show('night');
  assert.ok(success && Date.parse(until) >= asked + 3600_000 && Date.parse(until) <= Date.now() + 3600_000);
  assert.deepEqual([mirror.inFile('config').scenes.now, await readNow()], [{ scene: 'night', until }, { scene: 'night', until }]);
  assert.equal(mirror.inFile('config').shown, shown);
  assert.deepEqual(await mirror.readSettings(), before);
  assert.equal((await mirror.states()).newest, newest);

  // It goes on when somebody saves something or tries a celebration out.
  assert.equal((await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; })).status, 200);
  await mirror.ask('POST', '/api/festive/try-out', { mode: 'birthday' });
  assert.deepEqual([(await readNow()).until, mirror.inFile('config').festive.tryOut.mode], [until, 'birthday']);
  assert.equal((await show('morning')).success, true);
  assert.deepEqual([(await readNow()).scene, mirror.inFile('config').festive.tryOut.mode], ['morning', 'birthday']);

  await mirror.save('mirror', ({ scenes }) => { scenes.enabled = false; });
  assert.equal(await readNow(), null, 'without times of day none is shown');
  await switchOn();

  assert.deepEqual(await show(null), { success: true, until: null });
  assert.deepEqual([await readNow(), 'now' in mirror.inFile('config').scenes], [null, false]);
});

test('it is over after an hour, and one that ends later than that counts for nothing', async (t) => {
  await switchOn();
  await show('day');
  const { until } = await readNow();
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(until) - 1000 });
  assert.equal((await readNow()).scene, 'day');
  t.mock.timers.setTime(Date.parse(until));
  assert.equal(await readNow(), null);
  t.mock.timers.setTime(Date.parse(until) - 3601_000);
  assert.equal(await readNow(), null, 'the clock was set back');
});

test('only a time of day can be shown, and none while they are switched off', async () => {
  const before = mirror.readFile('config.json');
  for (const body of [{}, { scene: 'evening' }, { scene: ['night'] }, { scene: '' }, { scene: true }]) {
    const { status, json } = await mirror.ask('POST', '/api/scenes/now', body);
    assert.deepEqual([status, json.code], [400, 'not_a_choice'], JSON.stringify(body));
  }
  assert.equal(mirror.readFile('config.json'), before);
  assert.deepEqual(await show('night'), { success: true, until: null });
  assert.equal(await readNow(), null);
});
