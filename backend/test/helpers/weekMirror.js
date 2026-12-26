const assert = require('node:assert/strict');
const { mock } = require('node:test');
const { at, textOf } = require('../briefCorpus/helper');
const { households } = require('../briefCorpus/scenarios');
const week = require('../briefCorpus/week');
const { normalizeHousehold } = require('../../src/config/household');
const { startCalendarServer } = require('./calendarServer');
const { sample } = require('./live');
const { startServer } = require('./server');

// The mirror of the invented family in the week of briefCorpus/week.js, over HTTP. The calendars come from the fake
// calendar server and everything else from a fake network. Its clock stands still until goTo() moves it.

process.env.TZ = 'Europe/Berlin'; // the family lives there, whatever the zone of this computer is

const HOME_ADDRESS = 'Lindenallee 7, 20259 Hamburg';
const MIN = 60000;

const [rathausmarkt] = sample('geocoderAddress');
const addressHit = (street, houseNumber, lat, lon) => ({ ...rathausmarkt, name: `${street} ${houseNumber}`, street, houseNumber, zip: '20259', lat, lon });
const HOME = addressHit('Lindenallee', '7', 53.571, 9.951);
const PRACTICE = addressHit('Osterstraße', '20', 53.576, 9.948);
const STATIONS = sample('geocoderStation');

const minutesTo = {
  [`${PRACTICE.lat},${PRACTICE.lon}`]: week.routes['Kinderarztpraxis Dr. Sommer, Osterstraße 20, Hamburg'].minutes,
  [`${STATIONS[0].lat},${STATIONS[0].lon}`]: week.routes['Hamburg Hbf'].minutes,
};

const rideTo = ({ toPlace, time }) => {
  const startTime = new Date(Date.parse(time) - minutesTo[toPlace] * MIN).toISOString();
  return { direct: [], itineraries: [{ startTime, endTime: time, legs: [{ mode: 'BUS', displayName: '4', realTime: false, from: { departure: startTime } }] }] };
};

const DRY = { time: [], precipitation: [], precipitation_probability: [], snowfall: [], temperature_2m: [] };

const ANSWERS = {
  'https://api.transitous.org/api/v1/geocode': ({ type }) => (type === 'STOP' ? STATIONS : [HOME, PRACTICE]),
  'https://api.transitous.org/api/v5/plan': rideTo,
  'https://api.transitous.org/api/v5/stoptimes': () => ({ stopTimes: [] }),
  'https://api.open-meteo.com/v1/forecast': () => ({ hourly: DRY }),
  'https://api.brightsky.dev/alerts': () => ({ alerts: [] }),
  'https://openholidaysapi.org/PublicHolidays': () => [],
  'https://openholidaysapi.org/SchoolHolidays': () => [],
  // The settings page only finds towns.
  'https://geocoding-api.open-meteo.com/v1/search': () => ({ results: [] }),
};
const answerAsPlanned = (url, params) => ANSWERS[url]?.(params);

// Tries again until it holds: places and ways arrive behind the back of the server.
const eventually = async (check) => {
  const giveUpAt = performance.now() + 3000;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (performance.now() > giveUpAt) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 10); });
    }
  }
};

const startWeekMirror = async () => {
  mock.timers.enable({ apis: ['Date'], now: at(week.day(0), '06:00') });
  const calendars = await startCalendarServer();
  const names = [...new Set(week.events.map(({ calendarId }) => calendarId))];
  calendars.set({
    feeds: Object.fromEntries(names.map((name) => {
      const events = week.events.filter(({ calendarId }) => calendarId === name);
      return [name, { name: events[0].calendarSummary, events }];
    })),
  });
  const server = await startServer({ trustLocal: false });
  server.network.answer = answerAsPlanned;

  const request = async (method, path, body) => {
    const answer = await server.request(method, path, { token: server.token, body });
    assert.equal(answer.status, 200, `${method} ${path}: ${answer.text}`);
    return answer.json;
  };
  const post = (path, body) => request('POST', path, body);

  const save = async (section, edit) => {
    const answer = await server.save(section, edit);
    assert.equal(answer.status, 200, `${section}: ${answer.text}`);
    return answer.json;
  };

  const { members, calendarRoles, travelMode } = households.assigned;
  await save('people', (people) => ({
    ...people,
    household: normalizeHousehold({
      home: { label: 'Zuhause', address: HOME_ADDRESS },
      members,
      calendarRoles: Object.fromEntries(Object.entries(calendarRoles).map(([id, role]) => [id, { mayLeave: false, ...role }])),
      travelMode,
    }),
  }));
  await save('system', ({ system }) => { system.displayLocale = 'de'; });
  await save('brief', ({ services }) => { services.llm.privacyMode = 'full'; });
  await server.setCalendars(names.map((id) => ({ id, url: calendars.urlOf(id) })));

  const sync = () => request('POST', '/api/calendars/read');
  const context = (query = '') => request('GET', `/api/display/context${query}`);
  const cardText = async (query) => textOf((await context(query)).card);
  return {
    ...server,
    calendars,
    get: (path) => request('GET', path),
    post,
    save,
    remove: (path) => request('DELETE', path),
    sync,
    context,
    cardText,
    shows: (expected, message) => eventually(async () => assert.deepEqual(await cardText(), expected, message)),
    answerAsPlanned,
    goTo: (day, time) => mock.timers.setTime(at(day, time)),
    close: async () => {
      await server.close();
      await calendars.close();
      mock.timers.reset();
    },
  };
};

module.exports = { eventually, startWeekMirror };
