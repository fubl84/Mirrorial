const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const axios = require('axios');

const { createTravelTimes } = require('../src/travel/items');
const { startFamilyMirror } = require('./helpers/familyMirror');

// The ways on the mirror: who is asked, how often, and what a way says when it has no time. No test reaches the internet.

const MIN = 60000;
const GOOGLE = 'routes.googleapis.com';
const ORS = 'api.openrouteservice.org';

const spot = (latitude, longitude, address) => ({ latitude, longitude, address });
const place = (id, address, location = null) => ({ id, label: id, address, location });
const HOUSEHOLD = {
  home: place('Zuhause', 'Gartenweg 1, Bremen', spot(53.08, 8.8, 'Gartenweg 1, Bremen')),
  members: [{ id: 'mia', places: { work: { label: '', address: '', location: null }, school: place('Schule', 'Lindenallee 3, Bremen', spot(53.1, 8.85, 'Lindenallee 3, Bremen')) } }],
  savedPlaces: [{ id: 'pool', name: 'Schwimmbad', address: 'Uferstraße 12, 28195 Bremen', location: null }],
};
const route = (seconds, slower = 0) => ({ routes: [{ duration: `${seconds + slower}s`, staticDuration: `${seconds}s`, distanceMeters: 9000 }] });
const orsRoute = (seconds) => ({ features: [{ properties: { summary: { duration: seconds, distance: 4000 } } }] });

