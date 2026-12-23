const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { refusal, startServer } = require('./helpers/server');

// A house of version 1 whose travel is off and whose Google Routes are on. Bus and train came from Google, and the way by car was
// always an estimate: the question said that the drive begins now, and when it arrived that was over.

const ROUTE = { duration: '1440s', staticDuration: '1200s', distanceMeters: 14000, legs: [{ steps: [] }] };

test('the way by car comes from Google with the traffic of now, once in the time that was set before', async (t) => {
  const { config, household, secrets } = structuredClone(require('./fixtures/contract/before.json'));
  Object.assign(config.services.routing, { enabled: false, googleRoutesEnabled: true, googleRoutesForAllModes: true, refreshMinutes: 60 });
  Object.assign(config.services.travel, { enabled: false, googleRoutesEnabled: true, googleRoutesForAllModes: true, refreshMinutes: 60 });
  const server = await startServer({ trustLocal: false });
  t.after(() => server.close());
  fs.mkdirSync(path.dirname(server.dataFile('household.json')), { recursive: true });
  for (const [file, content] of [[path.join(server.dir, 'config.json'), config], [server.dataFile('household.json'), household], [server.dataFile('secrets.json'), secrets]]) fs.writeFileSync(file, JSON.stringify(content));

  const asked = [];
  server.network.answer = (url, params, body) => {
    if (!url.startsWith('https://routes.googleapis.com/')) return null;
    const { travelMode, departureTime } = JSON.parse(body);
    asked.push(travelMode);
    return travelMode !== 'TRANSIT' && Date.parse(departureTime) <= Date.now() ? refusal(400) : { routes: [ROUTE] };
  };
  const items = ['car', 'public_transport', 'bike'].map((mode) => ({ id: mode, label: mode, enabled: true, originType: 'home', destinationType: 'custom', destinationAddress: 'Marktplatz 1, Bremen', mode }));
  const see = async () => (await server.request('POST', '/api/display/travel-time', { token: server.token, body: { items } })).json.items.map(({ mode, status, service, durationMinutes }) => [mode, status, service, durationMinutes]);
  assert.deepEqual(await see(), items.map(({ mode }) => [mode, 'live', 'google_routes', 24]));
  await see();
  assert.deepEqual(asked.sort(), ['BICYCLE', 'DRIVE', 'TRANSIT']);
  assert.equal((await server.request('GET', '/api/settings', { token: server.token })).json.sections.connections.value.services.travel.refreshMinutes, 60);
});
