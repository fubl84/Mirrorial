const test = require('node:test');
const assert = require('node:assert/strict');

const AIRPORTS = require('../src/brief/data/airports.json');
const { isOnlyJourney, readJourney } = require('../src/brief/journeys');
const { at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');
const { cpuTimeOf } = require('./helpers/cpuTime');

const DAY = '2026-03-16';
const { timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', family: 'Familie' });
const household = households.assigned;

const read = (title) => {
  const journey = readJourney({ title });
  return journey && [journey.number, journey.from, journey.to].map((part) => part ?? '?').join(' | ');
};

test('trains', () => {
  assert.equal(read('ICE 905 Hamburg - Berlin'), 'ICE 905 | Hamburg | Berlin');
  assert.equal(read('Zug nach Berlin ICE1073'), 'ICE 1073 | ? | Berlin');
  assert.equal(read('ICE 577 von Hamburg Hbf nach Frankfurt am Main Hbf (Wagen 7)'), 'ICE 577 | Hamburg | Frankfurt am Main');
  assert.equal(read('RJX 63 München Hbf → Wien Hbf'), 'RJX 63 | München | Wien');
  assert.equal(read('RE 7 nach Uelzen'), 'RE 7 | ? | Uelzen');
  assert.equal(read('ICE 905'), 'ICE 905 | ? | ?');
});

test('flights need the number of an airline or two airports, and a word for it', () => {
  assert.equal(read('LH 400 FRA - JFK'), 'LH 400 | Frankfurt | New York');
  assert.equal(read('Flug: EW 254 von HAM nach VIE'), 'EW 254 | Hamburg | Wien');
  assert.equal(read('Flug nach VIE von HAM'), '? | Hamburg | Wien');
  assert.equal(read('Lufthansa 400 nach New York'), 'LH 400 | ? | New York');
  assert.equal(read('4Y 123 FRA - PUJ'), '4Y 123 | Frankfurt | Punta Cana');
  assert.equal(read('Flug HAM - MUC - VIE'), '? | Hamburg | Wien');
});

test('what looks like a number of a train or a flight', () => {
  ['EN 1090 Schulung', 'IC 2023', 'RE 5 Zimmer', 'Rechnung RE 20231', 'ICE 10 Uhr', 'DE 2026 Steuer', 'SK 12 Raum', 'Swiss Life 2024', 'A4 252 Meeting',
    'FLUG NACH ROM MIT BEN', 'FLUG BEN UND MIA', 'Flug nach Wien', 'Reise nach Jerusalem'].forEach((title) => assert.equal(read(title), null, title));
});

test('a day, a time or an occasion is no place', () => {
  assert.equal(read('RE 4711 bis Freitag bezahlen'), null, 'an invoice');
  assert.equal(read('EN 1090 Schulung bis Montag'), null);
  assert.equal(read('Invoice RE 4711 to Monday'), null);
  assert.equal(read('RE 4711 nach Ablauf mahnen'), null);
  assert.equal(read('ICE 905 bis Mittag'), 'ICE 905 | ? | ?');
  assert.equal(read('ICE 905 nach Ostern'), 'ICE 905 | ? | ?');
  assert.equal(read('Flug mit LH am 12. März HAM - MUC'), '? | Hamburg | München');
  assert.equal(read('Flug mit LH 12. März HAM - MUC'), '? | Hamburg | München', 'a date is no flight number');
  assert.equal(read('ICE 905 Augsburg - Marburg'), 'ICE 905 | Augsburg | Marburg');
});

test('the name of a traveller is no place', () => {
  const text = (title) => look({ events: [timed(DAY, '15:00', '16:00', title, 'family')], household, now: at(DAY, '07:00') }).text;
  assert.deepEqual(text('ICE 905 Berlin - Jonas'), ['15:00 Jonas: ICE 905']);
  assert.deepEqual(text('ICE 905 nach Berlin - Jonas'), ['15:00 Jonas: ICE 905 nach Berlin']);
  assert.deepEqual(text('Flug LH 123 Lena - Jonas'), ['15:00 Jonas und Lena: LH 123']);
});

test('airport codes count where a route is written, not every word that looks like one', () => {
  assert.equal(read('Flug HAM-PMI mit TUI'), '? | Hamburg | Palma', 'TUI is also Turaif');
  assert.equal(read('Flug HAM - PMI TUI'), '? | Hamburg | Palma');
  assert.equal(read('Flug LH 123 HAM-MUC PNR QX7RT2'), 'LH 123 | Hamburg | München', 'PNR is also Pointe-Noire');
  assert.equal(read('Flight HAM to PMI with TUI'), '? | Hamburg | Palma');
  assert.equal(read('Flug HAM-MUC MIA'), '? | Hamburg | München', 'Mia in capitals is also Miami');
  assert.equal(read('Flug PMI TUI'), null);
  assert.equal(read('Flug HAM VIE'), '? | Hamburg | Wien');
  assert.equal(read('Flug HAM Terminal 1 15:10 - VIE 16:45'), '? | Hamburg | Wien');
});

test('people and customers are no places', () => {
  assert.equal(read('ICE 577 nach Oma'), 'ICE 577 | ? | ?');
  assert.equal(read('RB 81 Radtour nach Ahrensburg'), 'RB 81 | ? | Ahrensburg');
});

test('the zone of the destination is known when only one city has the name', () => {
  assert.equal(readJourney({ title: 'Flug LH 400 nach New York' }).zone, 'America/New_York');
  assert.equal(readJourney({ title: 'Flug BA 965 nach London' }).zone, null, 'there is a London in Canada');
  assert.equal(readJourney({ title: 'Flug BA 965 HAM - LHR' }).zone, 'Europe/London');
});

test('a flight that names its city costs no more than one with the codes of the airports', () => {
  const costOf = (title) => cpuTimeOf(() => { for (let count = 0; count < 100; count += 1) read(title); });
  const [city, codes] = [costOf('Flug LH 400 nach Wien'), costOf('Flug LH 400 HAM - VIE')];
  assert.ok(city < 10 * codes, `${city} ms, and ${codes} ms with codes`);
});

test('a title that names somebody else is not the journey of the calendar owner', () => {
  const isOnly = (title) => isOnlyJourney(title, readJourney({ title }));
  assert.equal(isOnly('Lufthansa Flug LH 123 HAM - MUC, Terminal 2, Sitz 14A'), true);
  assert.equal(isOnly('Flug Oma LH 123 HAM - MUC'), false);
  const text = (title) => look({ events: [timed(DAY, '15:00', '16:00', title, 'jonas')], household, now: at(DAY, '07:00') }).text;
  assert.deepEqual(text('Flug LH 123 HAM - MUC'), ['15:00 Jonas: LH 123 nach München']);
  assert.deepEqual(text('Flug Oma LH 123 HAM - MUC'), ['15:00 LH 123 nach München']);
});

test('the airport table has the names in both languages, a place and a valid zone', () => {
  const rows = Object.entries(AIRPORTS);
  assert.ok(rows.length > 3000);
  rows.forEach(([code, [de, en, lat, lon]]) => assert.ok(de && en && Math.abs(lat) <= 90 && Math.abs(lon) <= 180, code));
  [...new Set(rows.map(([, row]) => row[4]))].forEach((timeZone) => assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone }), timeZone));
});

