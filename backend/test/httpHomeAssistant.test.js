const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { startFamilyMirror } = require('./helpers/familyMirror');

// The list of things from Home Assistant, asked of a fake one on this machine.

let home;
let answer;
let asked;
let answerToPath;
const urlOf = ({ port }) => `http://127.0.0.1:${port}`;

test.before(async () => {
  home = http.createServer((req, res) => {
    asked.push(req.url);
    const { status = 200, body } = req.headers.authorization === 'Bearer good-token' ? answerToPath?.(req.url) ?? answer : { status: 401, body: {} };
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => { home.listen(0, '127.0.0.1', resolve); });
});
test.after(() => new Promise((resolve) => { home.close(resolve); }));
test.beforeEach(() => {
  answer = { body: [] };
  asked = [];
  answerToPath = null;
});

const HOUSE = {
  'sensor.bath': { entity_id: 'sensor.bath', state: '21.4', attributes: { friendly_name: 'Climate Bath' } },
  'light.hall': { entity_id: 'light.hall', state: 'on', attributes: { friendly_name: 'Hall' } },
  'light.attic': { entity_id: 'light.attic', state: 'off', attributes: {} },
};
const ofHouse = (url) => {
  const [, , , id] = url.split('/');
  if (!id) return { body: Object.values(HOUSE) };
  return HOUSE[id] ? { body: HOUSE[id] } : { status: 404, body: { message: 'Entity not found.' } };
};
const startFamily = (secret) => startFamilyMirror((files) => {
  if (secret) Object.assign(files.secrets.secrets.homeAssistant, secret);
  else delete files.secrets.secrets.homeAssistant;
  return files;
});

// A mirror with this login for as long as the test runs.
const startIn = async (t, secret) => {
  const family = await startFamily(secret);
  t.after(() => family.close());
  return family;
};

test('the things come with the name, the value and the kind that a tile needs, in the order of their names', async (t) => {
  answer = {
    body: [
      { entity_id: 'sensor.bedroom', state: '20.5', attributes: { friendly_name: 'Climate Bedroom Temperature', unit_of_measurement: '°C', device_class: 'temperature' } },
      { entity_id: 'light.attic', state: 'on', attributes: {} },
      { state: 'no id' },
    ],
  };
  const family = await startIn(t, { address: urlOf(home.address()), value: 'good-token' });
  const { status, json } = await family.ask('GET', '/api/ha/entities');
  assert.equal(status, 200);
  assert.deepEqual(json.entities, [
    { id: 'sensor.bedroom', name: 'Climate Bedroom Temperature', state: '20.5', domain: 'sensor', unit: '°C', deviceClass: 'temperature', icon: null, temperature: null },
    { id: 'light.attic', name: 'light.attic', state: 'on', domain: 'light', unit: null, deviceClass: null, icon: null, temperature: null },
  ]);
});

test('without an answer the page learns why, and is never logged out', async (t) => {
  const refused = await startIn(t, { address: urlOf(home.address()), value: 'old-token' });
  const { status, json } = await refused.ask('GET', '/api/ha/entities');
  assert.equal(status, 503, 'a 401 would mean that the page itself has to log in');
  assert.match(json.details, /refuses the token/);

  const closed = http.createServer();
  await new Promise((resolve) => { closed.listen(0, '127.0.0.1', resolve); });
  const address = urlOf(closed.address());
  await new Promise((resolve) => { closed.close(resolve); });
  const nobody = await startIn(t, { address, value: 'good-token' });
  assert.match((await nobody.ask('GET', '/api/ha/entities')).json.details, /does not answer/);
});

test('the tiles of a page ask only for themselves, and the search asks for the whole house', async () => {
  answerToPath = ofHouse;
  const family = await startFamily({ address: urlOf(home.address()), value: 'good-token' });
  try {
    const tiles = await family.ask('GET', '/api/ha/entities?ids=sensor.bath%2Clight.hall%2Clight.hall%2Csensor.gone');
    assert.equal(tiles.status, 200);
    assert.deepEqual(tiles.json.entities.map(({ id, state }) => [id, state]), [['sensor.bath', '21.4'], ['light.hall', 'on']], 'one that is gone is left out');
    assert.deepEqual(asked.sort(), ['/api/states/light.hall', '/api/states/sensor.bath', '/api/states/sensor.gone']);

    asked = [];
    const odd = await family.ask('GET', '/api/ha/entities?ids=..%2F..%2Fconfig%2C');
    assert.deepEqual([odd.status, odd.json, asked], [200, { entities: [] }, []], 'only a name of a thing gets into the address');

    const all = await family.ask('GET', '/api/ha/entities');
    assert.equal(all.json.entities.length, 3);
    assert.deepEqual(asked, ['/api/states']);
  } finally {
    await family.close();
  }
});

test('a house check with many things asks once, and gets only its own', async (t) => {
  const windows = Array.from({ length: 30 }, (_, at) => ({ entity_id: `binary_sensor.window_${at}`, state: 'off', attributes: { device_class: 'window' } }));
  answer = { body: [...windows, ...Object.values(HOUSE)] };
  const family = await startIn(t, { address: urlOf(home.address()), value: 'good-token' });
  const ids = [...windows.slice(0, 25).map(({ entity_id: id }) => id), 'lock.gone'];
  const { status, json } = await family.ask('GET', `/api/ha/entities?ids=${ids.join(',')}`);
  assert.deepEqual([status, asked], [200, ['/api/states']]);
  assert.deepEqual(json.entities.map(({ id }) => id).sort(), ids.slice(0, 25).sort());
});

test('tiles without an answer say why with a code, and a refused token is tried once', async () => {
  const family = await startFamily({ address: urlOf(home.address()), value: 'old-token' });
  const why = async () => {
    const { status, json } = await family.ask('GET', '/api/ha/entities?ids=sensor.bath,light.hall,light.attic');
    return [status, json.code];
  };
  try {
    assert.deepEqual(await why(), [503, 'auth']);
    assert.equal(asked.length, 1, 'Home Assistant counts each one as an attempt to break in');
  } finally {
    await family.close();
  }

  const other = await startFamily({ address: urlOf(home.address()), value: 'good-token' });
  try {
    const codeOf = async () => (await other.ask('GET', '/api/ha/entities?ids=sensor.bath')).json.code;
    answer = { status: 404, body: { message: 'Not here' } };
    assert.equal(await codeOf(), 'format', 'something else than Home Assistant');
    answer = { body: { message: 'a page of something else' } };
    assert.equal(await codeOf(), 'format');
    answer = { status: 502, body: {} };
    assert.equal(await codeOf(), 'network');
  } finally {
    await other.close();
  }
});

test('without Home Assistant the page learns that it is not connected', async () => {
  const family = await startFamily(null);
  try {
    const { status, json } = await family.ask('GET', '/api/ha/entities?ids=light.hall');
    assert.deepEqual([status, json.code], [400, 'not_connected']);
  } finally {
    await family.close();
  }
});