// A mirror with these keys. `answer(host, body, url, params)` is what the services say: an object, a status or nothing.
const createMirror = ({ google = '', ors = '', routing = {}, privacyMode = 'cloud-redacted', displayLocale = 'de', household = HOUSEHOLD, answer = () => null }) => {
  const mirror = { time: Date.parse('2026-03-18T06:00:00Z'), google, ors, answer, asked: [] };
  axios.defaults.adapter = async (config) => {
    const { hostname: host, pathname } = new URL(config.url);
    const body = config.data && JSON.parse(config.data);
    mirror.asked.push({ host, pathname, body, params: config.params });
    const data = await mirror.answer(host, body, pathname, config.params);
    if (!data) throw new axios.AxiosError('no network', 'ENOTFOUND', config);
    if (typeof data === 'number') throw new axios.AxiosError('refused', 'ERR_BAD_REQUEST', config, null, { status: data, data: {}, headers: {}, config });
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  const times = createTravelTimes({
    now: () => mirror.time,
    readHousehold: async () => household,
    readSecrets: async () => ({ routing: { apiKey: mirror.ors, googleRoutesApiKey: mirror.google } }),
    readConfig: async () => ({
      system: { displayLocale },
      services: {
        llm: { privacyMode },
        travel: { homeAirport: 'Flughafen Bremen', closestTrainStation: '', closestBusStation: '', closestTubeStation: '' },
        routing: { enabled: Boolean(mirror.ors), provider: mirror.ors ? 'openrouteservice' : 'none', baseUrl: '', profile: 'driving-car', googleRoutesEnabled: true, googleRoutesForAllModes: false, refreshMinutes: 30, ...routing },
      },
    }),
  });
  mirror.see = async (...ways) => (await times.computeTravelTimeItems({ items: ways })).items;
  mirror.count = (host) => mirror.asked.filter((question) => question.host === host).length;
  return mirror;
};
const toSchool = (mode) => ({ id: 'way', label: 'Schule', enabled: true, originType: 'home', destinationType: 'member_school', destinationReferenceId: 'mia', mode });
const toText = (address, mode = 'bike') => ({ id: 'text', label: 'Turnen', originType: 'home', destinationType: 'custom', destinationAddress: address, mode });

const adapter = axios.defaults.adapter;
const log = console.error;
test.beforeEach(() => { console.error = () => {}; });
test.afterEach(() => {
  axios.defaults.adapter = adapter;
  console.error = log;
});

test('the way of travel decides which roads count, whatever is stored as the profile', async () => {
  const mirror = createMirror({ ors: 'key', answer: () => orsRoute(540) });
  const [car, bike, walk] = await mirror.see(toSchool('car'), toSchool('bike'), toSchool('walk'));
  assert.deepEqual(mirror.asked.map(({ pathname }) => pathname), ['driving-car', 'cycling-regular', 'foot-walking'].map((profile) => `/v2/directions/${profile}/geojson`));
  assert.deepEqual([car, bike, walk].map(({ status, code, durationMinutes }) => [status, code, durationMinutes]), Array(3).fill(['live', '', 9]));
});

test('Google is asked for the drive now, and the traffic is told', async () => {
  const mirror = createMirror({ google: 'key', answer: () => route(1200, 240) });
  const [{ status, service, durationMinutes, trafficDelayMinutes, trafficSeverity, fetchedAt }] = await mirror.see(toSchool('car'));
  assert.deepEqual([status, service, durationMinutes, trafficDelayMinutes, trafficSeverity, fetchedAt], ['live', 'google_routes', 24, 4, 'orange', '2026-03-18T06:00:00.000Z']);
  assert.equal('departureTime' in mirror.asked[0].body, false, 'Google refuses a drive that has begun a moment ago');
  assert.equal(mirror.asked[0].body.routingPreference, 'TRAFFIC_AWARE_OPTIMAL');
});

test('however often the ways are shown, Google is asked once in half an hour', async () => {
  const mirror = createMirror({ google: 'key', answer: () => route(1200) });
  await Promise.all([mirror.see(toSchool('car')), mirror.see(toSchool('car'))]);
  assert.equal(mirror.count(GOOGLE), 1, 'the mirror and its picture at the same moment');
  for (let turn = 0; turn < 24 * 360; turn += 1) {
    mirror.time += 10000;
    await mirror.see(toSchool('car'));
  }
  assert.equal(mirror.count(GOOGLE), 49, 'a day of a part that comes back every 10 seconds, and the first question');
  assert.equal(mirror.asked.length, 49, 'and nobody else is asked');
});

test('a service that fails is not asked at every turn, and a new key counts at once', async () => {
  const mirror = createMirror({ google: 'old', answer: () => 403 });
  const askFor = async (minutes) => {
    const before = mirror.count(GOOGLE);
    let answer;
    for (let turn = 0; turn < minutes * 6; turn += 1) {
      mirror.time += 10000;
      [answer] = await mirror.see(toSchool('car'), toSchool('public_transport')).then((ways) => [ways.map(({ status, code, durationMinutes }) => [status, code, durationMinutes])]);
    }
    return [answer, mirror.count(GOOGLE) - before];
  };
  assert.deepEqual(await askFor(30), [[['estimated', 'auth', 6], ['missing_location', 'auth', null]], 2], 'one question for each way');

  mirror.google = 'new';
  mirror.answer = () => ({});
  assert.deepEqual(await askFor(30), [[['estimated', 'not_found', 6], ['missing_location', 'not_found', null]], 2], 'an empty answer costs money too');
  mirror.answer = () => null;
  assert.deepEqual(await askFor(30), [[['estimated', 'network', 6], ['missing_location', 'network', null]], 12], 'silence costs nothing, and is often over soon');
  mirror.answer = () => 429;
  mirror.time += 5 * MIN;
  assert.deepEqual((await askFor(1))[0][0], ['estimated', 'limit', 6]);
});

test('a way without a time says what is missing', async () => {
  const mirror = createMirror({ answer: () => ({ results: [] }) });
  const codeOf = async (way) => {
    const [{ status, code, durationMinutes }] = await mirror.see(way);
    return [status, code, durationMinutes];
  };
  const missing = (code) => ['missing_location', code, null];
  assert.deepEqual(await codeOf({ ...toSchool('car'), originType: 'member_work', originReferenceId: 'mia' }), missing('no_from'));
  assert.deepEqual(await codeOf({ ...toSchool('car'), destinationType: 'closest_tube_station' }), missing('no_to'));
  assert.deepEqual(await codeOf({ ...toSchool('car'), destinationReferenceId: 'somebody who has moved out' }), missing('no_to'));
  assert.deepEqual(await codeOf(toText('')), missing('no_to'));
  assert.deepEqual(await codeOf({ ...toSchool('car'), destinationType: 'home_airport' }), missing('unknown_to'));
  assert.deepEqual(await codeOf({ ...toText(''), originType: 'home_airport', destinationType: 'home' }), missing('unknown_from'));
  assert.deepEqual(await codeOf(toSchool('public_transport')), ['unsupported_provider', 'no_transit', null]);
  assert.deepEqual(await codeOf(toSchool('car')), ['estimated', '', 6], 'without a service the time is an estimate, and that is no problem');
  assert.deepEqual(await mirror.see({ ...toSchool('car'), enabled: false }), [], 'nobody asks for a way that is not shown');
});

test('a way without a name has the one of its goal, in the language of the mirror', async () => {
  const nameOn = async (displayLocale, label) => {
    const [mia] = HOUSEHOLD.members;
    const household = { ...HOUSEHOLD, members: [{ ...mia, places: { ...mia.places, school: { ...mia.places.school, label } } }] };
    const [way] = await createMirror({ displayLocale, household }).see({ ...toSchool('car'), label: '' });
    return way.label;
  };
  assert.equal(await nameOn('de', 'Lindenschule'), 'Lindenschule');
  assert.equal(await nameOn('de', 'School'), 'Schule', 'this is how a place is stored that nobody has named');
  assert.equal(await nameOn('en', 'School'), 'School');
});

test('a street that was chosen on the page is found again, and an address that nobody knows is looked up once a day', async () => {
  const hit = (name, lat) => ({ type: 'ADDRESS', name, zip: '28195', country: 'DE', lat, lon: 8.8, tz: 'Europe/Berlin', areas: [{ name: 'Bremen', adminLevel: 6 }] });
  const mirror = createMirror({ ors: 'key', answer: (host, body, pathname) => {
    if (host === 'api.transitous.org') return [hit('Uferstraße 1', 50), hit('Uferstraße 12', 53.2)];
    return pathname.startsWith('/geocode') ? { features: [] } : orsRoute(600);
  } });
  const [way] = await mirror.see({ ...toText(''), destinationType: 'saved_place', destinationReferenceId: 'pool' });
  assert.deepEqual([way.status, way.durationMinutes], ['live', 10]);
  assert.deepEqual(mirror.asked.at(-1).body.coordinates, [[8.8, 53.08], [8.8, 53.2]], 'the one with the same words, not the first one');

  mirror.answer = (host) => (host === ORS ? { features: [] } : []);
  mirror.asked = [];
  for (let turn = 0; turn < 60; turn += 1) {
    mirror.time += 10 * MIN;
    const [lost] = await mirror.see(toText('Unbekannter Weg 99, Nirgendwo'));
    assert.equal(lost.code, 'unknown_to');
  }
  assert.deepEqual(mirror.asked.map(({ host }) => host), [ORS, 'api.transitous.org']);

  mirror.ors = 'another key';
  mirror.answer = (host, body, path) => (path.startsWith('/geocode') ? { features: [{ geometry: { coordinates: [8.85, 53.1] } }] } : orsRoute(600));
  const [found] = await mirror.see(toText('Unbekannter Weg 99, Nirgendwo'));
  assert.equal(found.durationMinutes, 10, 'whoever enters a key does not wait a day for it');

  mirror.answer = () => null;
  const [silent] = await mirror.see(toText('Lindenallee 7, Bremen'));
  assert.deepEqual([silent.status, silent.code, silent.service], ['missing_location', 'network', ''], 'nobody has said that it is not on the map');
});

test('when nothing may leave the house, no address is looked up on a map', async () => {
  const mirror = createMirror({ privacyMode: 'local-only', answer: () => ({ results: [] }) });
  const [{ status, code }, known] = await mirror.see(toText('Lindenallee 3, Bremen'), toSchool('car'));
  assert.deepEqual([status, code], ['missing_location', 'search_off']);
  assert.deepEqual([known.status, known.code], ['estimated', ''], 'what has its spot already needs no question');
  assert.deepEqual(mirror.asked, []);

  const withKey = createMirror({ privacyMode: 'local-only', ors: 'key', answer: (host, body, path) => (path.startsWith('/geocode') ? { features: [{ geometry: { coordinates: [8.85, 53.1] } }] } : orsRoute(600)) });
  const [way] = await withKey.see(toText('Lindenallee 3, Bremen'));
  assert.equal(way.durationMinutes, 10);
  assert.deepEqual([...new Set(withKey.asked.map(({ host }) => host))], [ORS], 'the service that works out the way gets it anyway');
});

test('Google finds an address by itself, so nobody else is asked for it', async () => {
  const mirror = createMirror({ google: 'key', answer: () => route(900) });
  const [way] = await mirror.see(toText('Bremen Hauptbahnhof', 'public_transport'));
  assert.equal(way.durationMinutes, 15);
  assert.deepEqual(mirror.asked.map(({ host, body }) => [host, body.destination]), [[GOOGLE, { address: 'Bremen Hauptbahnhof' }]]);
});

test('over HTTP: the ways of the family, and nothing is written to the memory card', async () => {
  const family = await startFamilyMirror();
  try {
    family.network.answer = (url) => (url.includes(GOOGLE) ? route(1440) : null);
    const { items } = (await family.readSettings()).sections.mirror.value.modules.travel_1.config;
    const cache = () => fs.readdirSync(family.dataFile('cache')).map((name) => [name, fs.statSync(family.dataFile(`cache/${name}`)).mtimeMs]);
    const before = cache();
    const { status, json } = await family.ask('POST', '/api/display/travel-time', { items });
    assert.equal(status, 200);
    assert.deepEqual(json.items.map(({ label, durationMinutes, code }) => [label, durationMinutes, code]), [['Büro', 24, ''], ['Schule', 5, '']]);
    assert.deepEqual(cache(), before);
    assert.equal((await family.ask('GET', '/api/debug/travel-time')).json.items.length, 2, 'the old page still shows them');
  } finally {
    await family.close();
  }
});
