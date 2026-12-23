const test = require('node:test');
const assert = require('node:assert/strict');

const { ProviderError } = require('../src/live/errors');
const { createProviders } = require('../src/live');
const { askSource, fakeHttp, sample } = require('./helpers/live');

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-23T07:00:00Z');
const HOME = { lat: 53.55432, lon: 9.95123 };
const WORK = { lat: 53.60001, lon: 10.02002 };

test('weather: rain stands at the hour in which it falls, the temperature at its own hour', async () => {
  const answer = sample('openMeteo');
  answer.hourly.precipitation[3] = 1.4;
  answer.hourly.precipitation_probability[3] = 80;
  const http = fakeHttp(answer);
  const { status, value: { hours } } = await askSource('openMeteo', { key: 'hours:home', kind: 'hours', eventAt: NOW, params: { from: HOME } }, { http });
  assert.equal(status, 'live');
  // The sample starts at 20:00 in Hamburg. What the source writes at 23:00 fell between 22:00 and 23:00.
  assert.deepEqual(hours[2], { t: Date.parse('2026-12-22T22:00:00+01:00'), mm: 1.4, prob: 80, snow: 0, temp: 3.9 });
  assert.equal(hours[3].mm, 0);
  assert.equal(hours.length, 9);
});

test('weather and warnings get the home only to two decimals', async () => {
  for (const [id, kind, name] of [['openMeteo', 'hours', 'openMeteo'], ['brightSky', 'alerts', 'brightSky']]) {
    const http = fakeHttp(sample(name));
    await askSource(id, { key: `${kind}:home`, kind, eventAt: NOW, params: { from: HOME } }, { http });
    assert.match(JSON.stringify(http.requests), /53\.55[^4]/);
    assert.doesNotMatch(JSON.stringify(http.requests), /53\.554|9\.951/);
  }
});

const warningsOf = async (answer, place = HOME) => {
  const http = fakeHttp(answer);
  return askSource('brightSky', { key: 'alerts:home', kind: 'alerts', eventAt: NOW, params: { from: place } }, { http });
};

test('warnings: code, severity and exact times', async () => {
  const { value } = await warningsOf(sample('brightSky'));
  assert.deepEqual(value.warnings[0], {
    code: 84, severity: 'minor', onset: Date.parse('2026-12-22T19:00:00Z'), expires: Date.parse('2026-12-23T09:00:00Z'),
  });
  assert.equal(value.warnings.length, 2);
});

test('warnings: a test, or one without an end, is left out', async () => {
  const answer = sample('brightSky');
  answer.alerts[0].status = 'test';
  answer.alerts[1].expires = null;
  assert.deepEqual((await warningsOf(answer)).value.warnings, []);
});

test('warnings: an all-clear is no warning', async () => {
  const answer = sample('brightSky');
  answer.alerts[0].response_type = 'allclear';
  assert.deepEqual((await warningsOf(answer)).value.warnings.map(({ code }) => code), [22]);
});

test('warnings exist for Germany only', async () => {
  const [brightSky] = createProviders({ http: fakeHttp({}), secrets: () => ({}), services: () => ({}) }).filter(({ id }) => id === 'brightSky');
  const covers = (lat, lon) => brightSky.covers({ kind: 'alerts', params: { from: { lat, lon } } });
  assert.equal(covers(53.55, 9.95), true);
  assert.equal(covers(48.2, 16.37), false, 'Vienna');
  await assert.rejects(warningsOf(new ProviderError('format', 'HTTP 404', { status: 404 }), { lat: 50.08, lon: 14.43 }), { kind: 'not_found' }, 'Prague lies in the box');
});

const holidaysOf = async (publicDays, schoolDays, region = 'DE-HH') => {
  const http = fakeHttp((url) => (url.endsWith('PublicHolidays') ? publicDays : schoolDays));
  const { value } = await askSource('openHolidays', { key: 'holidays:home', kind: 'holidays', eventAt: NOW, params: { region } }, { http, now: NOW });
  return { holidays: value.holidays, requests: http.requests };
};

test('holidays: public and school, with the name people in the country use', async () => {
  const { holidays, requests } = await holidaysOf(sample('openHolidaysPublic'), sample('openHolidaysSchool'));
  assert.deepEqual(holidays[0], { name: '1. Weihnachtsfeiertag', from: '2026-12-25', to: '2026-12-25', school: false });
  assert.deepEqual(holidays[3], { name: 'Weihnachtsferien', from: '2026-12-21', to: '2027-01-01', school: true });
  assert.deepEqual(requests[0].params, { countryIsoCode: 'DE', subdivisionCode: 'DE-HH', validFrom: '2026-12-22', validTo: '2027-01-06' });
});

