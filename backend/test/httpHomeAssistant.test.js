const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { startServer } = require('./helpers/server');

// The list of things from Home Assistant, asked of a fake one on this machine.

let server;
let home;
let answer;
const urlOf = ({ port }) => `http://127.0.0.1:${port}`;

test.before(async () => {
  server = await startServer();
  home = http.createServer((req, res) => {
    const { status = 200, body } = req.headers.authorization === 'Bearer good-token' ? answer : { status: 401, body: {} };
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => { home.listen(0, '127.0.0.1', resolve); });
});
test.after(async () => {
  await server.close();
  await new Promise((resolve) => { home.close(resolve); });
});
test.beforeEach(() => { answer = { body: [] }; });

const discover = (body) => server.request('POST', '/api/ha/entities/discover', { body: { url: urlOf(home.address()), token: 'good-token', ...body } });

test('the things come with the name, the value and the kind that a tile needs, in the order of their names', async () => {
  answer = {
    body: [
      { entity_id: 'sensor.bedroom', state: '20.5', attributes: { friendly_name: 'Climate Bedroom Temperature', unit_of_measurement: '°C', device_class: 'temperature' } },
      { entity_id: 'light.attic', state: 'on', attributes: {} },
      { state: 'no id' },
    ],
  };
  const { status, json } = await discover();
  assert.equal(status, 200);
  assert.deepEqual(json.entities, [
    { id: 'sensor.bedroom', name: 'Climate Bedroom Temperature', state: '20.5', domain: 'sensor', unit: '°C', deviceClass: 'temperature', icon: null },
    { id: 'light.attic', name: 'light.attic', state: 'on', domain: 'light', unit: null, deviceClass: null, icon: null },
  ]);
});

test('without an answer the page learns why, and is never logged out', async () => {
  const refused = await discover({ token: 'old-token' });
  assert.equal(refused.status, 503, 'a 401 would mean that the page itself has to log in');
  assert.match(refused.json.details, /refuses the token/);

  answer = { status: 404, body: { message: 'Not here' } };
  assert.match((await discover()).json.details, /Something else than Home Assistant/);
  answer = { status: 502, body: {} };
  assert.match((await discover()).json.details, /may be starting/);
  answer = { body: { message: 'a page of something else' } };
  assert.match((await discover()).json.details, /Something else than Home Assistant/);

  const closed = http.createServer();
  await new Promise((resolve) => { closed.listen(0, '127.0.0.1', resolve); });
  const url = urlOf(closed.address());
  await new Promise((resolve) => { closed.close(resolve); });
  assert.match((await discover({ url })).json.details, /does not answer/);
});
