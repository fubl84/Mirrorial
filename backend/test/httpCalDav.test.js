const test = require('node:test');
const assert = require('node:assert/strict');

const { startServer } = require('./helpers/server');
const { startCalendarServer } = require('./helpers/calendarServer');

let app;
let calendar;
test.before(async () => {
  calendar = await startCalendarServer();
  app = await startServer({ trustLocal: false });
});
test.after(async () => {
  await app.close();
  await calendar.close();
});

const auth = () => ({ token: app.token });

test('a CalDAV account is discovered (PROPFIND), queried (REPORT) and its events parsed', async () => {
  const res = await app.setCalendars([{ id: 'dav', type: 'caldav', url: calendar.davUrl, user: 'anna', password: 'PW-DAV-SECRET-1' }]);
  assert.equal(res.status, 200);
  const source = res.json.sources.find((entry) => entry.id === 'dav');
  assert.deepEqual([source.status, source.eventCount], ['ready', 2]);
  assert.ok(calendar.stats.propfind > 0 && calendar.stats.report > 0);
  for (const { text } of [res, await app.ask('GET', '/api/settings')]) assert.doesNotMatch(text, /PW-DAV-SECRET-1/, 'the password never comes back');

  const events = (await app.request('GET', '/api/display/calendar/events', auth())).json.events;
  assert.deepEqual(events.map((event) => event.title).sort(), ['Elternabend', 'Zahnarzt Dr. Weber']);
  assert.equal(events[0].calendarSummary, 'Fake Family');
});

test('a CalDAV answer that is cut short is a failed read', async () => {
  for (const cut of ['PROPFIND', 'REPORT']) {
    calendar.set({ cut });
    const source = (await app.request('POST', '/api/calendars/read', auth())).json.sources.find((entry) => entry.id === 'dav');
    assert.equal(source.status, 'error', cut);
    assert.match(source.error, /incomplete/, cut);
    assert.equal((await app.request('GET', '/api/display/calendar/events', auth())).json.events.length, 2, cut);
  }
  calendar.set({ cut: '' });
});

test('a CalDAV server that answers with an error is reported, not crashed on', async () => {
  calendar.set({ mode: 'fail' });
  const res = await app.request('POST', '/api/calendars/read', auth());
  const source = res.json.sources.find((entry) => entry.id === 'dav');
  assert.equal(source.status, 'error');
  assert.equal(source.stale, true, 'the events of the last good sync are kept');
});

test('a cloud-metadata address is refused, with a code for the page, and nothing is stored', async () => {
  const before = app.readFile('data/secrets.json');
  for (const body of [{ type: 'caldav' }, { type: 'ics' }, {}, { untested: true }]) {
    const { status, json } = await app.ask('POST', '/api/calendars', { address: 'http://169.254.169.254/dav/', ...body });
    assert.deepEqual([status, json.code], [422, 'address'], JSON.stringify(body));
    assert.match(json.details, /blocked address/i);
  }
  assert.equal((await app.ask('PUT', '/api/secrets/calendar.dav', { address: 'http://169.254.169.254/dav/', value: '' })).json.code, 'address');
  assert.equal(app.readFile('data/secrets.json'), before);
  assert.deepEqual((await app.readSettings()).sections.calendars.value.sources.map(({ id }) => id), ['dav']);
});
