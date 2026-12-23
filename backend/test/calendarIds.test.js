// A calendar link is a password: whoever has it reads the calendar. So it may not stand in what the calendars deliver, because all of
// that reaches the browser and the display.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { fetchCalendarSourceBundle } = require('../src/calendar/fetchers');

const SECRET = 'geheim-7f3a';
const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10).replaceAll('-', '');
// The first entry has no UID, as in the feeds of many cities, and the second has a page of its own.
const FEED = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${day(1)}`, `DTEND;VALUE=DATE:${day(2)}`, 'SUMMARY:Papiertonne', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:fest@example.org', `DTSTART;VALUE=DATE:${day(3)}`, `DTEND;VALUE=DATE:${day(4)}`, 'SUMMARY:Sommerfest', 'URL:https://fest.example.org/', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
const answers = {
  GET: FEED,
  PROPFIND: `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/${SECRET}/verein/</d:href><d:resourcetype><c:calendar/></d:resourcetype></d:response></d:multistatus>`,
  REPORT: `<d:multistatus xmlns:d="DAV:"><d:response><c:calendar-data>${FEED}</c:calendar-data></d:response></d:multistatus>`,
};

let host;
let server;
let isDown = false;
test.before(async () => {
  server = http.createServer((req, res) => {
    res.statusCode = isDown ? 404 : 200;
    res.end(answers[req.method]);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  host = `127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const read = (source) => fetchCalendarSourceBundle({
  source: { id: 'muell', name: '', enabled: true, color: '', username: '', ownerEmails: [], url: `http://${host}/${SECRET}/`, ...source },
  secrets: {},
  timeMin: new Date(Date.now() - 86400000).toISOString(),
  timeMax: new Date(Date.now() + 14 * 86400000).toISOString(),
});

test('the link of a calendar stands in no number, name, entry or address that it delivers', async () => {
  for (const type of ['ics', 'caldav']) {
    const bundle = await read({ type });
    assert.equal(bundle.source.status, 'ready', type);
    assert.deepEqual(bundle.events.map(({ title, htmlLink }) => [title, htmlLink]), [['Papiertonne', ''], ['Sommerfest', 'https://fest.example.org/']], type);
    assert.ok(!JSON.stringify(bundle).includes(SECRET), type);
    // Without a name of its own it is called like its host.
    assert.deepEqual([bundle.source.name, ...bundle.calendars.map(({ summary }) => summary)], [host, host], type);
    bundle.events.forEach(({ calendarId }) => assert.equal(calendarId, bundle.calendars[0].id, type));
  }
});

test('a calendar by link keeps its number when the link changes', async () => {
  const before = await read({ type: 'ics' });
  const after = await read({ type: 'ics', url: `http://${host}/another/` });
  assert.deepEqual(before.calendars.map(({ id }) => id), ['muell']);
  assert.deepEqual(after.events.map(({ id }) => id), before.events.map(({ id }) => id));
});

test('a calendar that cannot be read says why, also as a code, and does not name its link', async () => {
  isDown = true;
  const [gone, wrong] = [await read({ type: 'ics' }), await read({ type: 'ics', url: `kein-link-${SECRET}` })];
  isDown = false;
  assert.deepEqual([gone.source.code, gone.source.name], ['not_found', host]);
  assert.deepEqual([wrong.source.code, wrong.source.name], ['address', '']);
  const blocked = await read({ type: 'caldav', url: 'http://169.254.169.254/dav/' });
  assert.deepEqual([blocked.source.code, blocked.source.error], ['address', 'Calendar URL points to a blocked address.']);
  assert.ok(!JSON.stringify([gone, wrong]).includes(SECRET));
});
