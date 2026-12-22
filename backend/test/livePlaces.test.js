const test = require('node:test');
const assert = require('node:assert/strict');

const { ProviderError } = require('../src/live/errors');
const { createPlaces } = require('../src/live/places');
const { fakeHttp, fakeStore, sample } = require('./helpers/live');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const NOW = Date.parse('2026-03-17T12:00:00+01:00');
const HOME = { label: 'Zuhause', address: 'Osterstraße 20, 20259 Hamburg', location: { name: 'Hamburg', latitude: 53.576, longitude: 9.951, timezone: 'Europe/Berlin' } };
const SCHOOL = { label: 'Musikschule', address: 'Mittelweg 42, Hamburg', location: { latitude: 53.57, longitude: 9.99, timezone: 'Europe/Berlin' } };

const setup = (answer = sample('geocoderAddress'), store = fakeStore()) => {
  const clock = { now: NOW };
  const http = fakeHttp(answer);
  const places = createPlaces({ http, store, now: () => clock.now });
  const find = (text, options = {}) => places.find(text, { saved: [SCHOOL], home: HOME, evidence: 'user', privacyMode: 'full', ...options });
  return { clock, http, store, places, find, texts: () => http.requests.map(({ params }) => params.text) };
};
const UNKNOWN = { value: null, evidence: 'unknown' };

test('a saved place is known by its name and by its address, without a question to anybody', async () => {
  const { find, http } = setup();
  assert.deepEqual(await find('musikschule'), { value: { label: 'Musikschule', lat: 53.57, lon: 9.99, zone: 'Europe/Berlin' }, evidence: 'user' });
  assert.equal((await find('Mittelweg 42, Hamburg')).value.label, 'Musikschule');
  assert.equal((await find('Zuhause')).value.lat, 53.576);
  assert.equal(http.requests.length, 0);
});

test('a word that is no address never reaches the geocoder', async () => {
  const { find, http } = setup();
  for (const text of ['Lena', 'Oma', 'Bar', 'Praxis Sommer', 'Hamburg', 'Raum 12', '', 'https://meet.example.org/j/1234']) {
    assert.deepEqual(await find(text), UNKNOWN, text);
  }
  assert.equal(http.requests.length, 0);
});

test('an address is accepted when street, number and town are equal', async () => {
  const { find } = setup();
  const { value, evidence } = await find('Rathausmarkt 1, Hamburg');
  assert.deepEqual([value.lat, value.zone, evidence], [53.5502503, 'Europe/Berlin', 'provider']);
  assert.equal((await find('Rathausmarkt 1, 20095 Hamburg')).evidence, 'provider');
  assert.equal((await find('RATHAUSMARKT 1\n20095 Hamburg\nDeutschland')).evidence, 'provider');
});

test('an address with another number, postcode or town is refused', async () => {
  const { find, http } = setup();
  for (const text of ['Rathausmarkt 2, Hamburg', 'Rathausmarkt 1, 20259 Hamburg', 'Rathausmarkt 1, Hannover', 'Rathausmarkt 1, Deutschland', 'Rathausplatz 1, Hamburg']) {
    assert.deepEqual(await find(text), UNKNOWN, text);
  }
  assert.equal(http.requests.length, 5);
});

test('an address without a town has to be in the town of the home', async () => {
  const { find } = setup();
  assert.equal((await find('Rathausmarkt 1')).evidence, 'provider');
  const livingIn = (name) => ({ ...HOME, location: { ...HOME.location, name } });
  assert.deepEqual(await find('Rathausmarkt 1', { home: livingIn('Ahrensburg') }), UNKNOWN, 'the next town is not near enough');
  assert.deepEqual(await find('Rathausmarkt 1', { home: livingIn('Altstadt') }), UNKNOWN, 'a district is no town');
  assert.deepEqual(await find('Rathausmarkt 1', { home: livingIn(undefined) }), UNKNOWN);
  assert.deepEqual(await find('Rathausmarkt 1', { home: null }), UNKNOWN);
});

