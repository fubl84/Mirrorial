const test = require('node:test');
const assert = require('node:assert/strict');
const { row } = require('./helpers/board');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { sample } = require('./helpers/live');

// POST /api/display/departures and the routes for the page, through the real ones. How Transitous is asked is in departures.test.js,
// and what is made of its answers in departuresBoard.test.js.

const NOW = '2026-03-18T06:02:00.000Z';
const STERN = { name: 'Am Stern', town: 'Bremen', lat: 53.0897, lon: 8.8372 };
const at = (time) => `2026-03-18T${time}+01:00`;

const ROWS = [
  row({ at: at('07:01'), line: '6', to: 'Universität', turn: 0, late: 2 }),
  row({ at: at('07:06'), line: '6', to: 'Flughafen', turn: 1 }),
  row({ at: at('07:09'), line: '24', to: 'Neue Vahr-Nord', turn: 0, mode: 'BUS', isCancelled: true }),
  row({ at: at('07:11'), line: 'RS1', to: 'Bremen-Farge', turn: 0, mode: 'REGIONAL_RAIL', number: '83712', platform: '3', late: 4, feed: 'de-DELFI' }),
  row({ at: at('07:11'), line: 'RS1', to: 'Bremen-Farge', turn: 0, mode: 'REGIONAL_RAIL', number: '83712' }),
  row({ at: at('07:16'), line: '6', to: 'Riensberg', turn: 0, late: 0 }),
  row({ at: at('08:41'), line: '6', to: 'Flughafen', turn: 1 }),
];
const morning = () => [row({ at: '2026-03-19T07:00+01:00', line: '10', to: 'Gröpelingen' }), row({ at: '2026-03-19T07:01+01:00', line: '10', to: 'Sebaldsbrück', turn: 1 })];
const transitous = (url, params) => {
  if (url.endsWith('/stoptimes')) return { stopTimes: params.time === NOW ? ROWS : morning() };
  if (url.endsWith('/geocode')) return sample('geocoderStops');
  return url.endsWith('/map/stops') ? sample('stopsAround') : null;
};
const boards = (mirror) => mirror.network.requests.filter(({ url }) => url.endsWith('/stoptimes'));

const startAt = async (t, change) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
  const mirror = await startFamilyMirror(change);
  t.after(mirror.close);
  mirror.network.answer = transitous;
  return mirror;
};

test('the examples of the contract, which the display and the page read too', async (t) => {
  const mirror = await startAt(t);
  for (const { name, network, request, status, answer } of contract('departures')) {
    mirror.network.answer = network === 'silent' ? () => null : transitous;
    const got = await mirror.ask(request.method, request.path, request.body);
    assert.deepEqual([got.status, got.json], [status, answer], name);
  }
});

test('where the stop is stands in no answer, no log and no address', async (t) => {
  const written = [];
  const keep = (text) => { written.push(`${text}`); return true; };
  for (const name of ['log', 'error', 'warn']) t.mock.method(console, name, (...parts) => keep(parts.join(' ')));
  const mirror = await startAt(t);
  t.mock.method(process.stdout, 'write', keep);
  const bodies = [];
  const ask = async (path, body) => { bodies.push((await mirror.ask('POST', path, body)).text); };
  await ask('/api/display/departures', { stop: STERN, lines: [] });
  await ask('/api/departures/lines', { stop: STERN });
  mirror.network.answer = () => null;
  await ask('/api/display/departures', { stop: { ...STERN, lat: 53.1234 }, lines: [] });
  await ask('/api/display/departures', { stop: { ...STERN, lon: 890.4321 }, lines: [] });
  await ask('/api/display/departures', '{"stop":{"lat":53.0897,');
  await mirror.ask('POST', '/api/departures/stops', {});
  await mirror.ask('POST', '/api/departures/stops', { text: 'Lindenweg' });
  t.mock.reset();
  assert.ok(written.some((line) => line.includes('/api/display/departures')), 'the question is in the log');
  const withoutTimes = written.map((line) => line.replace(/[\d.]+ ms/g, '')); // 8.894 ms is no place
  for (const text of [...bodies, ...withoutTimes]) assert.doesNotMatch(text, /53\.\d|8\.8|890|Lindenweg/);
});

test('a question without a whole stop asks nobody', async (t) => {
  const mirror = await startAt(t);
  const odd = [undefined, {}, [], { stop: null }, { stop: 'Am Stern' }, { stop: { ...STERN, lat: null } }, { stop: { ...STERN, lat: '53' } }, { stop: { ...STERN, lat: null, lon: null } },
    { stop: { ...STERN, lat: 91 } }, { stop: { ...STERN, name: ' ' } }, { stop: STERN, lines: '6' }, { stop: STERN, lines: [{ id: '', to: [] }] }, { stop: STERN, lines: [{ id: '6' }] }];
  for (const body of odd) {
    const { status, json } = await mirror.ask('POST', '/api/display/departures', body);
    assert.deepEqual([status, json.code], [400, 'unreadable'], JSON.stringify(body));
  }
  assert.equal(boards(mirror).length, 0);
  for (const path of ['/api/display/departures', '/api/departures/lines', '/api/departures/stops']) {
    assert.equal((await mirror.request('POST', path)).status, 401, 'nor without the access token');
  }
});

test('the display, the live picture and the page share one question', async (t) => {
  const mirror = await startAt(t);
  const body = { stop: STERN, lines: [] };
  await Promise.all([mirror.ask('POST', '/api/display/departures', body), mirror.ask('POST', '/api/display/departures', { ...body, lines: [{ id: '6', to: [] }] }), mirror.ask('POST', '/api/departures/lines', { stop: STERN })]);
  assert.deepEqual(boards(mirror).map(({ params }) => params.time), [NOW, '2026-03-19T06:00:00.000Z']);
});

test('the settings of a tile: what can be saved, and what the mirror says about the rest', async (t) => {
  const mirror = await startAt(t);
  const save = async (config) => (await mirror.save('mirror', (value) => { value.modules.bus = { type: 'departures', config, seen }; })).json;
  const seen = { morning: true, day: true, night: false };
  const usual = { stop: STERN, walkMinutes: 6, lines: [{ id: '6', to: ['Universität', 'Riensberg'] }, { id: 'RS1', to: [] }] };
  const problems = async (change) => (await save({ ...usual, ...change })).map(({ path, code }) => `${path.replace('/modules/bus/config', '')} ${code}`);
  assert.deepEqual(await problems({ walkMinutes: 61 }), ['/walkMinutes out_of_range']);
  assert.deepEqual(await problems({ walkMinutes: 2.5 }), ['/walkMinutes out_of_range']);
  assert.deepEqual(await problems({ stop: { ...STERN, lon: null } }), ['/stop/lon missing']);
  assert.deepEqual(await problems({ lines: [{ id: '6', to: ['A', 'A'] }, { id: '6', to: [] }] }), ['/lines/6/to/1 twice', '/lines/6 twice']);
  assert.deepEqual(await problems({ lines: [{ id: '6', to: [''] }] }), ['/lines/6/to/0 unreadable']);
  assert.deepEqual(await problems({ platform: '1' }), ['/platform unknown']);
  await save(usual);
  assert.deepEqual(mirror.inFile('config').modules.bus, { type: 'departures', config: usual, seen });
});
