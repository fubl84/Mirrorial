const http = require('http');

// A fake calendar server on a random local port. Speaks a plain ICS feed (/feed.ics) and a minimal CalDAV
// (/dav/ PROPFIND, /dav/cal/ REPORT). Its behaviour is switched while a test runs:
//   server.set({ mode: 'fail' })      -> every calendar request answers 500
//   server.set({ cut: 'REPORT' })     -> the answers to this method end in the middle, with status 200 and a length that fits
//   server.set({ events: [...] })     -> what the feed contains: [{ uid, title, startHours, endHours, location, rrule }]
//   server.set({ feeds: { mia: { name, events } } })
//                                     -> more feeds, at server.urlOf('mia'). Their events are written as the sync
//                                        delivers them, with fixed times
//   server.stats.feed / .propfind / .report count the requests that arrived
// The events of /feed.ics are placed relative to "the start of this hour", so they do not move while a test runs.

const pad = (value) => String(value).padStart(2, '0');
const stamp = (ms) => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}00Z`;
};

const HOUR = 3600000;
const lineOf = (name, value) => (value.length === 10
  ? `${name};VALUE=DATE:${value.replaceAll('-', '')}`
  : `${name}:${stamp(Date.parse(value))}`);
const escaped = (text) => text.replace(/[\\,;]/g, '\\$&').replaceAll('\n', '\\n');

const vevent = ({ uid, title, start, end, location, description, rrule }) => [
  'BEGIN:VEVENT',
  `UID:${uid}`,
  'DTSTAMP:20260101T000000Z',
  lineOf('DTSTART', start),
  lineOf('DTEND', end),
  `SUMMARY:${escaped(title)}`,
  ...(location ? [`LOCATION:${escaped(location)}`] : []),
  ...(description ? [`DESCRIPTION:${escaped(description)}`] : []),
  ...(rrule ? [`RRULE:${rrule}`] : []),
  'END:VEVENT',
];
const calendarText = ({ name, events }) => (
  ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, ...events.flatMap(vevent), 'END:VCALENDAR'].join('\r\n'));

// An event of a list in the form of the sync. A series is given with this one date only.
const fromSync = ({ id, isRecurring, everyDays, ...event }) => ({
  ...event, uid: id, rrule: isRecurring ? `FREQ=${everyDays === 365 ? 'YEARLY' : 'WEEKLY'};COUNT=1` : '',
});

const startCalendarServer = async () => {
  const base = Math.floor(Date.now() / HOUR) * HOUR;
  const state = {
    mode: 'ok',
    cut: '',
    name: 'Fake Family',
    feeds: {},
    events: [
      { uid: 'a', title: 'Zahnarzt Dr. Weber', startHours: 3, endHours: 4, location: 'Praxis Weber' },
      { uid: 'b', title: 'Elternabend', startHours: 3.5, endHours: 5, location: 'Grundschule' },
    ],
  };
  const stats = { feed: 0, propfind: 0, report: 0 };

  const inHours = (hours) => new Date(base + hours * HOUR).toISOString();
  const ownFeed = () => calendarText({
    name: state.name,
    events: state.events.map(({ startHours, endHours, ...event }) => ({ ...event, start: inHours(startHours), end: inHours(endHours) })),
  });

  const server = http.createServer((req, res) => {
    const send = (text) => res.end(state.cut === req.method ? text.slice(0, text.length / 2) : text);
    req.resume();
    req.on('end', () => {
      if (state.mode === 'fail') {
        res.writeHead(500);
        return res.end('calendar server down');
      }
      if (req.method === 'GET' && req.url === '/feed.ics') {
        stats.feed += 1;
        res.writeHead(200, { 'content-type': 'text/calendar' });
        return send(ownFeed());
      }
      const feed = req.method === 'GET' && state.feeds[req.url.slice(1, -'.ics'.length)];
      if (feed) {
        res.writeHead(200, { 'content-type': 'text/calendar' });
        return send(calendarText({ name: feed.name, events: feed.events.map(fromSync) }));
      }
      if (req.method === 'PROPFIND' && req.url.startsWith('/dav/')) {
        stats.propfind += 1;
        res.writeHead(207, { 'content-type': 'application/xml' });
        return send('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
          + '<d:response><d:href>/dav/cal/</d:href><d:propstat><d:prop>'
          + `<d:displayname>${state.name}</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype>`
          + '</d:prop></d:propstat></d:response></d:multistatus>');
      }
      if (req.method === 'REPORT' && req.url.startsWith('/dav/cal/')) {
        stats.report += 1;
        res.writeHead(207, { 'content-type': 'application/xml' });
        return send('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
          + '<d:response><d:href>/dav/cal/all.ics</d:href><d:propstat><d:prop>'
          + `<c:calendar-data>${ownFeed()}</c:calendar-data>`
          + '</d:prop></d:propstat></d:response></d:multistatus>');
      }
      res.writeHead(404);
      return res.end('not found');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    port,
    feedUrl: `http://127.0.0.1:${port}/feed.ics`,
    urlOf: (feed) => `http://127.0.0.1:${port}/${feed}.ics`,
    davUrl: `http://127.0.0.1:${port}/dav/`,
    stats,
    feeds: () => state.feeds,
    set: (changes) => Object.assign(state, changes),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

module.exports = { startCalendarServer };