// ---- copies of one journey ----

const journeysOf = (events) => look({ events, household, now: at(DAY, '07:00') }).entries
  .map((entry) => `${entry.about.map(({ name }) => name).join('+') || '?'} ${entry.journey?.number || entry.title}`);

test('copies of one journey are one entry, and the named traveller beats the owner of the calendar', () => {
  assert.deepEqual(journeysOf([
    timed(DAY, '15:10', '16:45', 'Flug von HAM bis VIE', 'jonas'),
    timed(DAY, '15:10', '16:45', 'Lena Flug EW 254 HAM - VIE', 'family'),
  ]), ['Lena EW 254']);
  assert.deepEqual(journeysOf([
    timed(DAY, '15:10', '16:45', 'EW 254 HAM - VIE', 'jonas'), timed(DAY, '15:10', '16:45', 'Eurowings 254', 'lena'),
  ]), ['Jonas+Lena EW 254']);
  assert.deepEqual(journeysOf([
    timed(DAY, '15:10', '16:45', 'Jonas EW 254 HAM - VIE', 'family'), timed(DAY, '15:10', '16:45', 'Lena EW 254 HAM - VIE', 'family'),
  ]), ['Jonas+Lena EW 254']);
});

test('a journey that one copy calls cancelled is cancelled', () => {
  const copies = [timed(DAY, '15:10', '16:45', 'ICE 905 Hamburg - Berlin', 'jonas'), timed(DAY, '15:10', '16:45', 'ICE 905 abgesagt', 'jonas')];
  [copies, [...copies].reverse()].forEach((events) => (
    assert.deepEqual(look({ events, household, now: at(DAY, '07:00') }).text, ['> 15:10 Jonas: ICE 905 nach Berlin / Fällt aus'])));
});

