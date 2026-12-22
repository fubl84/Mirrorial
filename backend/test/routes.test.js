const test = require('node:test');
const assert = require('node:assert/strict');

const { leaveTime, planLookups } = require('../src/brief/routes');
const { answer, words } = require('./briefCorpus/attacks');
const { HOUR, at, createCalendar, hours, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

const DAY = '2026-03-16';
const MIN = 60000;
const { timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', mia: 'Mia', family: 'Familie' });
const household = households.assigned;
const PRACTICE = 'Praxis Sommer, Osterstraße 20, Hamburg';
const HALL = 'Sporthalle, Am Park 3, Hamburg';

const cardAt = (events, time, options = {}) => look({ events, household, now: at(DAY, time), ...options }).text;
const dentist = timed(DAY, '15:00', '15:30', 'Zahnarzt', 'lena', { location: PRACTICE });

// ---- when to leave ----

const clockOf = (ms) => new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const leaveFor = (route, bufferMinutes = 5) => {
  const leave = leaveTime({ goal: at(DAY, '15:00'), route, bufferMinutes, now: at(DAY, '14:00') });
  return leave && `${leave.exact ? 'at' : 'around'} ${clockOf(leave.at)}, ${leave.minutesLeft} left`;
};

test('a live route gives the exact minute, a planned one the five minutes before', () => {
  assert.equal(leaveFor({ status: 'live', value: { minutes: 22, mode: 'public_transport' } }), 'at 14:33, 33 left');
  assert.equal(leaveFor({ status: 'live', approximate: true, value: { minutes: 22, mode: 'public_transport' } }), 'around 14:30, 30 left');
  assert.equal(leaveFor({ status: 'scheduled', value: { minutes: 22, mode: 'public_transport' } }), 'around 14:30, 30 left');
});

test('a drive without traffic data gets a third more time', () => {
  assert.equal(leaveFor({ status: 'live', value: { minutes: 30, mode: 'car' } }), 'at 14:25, 25 left');
  assert.equal(leaveFor({ status: 'scheduled', value: { minutes: 30, mode: 'car' } }), 'around 14:15, 15 left');
});

test('without a route there is no time to leave', () => {
  assert.equal(leaveFor(undefined), null);
  assert.equal(leaveFor({ status: 'live', value: {} }), null);
});

test('the last hour is counted down, and then it is time', () => {
  const routes = { [PRACTICE]: { minutes: 22, live: true } };
  assert.deepEqual(cardAt([dentist], '13:30', { routes }), ['> 15:00 Lena: Zahnarzt / Los um 14:33']);
  assert.deepEqual(cardAt([dentist], '14:21', { routes }), ['> 15:00 Lena: Zahnarzt / Los um 14:33, in 12 Min.']);
  assert.deepEqual(cardAt([dentist], '14:21', { routes, locale: 'en' }), ['> 15:00 Lena: Zahnarzt / Leave at 14:33, in 12 min']);
  assert.deepEqual(cardAt([dentist], '14:33', { routes }), ['> 15:00 Lena: Zahnarzt / Jetzt los']);
});

test('a flight wants people there 90 minutes before, a train ten', () => {
  const flight = timed(DAY, '15:00', '16:30', 'EW 254 HAM - VIE', 'jonas');
  assert.deepEqual(cardAt([flight], '08:00', { routes: { HAM: { minutes: 30 } } }), ['15:00 Jonas: EW 254 nach Wien / Los gegen 13:00']);
  const train = timed(DAY, '15:00', '16:30', 'ICE 905 nach Berlin', 'jonas', { location: 'Hamburg Hbf' });
  assert.deepEqual(cardAt([train], '08:00', { routes: { 'Hamburg Hbf': { minutes: 20 } } }), ['15:00 Jonas: ICE 905 nach Berlin / Los gegen 14:30']);
});

test('a delay does not move the time to leave', () => {
  const train = timed(DAY, '15:00', '16:30', 'ICE 905 nach Berlin', 'jonas', { location: 'Hamburg Hbf' });
  const text = cardAt([train], '13:30', { routes: { 'Hamburg Hbf': { minutes: 20 } }, seen: { [`train:ICE 905:${DAY}`]: { delayMinutes: 40 } } });
  assert.deepEqual(text, ['> 15:00 Jonas: ICE 905 nach Berlin / Los gegen 14:30 · 15:40 statt 15:00']);
});

test('a meeting time comes before the start, and people leave for it', () => {
  const trip = timed(DAY, '08:15', '13:00', 'Ausflug', 'mia', { location: HALL });
  const readings = new Map([[trip.id, { meet: '07:45', bring: ['Regenjacke'] }]]);
  assert.deepEqual(cardAt([trip], '06:00', { readings, routes: { [HALL]: { minutes: 10 } } }), ['> 08:15 Mia: Ausflug / Treffen um 07:45 · Los gegen 07:30 · Mitnehmen: Regenjacke']);
  assert.deepEqual(cardAt([trip], '06:00', { readings: new Map([[trip.id, { meet: '04:00' }]]) }), ['08:15 Mia: Ausflug'], 'four hours before is no meeting time');
});

test('the way is named when nobody chose one', () => {
  const open = { ...household, travelMode: undefined };
  const by = (mode, more = {}) => cardAt([dentist], '08:00', { household: { ...open, ...more }, routes: { [PRACTICE]: { minutes: 22, mode } } })[0];
  assert.equal(by('public_transport'), '15:00 Lena: Zahnarzt / Los gegen 14:30 mit Bus und Bahn');
  assert.equal(by('walk'), '15:00 Lena: Zahnarzt / Los gegen 14:30 zu Fuß');
  const lenaByTrain = { members: household.members.map((member) => (member.id === 'm2' ? { ...member, commute: { mode: 'train' } } : member)) };
  assert.equal(by('public_transport', lenaByTrain), '15:00 Lena: Zahnarzt / Los gegen 14:30');
});

test('nobody is told to leave in the middle of something else', () => {
  const meeting = timed(DAY, '13:30', '14:45', 'Besprechung', 'lena');
  assert.deepEqual(cardAt([meeting, dentist], '08:00', { routes: { [PRACTICE]: { minutes: 22 } } }), ['13:30 Lena: Besprechung', '15:00 Lena: Zahnarzt']);
});

test('from one place straight to the next: enough time, or not', () => {
  const training = timed(DAY, '13:00', '14:00', 'Training', 'lena', { location: HALL });
  assert.deepEqual(cardAt([training, dentist], '08:00', { routes: { [PRACTICE]: { minutes: 45 } } }), ['13:00 Lena: Training', '15:00 Lena: Zahnarzt / Los gegen 14:10']);
  assert.deepEqual(cardAt([training, dentist], '08:00', { routes: { [PRACTICE]: { minutes: 58 } } })[1], '15:00 Lena: Zahnarzt / Los gegen 14:00', 'not before the training is over');
  assert.deepEqual(cardAt([training, dentist], '08:00', { routes: { [PRACTICE]: { minutes: 70 } } }), ['> 15:00 Lena: Zahnarzt / Nur 60 Min. nach Training, der Weg dauert 70']);
});

test('rain counts for the way there, and for the whole entry when it is outside', () => {
  const rainAt = (from, to, options = {}) => cardAt([dentist], '08:00', { weather: hours(DAY, { rain: [from, to] }), ...options })[0];
  assert.equal(rainAt(14, 17), '15:00 Lena: Zahnarzt / Regen ab 14 Uhr');
  assert.equal(rainAt(3, 7), '15:00 Lena: Zahnarzt');
  assert.equal(rainAt(15, 17), '15:00 Lena: Zahnarzt');
  assert.equal(rainAt(15, 17, { answers: [answer(words('Zahnarzt'), { outdoor: true })] }), '15:00 Lena: Zahnarzt / Regen ab 15 Uhr');
  assert.equal(rainAt(6, 18), '15:00 Lena: Zahnarzt / Regen bis 18 Uhr');
  assert.equal(rainAt(6, 30), '15:00 Lena: Zahnarzt / Regen', 'it does not end that day');
  assert.equal(cardAt([dentist], '08:00', { weather: hours(DAY, { snow: [14, 17] }), locale: 'en' })[0], '15:00 Lena: Zahnarzt / Snow from 14:00');
});

test('a clause that finds no room is left out: the first three stay', () => {
  const party = timed(DAY, '15:00', '17:00', 'Fest', 'mia', { location: HALL, description: 'Mitbringen: Salat' });
  const readings = new Map([[party.id, { meet: '14:45' }]]);
  const text = cardAt([party], '08:00', { readings, routes: { [HALL]: { minutes: 20 } }, weather: hours(DAY, { rain: [12, 18] }) });
  assert.deepEqual(text, ['15:00 Mia: Fest / Treffen um 14:45 · Los gegen 14:20 · Mitnehmen: Salat']);
});

// ---- what is asked from outside ----

const HOME = { lat: 53.57, lon: 9.95 };
const EXACT_HOME = { lat: 53.571234, lon: 9.951234 };
const HOME_ADDRESS = 'Lindenallee 7, Hamburg';
const exact = { ...household, home: { ...household.home, address: HOME_ADDRESS, location: { ...household.home.location, latitude: EXACT_HOME.lat, longitude: EXACT_HOME.lon } } };
const PLACES = new Map([[HOME_ADDRESS, EXACT_HOME], [PRACTICE, { lat: 53.58, lon: 9.96 }], ['Hamburg Hbf', { lat: 53.553, lon: 10.007 }], ['Oma', { lat: 53.2, lon: 10.4 }], [HALL, { lat: 53.6, lon: 9.9 }]]);
const plan = (events, { privacyMode = 'full', time = '08:00', answers = [], house = exact } = {}) => {
  const now = at(DAY, time);
  const { entries } = look({ events, household: house, now, answers });
  return planLookups({ entries, household: house, places: PLACES, privacyMode, now });
};
const keysOf = (events, options) => plan(events, options).map(({ key }) => key);
const STANDING = ['hours:home', 'alerts:home', 'holidays:home'];

test('weather, warnings and holidays are asked in every privacy mode, with home rounded to a kilometre', () => {
  ['full', 'cloud-redacted', 'local-only', 'off'].forEach((privacyMode) => {
    const lookups = plan([], { privacyMode });
    assert.deepEqual(lookups.map(({ key }) => key), STANDING);
    assert.deepEqual(lookups[0].params, { from: HOME });
    assert.deepEqual(lookups[2].params, { region: 'DE-HH' });
  });
});

test('nothing is asked while nobody knows where home is', () => {
  assert.deepEqual(plan([dentist], { house: { ...household, home: { label: 'Zuhause' } } }), []);
});

test('a home that is only a town is enough for the weather, not for a way', () => {
  assert.deepEqual(keysOf([dentist], { house: { ...exact, home: { ...exact.home, address: 'Hamburg' } } }), STANDING);
});

test('a way is asked for with its goal, the time to be there and the mode', () => {
  const [route] = plan([dentist]).filter(({ kind }) => kind === 'route');
  assert.deepEqual(route, {
    key: `route:${dentist.id}`, entryId: dentist.id, kind: 'route', eventAt: at(DAY, '15:00'),
    params: { from: EXACT_HOME, to: PLACES.get(PRACTICE), arriveBy: at(DAY, '15:00') - 5 * MIN, mode: 'public_transport' },
  });
  const [open] = plan([dentist], { house: { ...exact, travelMode: undefined } }).filter(({ kind }) => kind === 'route');
  assert.equal('mode' in open.params, false);
});

test('the privacy mode decides what leaves the house', () => {
  const train = timed(DAY, '17:00', '19:00', 'ICE 905 Hamburg - Berlin', 'jonas', { location: 'Hamburg Hbf' });
  const toGrandma = timed(DAY, '18:00', '19:00', 'Kaffee', 'lena');
  const answers = [answer(words('Kaffee'), { place: 'Oma' })];
  const asked = (privacyMode) => keysOf([dentist, train, toGrandma], { privacyMode, answers }).filter((key) => !STANDING.includes(key)).sort();
  const [address, number, station, typed] = [`route:${dentist.id}`, `train:ICE 905:${DAY}`, `route:${train.id}`, `route:${toGrandma.id}`];
  assert.deepEqual(asked('full'), [address, number, station, typed].sort());
  assert.deepEqual(asked('cloud-redacted'), [number, station, typed].sort());
  assert.deepEqual(asked('off'), [typed]);
  assert.deepEqual(asked('local-only'), []);
});

test('the name of a saved place in the calendar is as good as its address: the family typed both', () => {
  const music = timed(DAY, '15:00', '16:00', 'Vorspiel', 'lena', { location: 'musikschule' });
  const house = { ...exact, savedPlaces: [{ id: 'p1', name: 'Musikschule', address: 'Mittelweg 42, Hamburg' }] };
  PLACES.set('musikschule', { lat: 53.57, lon: 9.99 });
  assert.equal(keysOf([music], { privacyMode: 'cloud-redacted', house }).includes(`route:${music.id}`), true);
  assert.equal(keysOf([music], { privacyMode: 'cloud-redacted' }).includes(`route:${music.id}`), false);
});

test('only what can become a line within two days is asked for', () => {
  const asks = (event, options) => keysOf([event], options).some((key) => !STANDING.includes(key));
  const at3 = { location: PRACTICE };
  assert.equal(asks(timed('2026-03-18', '07:00', '08:00', 'Zahnarzt', 'lena', at3)), true);
  assert.equal(asks(timed('2026-03-18', '09:00', '10:00', 'Zahnarzt', 'lena', at3)), false, 'in more than 48 hours');
  assert.equal(asks(timed(DAY, '15:00', '16:00', 'Zahnarzt', 'lena', { ...at3, isRecurring: true, everyDays: 7 })), false, 'weekly');
  assert.equal(asks(timed(DAY, '15:00', '16:00', 'Zahnarzt abgesagt', 'lena', at3)), false);
  assert.equal(asks(timed(DAY, '07:00', '09:00', 'Zahnarzt', 'lena', at3)), false, 'it has started');
  assert.equal(asks(timed(DAY, '15:00', '16:00', '(No title)', 'lena', at3)), false);
  assert.equal(asks(dentist, { answers: [answer(words('Zahnarzt'), { hide: true })] }), false);
  assert.equal(asks(timed(DAY, '15:00', '16:00', 'Zahnarzt', 'lena', { location: 'Praxis im Hof' })), false, 'nobody knows where that is');
});

test('a journey stays on the list for as long as it may be late', () => {
  const flight = timed(DAY, '07:00', '09:00', 'EW 257 VIE - HAM', 'jonas');
  assert.deepEqual(keysOf([flight]).slice(3), [`flight:EW 257:${DAY}`]);
  assert.deepEqual(keysOf([flight], { time: '12:00' }).slice(3), [`flight:EW 257:${DAY}`]);
  assert.deepEqual(keysOf([flight], { time: '21:01' }).slice(3), []);
});

test('the way starts at the entry before, when that has just ended', () => {
  const from = (training) => plan([training, dentist]).find(({ key }) => key === `route:${dentist.id}`)?.params.from;
  assert.deepEqual(from(timed(DAY, '13:00', '14:00', 'Training', 'lena', { location: HALL })), PLACES.get(HALL));
  assert.deepEqual(from(timed(DAY, '12:00', '13:00', 'Training', 'lena', { location: HALL })), EXACT_HOME);
  assert.deepEqual(from(timed(DAY, '13:00', '14:00', 'Training', 'jonas', { location: HALL })), EXACT_HOME);
  assert.equal(from(timed(DAY, '13:00', '14:00', 'Training', 'lena', { location: 'Halle Nord' })), undefined, 'nobody knows where that is');
});

test('nobody starts at home while on a journey', () => {
  const routesOf = (events) => keysOf(events).filter((key) => key.startsWith('route:'));
  const first = timed(DAY, '09:00', '10:05', 'LH 1 HAM - FRA', 'lena');
  const second = timed(DAY, '12:00', '20:00', 'LH 400 FRA - JFK', 'lena');
  const later = timed('2026-03-17', '20:00', '23:00', 'LH 401 JFK - FRA', 'lena');
  assert.deepEqual(routesOf([first, second, later]), [`route:${first.id}`]);
  assert.deepEqual(routesOf([second]), [`route:${second.id}`], 'without another journey the way to Frankfurt starts at home');
  assert.deepEqual(routesOf([timed(DAY, '12:00', '13:30', 'EW 257 VIE - HAM', 'lena')]), [], 'the way home needs no time to leave from home');
  const dinner = timed(DAY, '19:00', '20:00', 'Kaffee', 'jonas', { location: PRACTICE });
  assert.deepEqual(routesOf([timed(DAY, '09:00', '11:00', 'ICE 905 Hamburg - Berlin', 'jonas'), dinner]).includes(`route:${dinner.id}`), false);
  assert.deepEqual(routesOf([timed(DAY, '09:00', '11:00', 'ICE 802 Berlin - Hamburg', 'jonas'), dinner]).includes(`route:${dinner.id}`), true);
});

test('an old answer is no answer', () => {
  const now = at(DAY, '08:00');
  const { entries } = look({ events: [dentist], household, now });
  assert.equal(entries[0].place.value, PRACTICE);
  const stale = { status: 'live', approximate: false, observedAt: now - 2 * HOUR, validUntil: now - HOUR, value: { hours: hours(DAY, { rain: [14, 17] }) } };
  assert.deepEqual(cardAt([dentist], '08:00', { seen: { 'hours:home': stale } }), ['15:00 Lena: Zahnarzt']);
});
