const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const { startServer } = require('./helpers/server');
const { refuseChanges } = require('../src/updates/noChanges');

// What somebody saves while the mirror changes its version would be gone when it goes back. So it is refused, and nothing else is.

let server;
let unfinished;
const during = (phase) => {
  fs.mkdirSync(path.dirname(unfinished), { recursive: true });
  fs.writeFileSync(unfinished, phase === 'half' ? '{"pha' : JSON.stringify({ kind: 'update', from: '/a', to: '/b', phase, code: null }));
};
before(async () => {
  server = await startServer({ trustLocal: false });
  unfinished = path.join(process.env.MIRRORIAL_APPS_DIR, 'unfinished');
});
after(() => server.close());
beforeEach(() => fs.rmSync(unfinished, { force: true }));

const STORES = {
  'PUT /api/settings': null,
  'PUT /api/secrets/:name': null,
  'DELETE /api/secrets/:name': null,
  'DELETE /api/settings/old-copies/:name': null,
  'POST /api/history/:id/restore': null,
  'POST /api/backup': null,
  'POST /api/security/pin': null,
  'POST /api/calendars': null,
  'POST /api/brief/rules': null,
  'DELETE /api/brief/rules/:id': null,
  'POST /api/auth/google/init': null, // or somebody would find out only after the pages of Google
  'POST /api/auth/google/disconnect': null,
  'POST /api/festive/try-out': null,
  'POST /api/scenes/now': null,
  'POST /api/notes': null,
  'DELETE /api/notes/:id': null,
  'PUT /api/phones': null,
  'POST /api/phones/new-address': null,
  'POST /api/phones/pairing': null,
  'POST /api/phones/pairing/yes': null,
  'DELETE /api/phones/pairing': null,
  'DELETE /api/phones/:id': null,
};
const GOES_ON = [
  'POST /api/security/login', 'POST /api/security/device-key', 'POST /api/system/:command', 'POST /api/updates/ask', 'POST /api/updates/install', 'POST /api/updates/back', 'POST /api/display/status', 'POST /api/display/departures', 'POST /api/display/travel-time', 'POST /api/display/notes/:id/shown', 'POST /api/departures/lines', 'POST /api/departures/stops', 'POST /api/brief/rules/parse', 'POST /api/calendars/read', 'POST /api/calendars/:source/test', 'POST /api/connections/:id/test', 'POST /api/backup/with-keys',
];
const split = (route) => { const [method, name] = route.split(' '); return [method, name.replace(/:\w+/g, 'x')]; };
const filesOf = () => [process.env.MIRRORIAL_CONFIG_PATH, process.env.MIRRORIAL_DATA_DIR].flatMap((place) => (fs.statSync(place).isFile() ? [place] : fs.readdirSync(place, { recursive: true }).map((name) => path.join(place, name))))
  .filter((file) => fs.statSync(file).isFile()).map((file) => [file, fs.readFileSync(file, 'utf8')]);

test('for every route that changes something it is decided whether it stores something', () => {
  // eslint-disable-next-line global-require
  const routes = require('../index').app._router.stack.flatMap(({ route }) => (route ? Object.keys(route.methods).filter((method) => method !== 'get').map((method) => `${method.toUpperCase()} ${route.path}`) : []));
  assert.deepEqual(routes.sort(), [...Object.keys(STORES), ...GOES_ON].sort());
});

test('what is stored is refused with a code of its own, and nothing changes', async () => {
  await server.save('system', ({ system }) => { system.rotation = 90; });
  const was = filesOf();
  during('changing');
  for (const route of Object.keys(STORES)) {
    const { status, json } = await server.ask(...split(route), {});
    assert.deepEqual([status, json.code], [503, 'updating'], route);
  }
  assert.deepEqual(filesOf(), was);
  assert.equal((await server.request('PUT', '/api/settings', { body: {} })).status, 401, 'a stranger does not learn it');
});

test('reading, the login and all that stores nothing go on', async () => {
  during('changing');
  for (const route of ['/api/settings', '/api/updates', '/api/history', '/api/backup', '/api/state']) assert.equal((await server.ask('GET', route)).status, 200, route);
  assert.equal((await server.request('POST', '/api/security/login', { body: { code: server.token } })).status, 200);
  assert.equal((await server.ask('POST', '/api/display/status', { width: 1080, height: 1920 })).status, 200);
  assert.notEqual((await server.ask('POST', '/api/backup', { file: {}, check: true })).json.code, 'updating');
  // Not over HTTP: one of them switches the computer off.
  for (const route of GOES_ON) {
    const [method, name] = split(route);
    let isLetThrough = false;
    await refuseChanges(async () => true)({ method, path: name.slice('/api'.length), body: {} }, null, () => { isLetThrough = true; });
    assert.ok(isLetThrough, route);
  }
});

for (const [phase, isRefused] of [['keeping', true], ['changing', true], ['returning', true], ['confirmed', false], ['returned', false], ['half', false]]) {
  test(`a change is ${isRefused ? 'refused' : 'stored'} with an update that is ${phase}`, async () => {
    const rotationNow = async () => (await server.readSettings()).sections.system.value.system.rotation;
    during(phase);
    const rotation = await rotationNow() === 90 ? 0 : 90;
    const { status } = await server.save('system', ({ system }) => { system.rotation = rotation; });
    assert.deepEqual([status, await rotationNow() === rotation], isRefused ? [503, false] : [200, true]);
  });
}