test('holidays: a day that is free only in another region is left out', async () => {
  const [day] = sample('openHolidaysPublic');
  const elsewhere = { ...day, nationwide: false, subdivisions: [{ code: 'DE-BY', shortName: 'BY' }] };
  assert.deepEqual((await holidaysOf([elsewhere], [])).holidays, []);
});

test('holidays: a time that only some schools or islands have is left out', async () => {
  const [day] = sample('openHolidaysSchool');
  const islands = { ...day, tags: ['Exception'], comment: [{ language: 'DE', text: 'Inseln Sylt, Föhr, Amrum, Helgoland und die Halligen' }] };
  const vocational = { ...day, groups: [{ code: 'DE-MV-BBS', shortName: 'MV-BBS' }] };
  const general = { ...day, groups: [{ code: 'DE-MV-ABS', shortName: 'MV-ABS' }] };
  assert.deepEqual((await holidaysOf([], [islands, vocational])).holidays, []);
  assert.equal((await holidaysOf([], [general])).holidays.length, 1);
});

// ---- Sources that need a key. Nobody recorded these answers: the shapes come from the documentation. ----

const FLIGHT_SERVICES = { transport: { enabled: true, provider: 'aviationstack' } };
const FLIGHT_SECRETS = { transport: { apiKey: 'flight-key' } };
const DEPARTURE = Date.parse('2026-12-23T10:55:00+01:00');
const flightRow = (departure = {}, rest = {}) => ({
  flight_status: 'scheduled',
  departure: { timezone: 'Europe/Berlin', scheduled: '2026-12-23T10:55:00+00:00', estimated: '2026-12-23T10:55:00+00:00', actual: null, delay: null, ...departure },
  arrival: { timezone: 'America/New_York', scheduled: '2026-12-23T13:40:00+00:00', estimated: null, actual: null, delay: null },
  flight: { iata: 'LH400' },
  ...rest,
});
const askFlight = (rows, now = DEPARTURE - HOUR) => {
  const http = fakeHttp({ data: rows });
  const lookup = { key: 'flight:LH 400', kind: 'flight', eventAt: DEPARTURE, params: { number: 'LH 400' } };
  return { http, answer: askSource('aviationStack', lookup, { http, now, secrets: FLIGHT_SECRETS, services: FLIGHT_SERVICES }) };
};

test('flight: the timetable alone is never "on time"', async () => {
  assert.deepEqual(await askFlight([flightRow()]).answer, { status: 'scheduled', value: {} });
});

test('flight: a delay, a new estimate and a real departure are live', async () => {
  const live = async (departure) => {
    const { status, value } = await askFlight([flightRow(departure)]).answer;
    return [status, value.delayMinutes];
  };
  assert.deepEqual(await live({ delay: 25 }), ['live', 25]);
  assert.deepEqual(await live({ estimated: '2026-12-23T11:15:00+00:00' }), ['live', 20]);
  assert.deepEqual(await live({ delay: 25, actual: '2026-12-23T11:25:00+00:00' }), ['live', 30]);
  assert.deepEqual(await live({ delay: 0 }), ['live', 0]);
});

test('flight: a cancelled flight is cancelled', async () => {
  assert.deepEqual(await askFlight([flightRow({ delay: 10 }, { flight_status: 'cancelled' })]).answer, { status: 'live', value: { cancelled: true } });
});

test('flight: the delay on arrival is read separately', async () => {
  const row = flightRow({ delay: 25 });
  row.arrival.delay = 12;
  assert.deepEqual((await askFlight([row]).answer).value, { delayMinutes: 25, arriveDelayMinutes: 12 });
});

test('flight: the time counts as local or as UTC, but another day is another flight', async () => {
  assert.equal((await askFlight([flightRow({ scheduled: '2026-12-23T09:55:00+00:00', delay: 5 })]).answer).status, 'live', 'really UTC');
  const yesterday = flightRow({ scheduled: '2026-12-22T10:55:00+00:00', delay: 90 });
  assert.deepEqual(await askFlight([yesterday]).answer, { status: 'unknown', value: {} });
});

test('flight: a number nobody lists is given up only when the flight is close', async () => {
  await assert.rejects(askFlight([], DEPARTURE - (3 * HOUR)).answer, { kind: 'not_found' });
  assert.equal((await askFlight([], DEPARTURE - (30 * HOUR)).answer).status, 'unknown');
});

test('flight: only number and key are sent, no filter that needs a paid plan', async () => {
  const { http, answer } = askFlight([flightRow()]);
  await answer;
  assert.deepEqual(http.requests[0].params, { access_key: 'flight-key', flight_iata: 'LH400', limit: 10 });
});