test('two journeys at the same time stay two', () => {
  assert.deepEqual(journeysOf([
    timed(DAY, '15:10', '16:45', 'Jonas EW 254 HAM - VIE', 'family'), timed(DAY, '15:10', '16:45', 'Lena Flug', 'family'),
  ]), ['Jonas EW 254', 'Lena Lena Flug'], 'nobody said that Lena is on the same flight');
  assert.deepEqual(journeysOf([
    timed(DAY, '15:10', '16:45', 'EW 254 HAM - VIE', 'jonas'), timed(DAY, '15:10', '16:45', 'LH 11 HAM - FRA', 'lena'),
  ]), ['Jonas EW 254', 'Lena LH 11']);
  assert.equal(journeysOf([
    timed(DAY, '15:10', '16:45', 'EW 254 HAM - VIE', 'jonas'), timed(DAY, '15:10', '17:45', 'Zahnarzt', 'lena'),
  ]).length, 2);
});

// ---- what a live source says ----

const TRAIN = timed(DAY, '12:00', '14:00', 'ICE 905 Hamburg - Berlin', 'jonas');
const RETURN = timed(DAY, '12:00', '14:00', 'ICE 802 Berlin - Hamburg', 'jonas');
const FLIGHT = timed(DAY, '12:00', '14:00', 'LH 400 FRA - JFK', 'jonas');
const said = (event, time, value, more = {}) => {
  const now = at(DAY, time);
  const [number] = /[A-Z]+ \d+/.exec(event.title);
  const key = `${event === FLIGHT ? 'flight' : 'train'}:${number}:${DAY}`;
  return look({ events: [event], household, now, seen: { [key]: { status: 'live', observedAt: now, ...more, value } }, locale: more.locale }).text[0];
};

test('a delay is said from three minutes on, for a flight from fifteen', () => {
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 25 }), '> 12:00 Jonas: ICE 905 nach Berlin / 12:25 statt 12:00');
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 25 }, { approximate: true }), '> 12:00 Jonas: ICE 905 nach Berlin / Etwa 12:25 statt 12:00');
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 2 }), '> 12:00 Jonas: ICE 905 nach Berlin / Pünktlich');
  assert.equal(said(FLIGHT, '11:00', { delayMinutes: 10 }), '> 12:00 Jonas: LH 400 nach New York / Pünktlich');
  assert.equal(said(FLIGHT, '11:00', { delayMinutes: 20 }), '> 12:00 Jonas: LH 400 nach New York / 12:20 statt 12:00');
});

test('"on time" needs a sure source, a fresh value and a departure within two hours', () => {
  const plain = /ICE 905 nach Berlin$/;
  assert.match(said(TRAIN, '11:00', { delayMinutes: 0 }, { approximate: true }), plain);
  assert.match(said(TRAIN, '09:30', { delayMinutes: 0 }), plain);
  assert.match(said(TRAIN, '11:00', { delayMinutes: 0 }, { observedAt: at(DAY, '10:25') }), plain);
  assert.match(said(TRAIN, '11:00', {}), plain, 'a source that says nothing about the delay');
  assert.match(said(TRAIN, '11:00', { delayMinutes: 0 }, { status: 'scheduled' }), plain);
  assert.equal(said(FLIGHT, '11:00', { delayMinutes: -20 }), '> 12:00 Jonas: LH 400 nach New York');
});

test('the platform appears an hour before the departure', () => {
  assert.equal(said(TRAIN, '10:55', { platform: '8' }), '> 12:00 Jonas: ICE 905 nach Berlin');
  assert.equal(said(TRAIN, '11:00', { platform: '8' }), '> 12:00 Jonas: ICE 905 nach Berlin / Gleis 8');
  assert.equal(said(TRAIN, '11:00', { platform: '8' }, { status: 'scheduled' }), '> 12:00 Jonas: ICE 905 nach Berlin / Gleis 8 laut Fahrplan');
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 5, platform: '9', platformChanged: true }), '> 12:00 Jonas: ICE 905 nach Berlin / 12:05 statt 12:00 · Neu: Gleis 9');
});

