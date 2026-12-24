const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const { startServer } = require('./helpers/server');
const { startCalendarServer } = require('./helpers/calendarServer');

// The calendar fetchers and the sync runner, end to end: real app, real HTTP to a fake calendar server.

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

const readCalendars = () => app.ask('POST', '/api/calendars/read');
const displayEvents = async () => (await app.ask('GET', '/api/display/calendar/events')).json.events;
const sourceIn = ({ json }, id = 'fam') => json.sources.find((source) => source.id === id);

test('an ICS subscription is fetched, parsed and served to the display', async () => {
  const res = await app.setCalendars([{ id: 'fam', url: calendar.feedUrl }]);
  assert.equal(res.status, 200);
  const { status, eventCount } = sourceIn(res);
  assert.deepEqual([status, eventCount], ['ready', 2]);
  assert.equal(res.json.calendars[0].summary, 'Fake Family', 'the feed name is used when no name was entered');

  const events = await displayEvents();
  assert.deepEqual(events.map((event) => event.title).sort(), ['Elternabend', 'Zahnarzt Dr. Weber']);
  const dentist = events.find((event) => event.title === 'Zahnarzt Dr. Weber');
  assert.equal(dentist.location, 'Praxis Weber');
  assert.match(dentist.start, /Z$/, 'UTC feed times stay absolute instants');
  assert.equal(dentist.calendarSummary, 'Fake Family');
});

test('syncs never overlap: ten simultaneous requests fetch the feed at most twice', async () => {
  const before = calendar.stats.feed;
  const responses = await Promise.all(Array.from({ length: 10 }, () => readCalendars()));
  assert.equal(responses.every((res) => res.status === 200), true);
  assert.ok(calendar.stats.feed - before <= 2, `fetched ${calendar.stats.feed - before} times`);
});

test('a feed that goes down keeps its events for the display and says so; the error is shown', async () => {
  calendar.set({ mode: 'fail' });
  const res = await readCalendars();
  const source = sourceIn(res);
  assert.equal(source.status, 'error');
  assert.equal(source.stale, true);
  assert.ok(source.lastSuccessAt);
  assert.match(source.error, /error|server/i);
  assert.doesNotMatch(source.error, /calendar server down/, 'the raw body of the failing server is not passed on');
  assert.equal((await displayEvents()).length, 2, 'the events from the last good sync are still served');
});

test('when the feed is back the stale mark goes away and new events arrive', async () => {
  calendar.set({
    mode: 'ok',
    events: [{ uid: 'c', title: 'Neuer Termin', startHours: 6, endHours: 7, location: '' }],
  });
  const res = await readCalendars();
  const source = sourceIn(res);
  assert.equal(source.status, 'ready');
  assert.equal(source.stale, false);
  assert.deepEqual((await displayEvents()).map((event) => event.title), ['Neuer Termin']);
});

test('a feed that arrives cut short is a failed read: no event is lost, and the reason is shown', async () => {
  calendar.set({
    cut: 'GET',
    events: [
      { uid: 'c', title: 'Neuer Termin', startHours: 7, endHours: 8 },
      { uid: 'd', title: 'Noch ein Termin', startHours: 9, endHours: 10 },
    ],
  });
  const source = sourceIn(await readCalendars());
  assert.equal(source.status, 'error');
  assert.equal(source.stale, true);
  assert.match(source.error, /incomplete/);
  assert.deepEqual((await displayEvents()).map((event) => event.title), ['Neuer Termin'], 'what the last complete read said');

  calendar.set({ cut: '' });
  await readCalendars();
  assert.deepEqual((await displayEvents()).map((event) => event.title), ['Neuer Termin', 'Noch ein Termin']);
});

test('the display hears with its brief that there are other events, and of nothing when they are the same', async () => {
  const nameOf = async () => (await app.ask('GET', '/api/display/context')).json.events;
  const before = await nameOf();
  assert.match(before, /^[0-9a-f]{8}$/);
  await readCalendars();
  assert.equal(await nameOf(), before, 'the same events, read once more');
  await app.setCalendars([{ id: 'fam', url: calendar.feedUrl, enabled: false }]);
  assert.deepEqual(await displayEvents(), []);
  assert.notEqual(await nameOf(), before);
  await app.setCalendars([{ id: 'fam', url: calendar.feedUrl }]);
  assert.equal(await nameOf(), before);
});

test('a damaged calendar cache counts as an empty one, and the next sync repairs it', async () => {
  for (const damaged of [null, 7, [], { events: null, sources: null, calendars: null }, { events: [null], sources: [null], calendars: [null] }]) {
    fs.writeFileSync(app.dataFile('cache/calendar-events.json'), JSON.stringify(damaged));
    assert.deepEqual(await displayEvents(), [], JSON.stringify(damaged));
    assert.equal((await app.ask('GET', '/api/display/context')).status, 200, JSON.stringify(damaged));
    assert.equal((await readCalendars()).status, 200, JSON.stringify(damaged));
    assert.equal((await displayEvents()).length, 2, JSON.stringify(damaged));
  }
});

test('a source that never worked has no stale events to fall back to', async () => {
  const { status, stale } = sourceIn(await app.setCalendars([{ id: 'nope', url: `http://127.0.0.1:${calendar.port}/missing.ics` }]), 'nope');
  assert.deepEqual([status, stale], ['error', false]);
  assert.deepEqual(await displayEvents(), []);
});

test('a disabled source is not fetched', async () => {
  const before = calendar.stats.feed;
  assert.equal(sourceIn(await app.setCalendars([{ id: 'off', url: calendar.feedUrl, enabled: false }]), 'off').status, 'disabled');
  assert.equal(calendar.stats.feed, before);
});

test('removing a source removes its events', async () => {
  await app.setCalendars([{ id: 'fam', url: calendar.feedUrl }]);
  assert.ok((await displayEvents()).length > 0);
  await app.setCalendars([]);
  assert.deepEqual(await displayEvents(), []);
});

test('the display gets a weekly series that began years ago, with its rhythm', async () => {
  const sixYears = 6 * 52 * 7 * 24;
  calendar.set({
    events: [{ uid: 'w', title: 'Klavier Mia', startHours: 3 - sixYears, endHours: 4 - sixYears, rrule: 'FREQ=WEEKLY' }],
  });
  await app.setCalendars([{ id: 'fam', url: calendar.feedUrl }]);
  const events = await displayEvents();
  assert.deepEqual(events.map((event) => [event.title, event.everyDays]), [['Klavier Mia', 7], ['Klavier Mia', 7]]);
  assert.equal(Date.parse(events[1].start) - Date.parse(events[0].start), 7 * 86400000);
});