const askWay = (id, answer, params, secrets, services, now = NOW) => {
  const http = fakeHttp(answer);
  const lookup = { key: 'route:x', kind: 'route', eventAt: NOW + (2 * HOUR), params: { from: HOME, to: WORK, arriveBy: NOW + (2 * HOUR), ...params } };
  return { http, answer: askSource(id, lookup, { http, now, secrets, services }) };
};
const google = (answer, params, now) => askWay('googleRoutes', answer, params, { routing: { googleRoutesApiKey: 'g-key' } }, { routing: { googleRoutesEnabled: true } }, now);

test('Google by car: the traffic of a drive that starts soon is live, of a later one it is a forecast', async () => {
  const later = google({ routes: [{ duration: '1530s' }] }, { mode: 'car' });
  assert.deepEqual(await later.answer, { status: 'scheduled', value: { mode: 'car', minutes: 26 } });
  const { body } = later.http.requests[0];
  assert.ok(Date.parse(body.departureTime) > NOW && Date.parse(body.departureTime) < NOW + (2 * HOUR));

  const soon = google({ routes: [{ duration: '1530s' }] }, { mode: 'car' }, NOW + (1.9 * HOUR));
  assert.equal((await soon.answer).status, 'live');
  assert.equal('departureTime' in soon.http.requests[0].body, false, 'a departure in the past is refused, none means now');
});

test('Google by bus and train: from leaving home until the arrival, never live', async () => {
  const steps = [
    { staticDuration: '120s' }, { staticDuration: '180s' },
    { staticDuration: '600s', transitDetails: { stopDetails: { departureTime: '2026-12-23T08:25:00Z' } } },
    { staticDuration: '240s' },
  ];
  const { answer, http } = google({ routes: [{ duration: '1700s', legs: [{ steps }] }] }, { mode: 'public_transport' });
  assert.deepEqual(await answer, { status: 'scheduled', value: { mode: 'public_transport', minutes: 40 } });
  assert.equal(http.requests[0].body.arrivalTime, '2026-12-23T09:00:00.000Z');
});

test('Google says "400" to a wrong key', async () => {
  const refused = (sample) => google(new ProviderError('format', 'HTTP 400', { status: 400, sample }), { mode: 'car' }).answer;
  await assert.rejects(refused('{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","details":[{"reason":"API_KEY_INVALID"}]}}'), { kind: 'auth' });
  await assert.rejects(refused('{"error":{"code":400,"message":"Request contains an invalid argument."}}'), { kind: 'format' });
});

test('OpenRouteService knows no traffic, and its key goes only to the server it was entered for', async () => {
  const answer = { features: [{ properties: { summary: { duration: 1210, distance: 9000 } } }] };
  const services = { routing: { enabled: true, provider: 'openrouteservice', baseUrl: 'https://routes.example.org/' } };
  const { http, answer: result } = askWay('openRouteService', answer, { mode: 'car' }, { routing: { apiKey: 'o-key' } }, services);
  assert.deepEqual(await result, { status: 'scheduled', approximate: true, value: { mode: 'car', minutes: 21 } });
  assert.equal(http.requests[0].url, 'https://routes.example.org/v2/directions/driving-car/geojson');
  assert.equal(http.requests[0].headers.Authorization, 'o-key');
});

test('a source with a key is used only when it is switched on', () => {
  const keyed = (secrets, services) => createProviders({ http: fakeHttp({}), secrets: () => secrets, services: () => services })
    .filter((provider) => provider.secret && provider.key()).map(({ id }) => id);
  const secrets = { transport: { apiKey: 'a' }, routing: { apiKey: 'b', googleRoutesApiKey: 'c' } };
  assert.deepEqual(keyed(secrets, { transport: { enabled: true, provider: 'none' }, routing: { enabled: true, provider: 'none', googleRoutesEnabled: false } }), []);
  assert.deepEqual(keyed(secrets, {
    transport: { enabled: true, provider: 'aviationstack' }, routing: { enabled: true, provider: 'openrouteservice', googleRoutesEnabled: true },
  }), ['googleRoutes', 'openRouteService', 'aviationStack']);
  const stored = (all) => createProviders({ http: fakeHttp({}), secrets: () => all, services: () => ({}) }).filter((provider) => provider.isStored()).map(({ id }) => id);
  assert.deepEqual(stored(secrets), ['googleRoutes', 'openRouteService', 'aviationStack'], 'a key stays known while its source is switched off');
  assert.deepEqual(stored({}), []);
  assert.deepEqual(keyed({}, { transport: { enabled: true, provider: 'aviationstack' }, routing: { googleRoutesEnabled: true } }), []);
});
