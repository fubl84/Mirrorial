const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const { startServer } = require('./helpers/server');

// What the Flutter display reads besides the brief, through the real routes. The calendar cache is written the way the
// sync writes it.

let server;
test.before(async () => { server = await startServer({ trustLocal: true }); });
test.after(async () => { await server.close(); });

const writeCache = (name, payload) => {
  const file = server.dataFile(`cache/${name}`);
  fs.mkdirSync(require('path').dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(payload));
};

test('display calendar events: declined events are left out and calendar colours are applied', async () => {
  writeCache('calendar-events.json', {
    syncedAt: '2026-04-10T06:00:00Z',
    events: [
      { id: 'a', title: 'Zahnarzt', start: '2026-04-10T09:00:00Z', end: '2026-04-10T10:00:00Z', calendarId: 'cal1', calendarColor: '#111111' },
      { id: 'b', title: 'Abgesagt', start: '2026-04-10T11:00:00Z', end: '2026-04-10T12:00:00Z', calendarId: 'cal1', declined: true },
    ],
    calendars: [],
    sources: [],
  });
  const res = await server.request('GET', '/api/display/calendar/events');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.events.map((event) => event.id), ['a']);
  assert.equal(res.json.events[0].calendarColor, '#111111');
});

test('display travel-time: bad input is answered, not crashed on', async () => {
  const none = await server.request('POST', '/api/display/travel-time', { body: {} });
  assert.equal(none.status, 200);
  assert.deepEqual(none.json.items, []);
  const notAList = await server.request('POST', '/api/display/travel-time', { body: { items: 'nope' } });
  assert.equal(notAList.status, 200);
});

test('an address that does not exist answers 404 as JSON, also for an old page', async () => {
  const { request, status, answer } = require('./fixtures/contract/answers.json').find(({ name }) => name === 'an address that does not exist');
  const res = await server.request(request.method, request.path, { token: server.token });
  assert.deepEqual([res.status, res.json], [status, answer]);
});

test('malformed JSON in a request body is a client error and does not leak a stack trace', async () => {
  const res = await server.request('POST', '/api/display/travel-time', { body: '{"items": [' });
  assert.equal(res.status, 400);
  assert.deepEqual(res.json, { error: 'The request could not be read.', code: 'unreadable' });
  assert.doesNotMatch(res.text, /node_modules|SyntaxError|\.js:\d+/);
});

test('a body above the size limit is refused with a plain JSON message', async () => {
  const res = await server.request('POST', '/api/display/travel-time', { body: { items: [], pad: 'x'.repeat(3 * 1024 * 1024) } });
  assert.equal(res.status, 413);
  assert.deepEqual(res.json, { error: 'The request is too large.', code: 'too_large' });
});