test('a cancelled train is said at once', () => {
  assert.equal(said(TRAIN, '07:00', { cancelled: true }), '> 12:00 Jonas: ICE 905 nach Berlin / Fällt aus');
  assert.equal(said(TRAIN, '07:00', { cancelled: true }, { locale: 'en' }), '> 12:00 Jonas: ICE 905 to Berlin / Cancelled');
});

test('a cancelled train stays cancelled when the answer is too old, until the source says otherwise', () => {
  const key = `train:ICE 905:${DAY}`;
  const later = (seen) => look({ events: [TRAIN], household, now: at(DAY, '11:30'), journeys: { [key]: { cancelled: true, late: 0 } }, seen: seen && { [key]: seen } }).text;
  assert.deepEqual(later(), ['> 12:00 Jonas: ICE 905 nach Berlin / Fällt aus']);
  assert.deepEqual(later({ status: 'scheduled', value: { platform: '8' } }), ['> 12:00 Jonas: ICE 905 nach Berlin / Fällt aus']);
  assert.deepEqual(later({ delayMinutes: 25 }), ['> 12:00 Jonas: ICE 905 nach Berlin / 12:25 statt 12:00']);
});

test('a value that is too old, or unknown, is not said', () => {
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 25 }, { validUntil: at(DAY, '10:59') }), '> 12:00 Jonas: ICE 905 nach Berlin');
  assert.equal(said(TRAIN, '11:00', { delayMinutes: 25 }, { status: 'unknown' }), '> 12:00 Jonas: ICE 905 nach Berlin');
});

test('a late train stays until it has left', () => {
  assert.equal(said(TRAIN, '12:10', { delayMinutes: 25 }), '> 12:00 Jonas: ICE 905 nach Berlin / 12:25 statt 12:00');
  assert.equal(said(TRAIN, '12:25', { delayMinutes: 25 }), undefined);
  assert.equal(said(TRAIN, '12:00', {}), undefined);
});

test('the way home counts with its arrival', () => {
  assert.equal(said(RETURN, '11:00', {}), '14:00 Jonas: ICE 802 aus Berlin kommt an');
  assert.equal(said(RETURN, '13:00', { arriveDelayMinutes: 25 }), '> 14:00 Jonas: ICE 802 aus Berlin kommt an / 14:25 statt 14:00');
  assert.equal(said(RETURN, '13:00', { delayMinutes: 25 }), '> 14:00 Jonas: ICE 802 aus Berlin kommt an / Etwa 14:25 statt 14:00', 'only the delay of the departure is known');
  assert.match(said(RETURN, '14:30', { arriveDelayMinutes: 25 }), /14:25/);
  assert.equal(said(RETURN, '14:36', { arriveDelayMinutes: 25 }), undefined);
});

test('a train home that is cancelled does not arrive', () => {
  assert.equal(said(RETURN, '11:00', { cancelled: true }), '> 14:00 Jonas: ICE 802 aus Berlin / Fällt aus');
});

test('"not cancelled" is not cancelled', () => {
  const text = (title) => said(timed(DAY, '12:00', '14:00', title, 'family'), '07:00', {});
  assert.doesNotMatch(text('ICE 905 nach Berlin nicht abgesagt'), /Fällt aus/);
  assert.doesNotMatch(text('ICE 905 nach Berlin entfällt nicht'), /Fällt aus/);
  assert.doesNotMatch(text('ICE 905 nach Berlin not cancelled'), /Fällt aus/);
});

test('from one station of the own town to another is no return', () => {
  const inTown = timed(DAY, '12:00', '12:15', 'ICE 905 Hamburg Hbf - Hamburg-Altona', 'jonas');
  assert.equal(said(inTown, '07:00', {}), '12:00 Jonas: ICE 905 nach Hamburg-Altona');
});

test('a cancelled journey in the title', () => {
  const cancelled = timed(DAY, '12:00', '14:00', 'ICE 905 nach Berlin fällt aus', 'jonas');
  assert.match(said(cancelled, '11:00', { delayMinutes: 0 }), /ICE 905 nach Berlin \/ Fällt aus$/);
});