test('a town that is called like its state is not the whole state', async () => {
  const [hit] = sample('geocoderAddress');
  const inState = (...areas) => setup([{ ...hit, areas: [{ name: 'Österreich', adminLevel: 2 }, { name: 'Salzburg', adminLevel: 4 }, ...areas] }])
    .find('Rathausmarkt 1', { home: { ...HOME, location: { ...HOME.location, name: 'Salzburg' } } });
  assert.deepEqual(await inState({ name: 'Bezirk Hallein', adminLevel: 6 }, { name: 'Hallein', adminLevel: 8 }), UNKNOWN);
  assert.equal((await inState({ name: 'Salzburg', adminLevel: 6 }, { name: 'Altstadt', adminLevel: 10 })).evidence, 'provider');
});

test('a town before the street, or in a form nobody can read, still counts', async () => {
  const { find, texts } = setup();
  assert.equal((await find('Rathausmarkt 1')).evidence, 'provider');
  for (const text of ['Kiel, Rathausmarkt 1', 'Rathausmarkt 1, Kiel 24103', 'Rathausmarkt 1, 24103', 'Rathausmarkt 1, Oxford OX1 4AB']) {
    assert.deepEqual(await find(text), UNKNOWN, text);
  }
  assert.equal((await find('Hamburg, Rathausmarkt 1')).evidence, 'provider');
  assert.deepEqual([...new Set(texts())], ['Rathausmarkt 1'], 'a word that may be a name is not sent');
});

test('a district of the same name in another town is not enough', async () => {
  const { find } = setup();
  assert.deepEqual(await find('Rathausmarkt 1, Altstadt, Kiel'), UNKNOWN);
  for (const text of ['Rathausmarkt 1, Altstadt, Hamburg', 'Rathausmarkt 1, Hamburg, Deutschland', 'Rathausmarkt 1, Hamburg, Germany']) {
    assert.equal((await find(text)).evidence, 'provider', text);
  }
});

test('two streets of the same name in one town are unknown', async () => {
  const [hit] = sample('geocoderAddress');
  const { find } = setup([hit, { ...hit, zip: '21029', lat: 53.49, lon: 10.21 }]);
  assert.deepEqual(await find('Rathausmarkt 1, Hamburg'), UNKNOWN);
  assert.equal((await find('Rathausmarkt 1, 21029 Hamburg')).value.lat, 53.49);
});

test('street spellings, letters and number first', async () => {
  const [hit] = sample('geocoderAddress');
  const isFound = async (text, street, houseNumber) => (await setup([{ ...hit, street, houseNumber }]).find(text)).evidence === 'provider';
  assert.equal(await isFound('Karl-Marx-Str. 5 a, Hamburg', 'Karl-Marx-Straße', '5a'), true);
  assert.equal(await isFound('Straße des 17. Juni 135, Hamburg', 'Straße des 17. Juni', '135'), true);
  assert.equal(await isFound('Muehlenweg 3, Hamburg', 'Mühlenweg', '3'), true);
  assert.equal(await isFound('221B Baker Street, Hamburg', 'Baker Street', '221b'), true);
  assert.equal(await isFound('Mühlenweg 3, Hamburg'.normalize('NFD'), 'Mühlenweg', '3'), true);
  assert.equal(await isFound('Mühlenweg 1 / 2, Hamburg', 'Mühlenweg', '1-2'), true);
  assert.equal(await isFound('Mühlenweg 1/2, Hamburg', 'Mühlenweg', '12'), false);
  assert.equal(await isFound('Mühlenweg 3, Hamburg', 'Mühlenweg', '3b'), false);
});

test('only the address leaves the house, not the words around it', async () => {
  const { find, texts } = setup();
  await find('Praxis Sommer, Rathausmarkt 1, 20095 Hamburg');
  await find('Lena Berger, Haus 3, Rathausmarkt 5, Hamburg');
  await find('Rathausmarkt 7, bei Frau Kaiser, 20095 Hamburg');
  assert.deepEqual(texts(), ['Rathausmarkt 1, 20095 Hamburg', 'Rathausmarkt 5, Hamburg', 'Rathausmarkt 7, 20095 Hamburg']);
});

