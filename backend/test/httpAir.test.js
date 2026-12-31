const test = require('node:test');
const assert = require('node:assert/strict');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { sample } = require('./helpers/live');
const { eventually } = require('./helpers/weekMirror');

// GET /api/display/air through the real routes, and the settings of the tile. What the service behind it does is in air.test.js.

const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const questions = (mirror) => mirror.network.requests.filter(({ url }) => url === AIR);
const NOW = '2026-04-18T05:02:00.000Z'; // the birches flower

// In Berlin it is the recorded day. Far away there are no pollen, but bad air and a strong sun.
const answer = (url, params) => {
  if (url !== AIR) return {};
  const day = sample('air');
  if (params.latitude === '52.52') return day;
  if (params.latitude !== '40.71') return null;
  const { time, uv_index: sun } = day.hourly;
  return { ...day, timezone: 'America/New_York', hourly: { ...Object.fromEntries(Object.keys(day.hourly).map((name) => [name, time.map(() => null)])), time: time.map((each) => each + 6 * 3600), uv_index: sun.map((each) => each * 2), european_aqi: time.map(() => 83) } };
};
const startAt = async (t, change) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
  const mirror = await startFamilyMirror(change);
  t.after(mirror.close);
  mirror.network.answer = answer;
  return mirror;
};

test('the examples of the contract, which the display reads too', async (t) => {
  const mirror = await startAt(t);
  for (const { name, request, status, answer: wanted } of contract('air')) {
    const got = await mirror.ask(request.method, request.path);
    assert.deepEqual([got.status, got.json], [status, wanted], name);
  }
});

test('without a place nobody is asked', async (t) => {
  const mirror = await startAt(t);
  for (const query of ['', '?lat=&lon=', '?lat=91&lon=8', '?q=%20']) {
    const { status, json } = await mirror.ask('GET', `/api/display/air${query}`);
    assert.deepEqual([status, json.code], [400, 'unreadable'], query);
  }
  assert.equal(questions(mirror).length, 0);
  assert.equal((await mirror.request('GET', '/api/display/air?lat=52.52&lon=13.41')).status, 401, 'nor without the access token');
});

const seen = { morning: true, day: true, night: false };
const everything = { pollen: { alder: true, birch: true, grass: true, mugwort: true, ragweed: true, olive: true }, uv: true, air: true };

test('the settings of a tile: what can be saved, and what the mirror says about the rest', async (t) => {
  const mirror = await startAt(t);
  const save = async (config) => (await mirror.save('mirror', (value) => { value.modules.air_1 = { type: 'air', config, seen }; })).json;
  const problems = async (config) => (await save(config)).map(({ path, code }) => `${path.replace('/modules/air_1/config', '')} ${code}`);
  assert.deepEqual(await problems({ ...everything, uv: 'yes' }), ['/uv wrong_type']);
  assert.deepEqual(await problems({ ...everything, pollen: { ...everything.pollen, oak: true } }), ['/pollen/oak unknown']);
  assert.deepEqual(await problems({ pollen: everything.pollen, uv: true }), ['/air missing']);
  await save({ ...everything, air: false });
  assert.deepEqual(mirror.inFile('config').modules.air_1, { type: 'air', config: { ...everything, air: false }, seen });
});

test('the brief asks only for a family that has the tile on its mirror, and only tells what it has chosen', async (t) => {
  // A calendar that was not read for a while is the more important note.
  const mirror = await startAt(t, (files) => ({ ...files, calendarCache: { ...files.calendarCache, events: [], sources: [] } }));
  await mirror.save('people', ({ household }) => { household.members = []; household.calendarRoles = {}; });
  const change = async (edit) => {
    await mirror.save('mirror', ({ modules, layouts }) => {
      Object.values(modules).filter(({ type }) => type === 'weather').forEach(({ config }) => Object.assign(config, { lat: 52.52, lon: 13.41 }));
      edit(modules, layouts);
    });
    // The brief looks at the parts of the mirror every 15 minutes, and at once when a setting of its own changes.
    await mirror.save('system', ({ system }) => { system.timeFormat = system.timeFormat === '24h' ? '12h' : '24h'; });
  };
  const note = async () => (await mirror.ask('GET', '/api/display/context')).json.card.note;
  const hang = (config) => change((modules, { portrait }) => {
    modules.air_1 = { type: 'air', config, seen };
    if (!portrait.places.some(({ id }) => id === 'air_1')) portrait.places[0] = { ...portrait.places[0], id: 'air_1' };
  });

  await change((modules) => { modules.air_1 = { type: 'air', config: everything, seen }; });
  await note();
  await new Promise((resolve) => { setTimeout(resolve, 200); });
  assert.equal(questions(mirror).length, 0, 'it is set up, but not on the mirror');

  await hang(everything);
  await eventually(async () => assert.equal(await note(), 'Birkenpollen hoch'));
  await hang({ ...everything, pollen: { ...everything.pollen, birch: false } });
  await eventually(async () => assert.equal(await note(), null));
  assert.equal(questions(mirror).length, 1);
});