test('the privacy mode decides what may be asked', async () => {
  const isAsked = async (text, evidence, privacyMode) => {
    const { find, http } = setup();
    await find(text, { evidence, privacyMode });
    return http.requests.length === 1;
  };
  const modes = ['full', 'cloud-redacted', 'local-only', 'off'];
  const asked = (text, evidence) => Promise.all(modes.map((mode) => isAsked(text, evidence, mode)));
  assert.deepEqual(await asked('Rathausmarkt 1, Hamburg', 'notes'), [true, false, false, false], 'from an entry');
  assert.deepEqual(await asked('Rathausmarkt 1, Hamburg', 'user'), [true, true, false, true], 'typed by the user');
  assert.deepEqual(await asked('Hamburg Hbf', 'number'), [true, true, false, false], 'next to a train number');
});

test('a station has to be a railway station of the same name', async () => {
  const station = (text) => setup(sample('geocoderStation')).find(text, { evidence: 'number' });
  assert.deepEqual((await station('Hamburg Hbf')).value, { label: 'Hamburg Hauptbahnhof', lat: 53.552383, lon: 10.007493, zone: 'Europe/Berlin' });
  assert.equal((await station('Hamburg Hauptbahnhof')).evidence, 'provider');
  assert.deepEqual(await station('Hamburg'), UNKNOWN);
  assert.deepEqual(await station('Hauptbahnhof Nord'), UNKNOWN, 'underground only');
});

test('next to a train number even three capital letters are a station', async () => {
  const { find, http } = setup();
  assert.deepEqual(await find('HAM', { evidence: 'number' }), UNKNOWN);
  assert.equal(http.requests[0].params.type, 'STOP');
});

test('what is already known can be read without asking', async () => {
  const { places, find, http } = setup();
  const known = (text, options) => places.known(text, { saved: [SCHOOL], home: HOME, evidence: 'user', privacyMode: 'full', ...options });
  assert.equal(known('Rathausmarkt 1, Hamburg'), null, 'nobody has asked yet');
  assert.equal(known('Musikschule').value.lat, 53.57);
  assert.deepEqual(known('Oma'), UNKNOWN);
  await find('Rathausmarkt 1, Hamburg');
  assert.deepEqual(known('Rathausmarkt 1, Hamburg').value, { label: 'Rathausmarkt 1', lat: 53.5502503, lon: 9.992872, zone: 'Europe/Berlin', town: 'Hamburg', state: 'Hamburg' });
  assert.equal(http.requests.length, 1);
});

test('a place is asked for once, also after a restart, and "not found" is asked again after a week', async () => {
  const { find, http, clock, store } = setup();
  await Promise.all([find('Rathausmarkt 1, Hamburg'), find('Rathausmarkt 1, Hamburg'), find('Rathausmarkt 2, Hamburg')]);
  assert.equal(http.requests.length, 2);
  const restarted = setup(sample('geocoderAddress'), store);
  assert.equal((await restarted.find('rathausmarkt 1, hamburg')).evidence, 'provider');
  assert.equal(restarted.http.requests.length, 0);

  clock.now += 8 * DAY;
  await find('Rathausmarkt 1, Hamburg');
  await find('Rathausmarkt 2, Hamburg');
  assert.equal(http.requests.length, 3);
});

test('a geocoder that does not answer is left alone for an hour, and the place is not remembered as missing', async () => {
  let isDown = true;
  const { find, http, clock } = setup(() => (isDown ? new ProviderError('network', 'ETIMEDOUT') : sample('geocoderAddress')));
  assert.deepEqual(await find('Rathausmarkt 1, Hamburg'), UNKNOWN);
  assert.deepEqual(await find('Rathausmarkt 5, Hamburg'), UNKNOWN);
  assert.equal(http.requests.length, 1);
  isDown = false;
  clock.now += 61 * MIN;
  assert.equal((await find('Rathausmarkt 1, Hamburg')).evidence, 'provider');
});
