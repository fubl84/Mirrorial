const test = require('node:test');
const assert = require('node:assert/strict');

const { homeCitiesOf } = require('../src/brief/spans');
const { answer, words } = require('./briefCorpus/attacks');
const { at, createCalendar, look } = require('./briefCorpus/helper');
const { day, household: teacherHousehold, lessons, moment, series, timed: teach } = require('./briefCorpus/patterns');
const { households } = require('./briefCorpus/scenarios');

const { allDay, timed } = createCalendar({ jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', family: 'Familie' });
const household = households.assigned;
const textAt = (events, dayKey, time, options = {}) => look({ events, household, now: at(dayKey, time), ...options }).text;
// What a live source said last about these journeys, some time ago.
const wereCancelled = (...keys) => ({ journeys: Object.fromEntries(keys.map((key) => [key, { cancelled: true, late: 0 }])) });

// ---- away ----

const AHRENSBURG = { ...household, home: { label: 'Zuhause', location: { name: 'Ahrensburg', admin1: 'Schleswig-Holstein', latitude: 53.67, longitude: 10.23, timezone: 'Europe/Berlin' } } };

test('a family in Ahrensburg comes home by flying to Hamburg', () => {
  const events = [
    timed('2026-03-16', '10:00', '11:15', 'LH 2070 HAM - MUC', 'jonas'), timed('2026-03-18', '19:00', '20:15', 'LH 2091 MUC - HAM', 'jonas'),
  ];
  assert.deepEqual(textAt(events, '2026-03-17', '09:00', { household: AHRENSBURG }), ['~ Jonas ist in München, zurück morgen 20:15']);
  assert.deepEqual(textAt(events, '2026-03-18', '07:00', { household: AHRENSBURG }), ['20:15 Jonas: LH 2091 aus München kommt an']);
});

test('the airports around home are near it, and a train from the own town to them leaves home', () => {
  const { town, near } = homeCitiesOf(AHRENSBURG.home);
  assert.ok(town.includes('Ahrensburg'));
  ['train', 'flight'].forEach((mode) => {
    assert.ok(near[mode].includes('Hamburg'));
    assert.ok(!near[mode].includes('Berlin'));
  });
  assert.deepEqual(textAt([timed('2026-03-16', '10:00', '10:20', 'RE 8 Ahrensburg - Hamburg', 'jonas')], '2026-03-16', '07:00', { household: AHRENSBURG }), ['10:00 Jonas: RE 8 nach Hamburg']);
});

test('a city 57 km away is home after a flight, but not after a train', () => {
  const at7 = (title, options) => textAt([timed('2026-03-16', '10:00', '12:00', title, 'jonas')], '2026-03-16', '07:00', options);
  assert.deepEqual(at7('LH 2091 MUC - LBC'), ['12:00 Jonas: LH 2091 aus München kommt an']);
  assert.deepEqual(at7('ICE 802 München - Lübeck'), ['10:00 Jonas: ICE 802 nach Lübeck']);
  assert.deepEqual(at7('ICE 802 München - Lübeck', { household: AHRENSBURG }), ['12:00 Jonas: ICE 802 aus München kommt an'], 'from Ahrensburg it is 36 km');
});

test('away needs a way there and a way back', () => {
  const there = timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas');
  assert.deepEqual(textAt([there], '2026-03-17', '09:00'), []);
  assert.deepEqual(textAt([timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')], '2026-03-17', '09:00'), ['~ Morgen 19:26 · Jonas: ICE 802 aus Berlin kommt an']);
});

test('nobody is anywhere while still on the way', () => {
  const events = [timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')];
  assert.deepEqual(textAt(events, '2026-03-16', '09:00'), ['~ Mittwoch 19:26 · Jonas: ICE 802 aus Berlin kommt an']);
  assert.deepEqual(textAt(events, '2026-03-16', '10:30'), ['~ Jonas ist in Berlin, zurück Mittwoch 19:26']);
  assert.deepEqual(textAt(events, '2026-03-18', '18:00'), ['> 19:26 Jonas: ICE 802 aus Berlin kommt an']);
});

test('a late train that no source talks about any more has not arrived at the planned time', () => {
  const events = [timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')];
  const journeys = { 'train:ICE 905:2026-03-16': { cancelled: false, late: 40 } };
  assert.doesNotMatch(textAt(events, '2026-03-16', '10:30', { journeys }).join(), /ist in/);
  assert.deepEqual(textAt(events, '2026-03-16', '11:05', { journeys }), ['~ Jonas ist in Berlin, zurück Mittwoch 19:26']);
});

test('while nobody knows where home is, nobody is said to be away', () => {
  const events = [timed('2026-03-15', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas'), timed('2026-03-18', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas')];
  const { text } = look({ events, household: { ...household, home: { label: 'Zuhause' } }, now: at('2026-03-17', '12:00') });
  assert.doesNotMatch(text.join(), /ist in/);
});

test('connecting journeys are one trip', () => {
  const events = [
    timed('2026-03-16', '06:00', '09:40', 'ICE 1 Hamburg - Frankfurt', 'lena'), timed('2026-03-16', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'),
    timed('2026-03-19', '20:55', '23:30', 'LH 401 JFK - FRA', 'lena'), timed('2026-03-20', '08:00', '11:40', 'ICE 2 Frankfurt - Hamburg', 'lena'),
  ];
  assert.deepEqual(textAt(events, '2026-03-18', '12:00'), ['~ Lena ist in New York, zurück Freitag 11:40, dort ist es 07:00']);
  assert.doesNotMatch(textAt(events, '2026-03-16', '10:00').join(), /ist in/, 'between the train and the flight');
});

test('without a journey that ends at home only the day is known', () => {
  const events = [timed('2026-03-16', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'), timed('2026-03-19', '20:55', '23:30', 'LH 401 JFK - FRA', 'lena')];
  assert.deepEqual(textAt(events, '2026-03-17', '12:00'), ['~ Lena ist in New York, zurück Donnerstag, dort ist es 07:00']);
});

test('a way back that is missing in the calendar is not made up from another journey', () => {
  const there = timed('2026-03-10', '10:00', '11:30', 'EW 254 HAM - VIE', 'jonas');
  const fromBerlin = timed('2026-03-20', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas');
  assert.doesNotMatch(textAt([there, fromBerlin], '2026-03-16', '07:00').join(), /ist in/, 'nobody comes home from Vienna by leaving Berlin');
  const toBerlin = timed('2026-03-18', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas');
  const cinema = timed('2026-03-16', '18:00', '19:00', 'Kino', 'jonas');
  assert.deepEqual(textAt([there, toBerlin, fromBerlin, cinema], '2026-03-16', '07:00'), ['18:00 Jonas: Kino'], 'who leaves from home was at home');
  assert.deepEqual(textAt([there, toBerlin, fromBerlin], '2026-03-19', '12:00'), ['~ Jonas ist in Berlin, zurück morgen 19:26']);
});

test('a later journey home is not the end of a trip that is over', () => {
  const events = [
    timed('2026-03-10', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'), timed('2026-03-13', '20:55', '23:30', 'LH 401 JFK - FRA', 'lena'),
    timed('2026-03-30', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'lena'), timed('2026-03-16', '18:00', '19:00', 'Kino', 'lena'),
  ];
  assert.deepEqual(textAt(events, '2026-03-12', '12:00'), ['~ Lena ist in New York, zurück morgen, dort ist es 07:00']);
  assert.deepEqual(textAt(events, '2026-03-16', '07:00'), ['18:00 Lena: Kino']);
});

test('the last leg home follows within two days', () => {
  const trip = [timed('2026-03-10', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'), timed('2026-03-13', '20:55', '23:30', 'LH 401 JFK - FRA', 'lena')];
  const home = (day) => textAt([...trip, timed(day, '08:00', '11:40', 'ICE 2 Frankfurt - Hamburg', 'lena')], '2026-03-12', '12:00')[0];
  assert.match(home('2026-03-15'), /zurück Sonntag 11:40/);
  assert.match(home('2026-03-27'), /zurück morgen,/, 'that is another journey');
});

test('the same city in both languages is one city', () => {
  const events = [timed('2026-03-16', '10:00', '11:30', 'EW 254 HAM - VIE', 'jonas'), timed('2026-03-18', '19:00', '20:30', 'Flight EW 257 from Vienna to Hamburg', 'jonas')];
  assert.deepEqual(textAt(events, '2026-03-17', '12:00'), ['~ Jonas ist in Wien, zurück morgen 20:30']);
});

test('who took a train that was cancelled is not at its destination', () => {
  const [there, back] = [timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')];
  const claimed = (events, options, time = '10:30') => /ist in \w+/.exec(textAt(events, '2026-03-16', time, options).join())?.[0] ?? null;
  assert.equal(claimed([there, back], {}), 'ist in Berlin');
  assert.equal(claimed([there, back], { seen: { 'train:ICE 905:2026-03-16': { cancelled: true } } }), null);
  assert.equal(claimed([there, back], wereCancelled('train:ICE 905:2026-03-16'), '20:00'), null, 'also when the answer of the source is too old');
  assert.equal(claimed([there, back], { ...wereCancelled('train:ICE 905:2026-03-16'), seen: { 'train:ICE 905:2026-03-16': { delayMinutes: 0 } } }), 'ist in Berlin', 'the newest answer says that it runs');
  assert.equal(claimed([there, back], wereCancelled('train:ICE 802:2026-03-18')), null, 'nobody knows how long');
  assert.equal(claimed([there, back], wereCancelled('train:ICE 903:2026-03-16', 'train:ICE 905:2026-03-15')), 'ist in Berlin', 'another train, or the same one on another day');
  const copy = timed('2026-03-16', '08:36', '10:24', 'Zug nach Berlin', 'jonas');
  assert.equal(claimed([copy, there, back], wereCancelled('train:ICE 905:2026-03-16')), null, 'the fact holds for every copy of the journey');
});

test('another train after a cancelled one makes the trip known again', () => {
  const booked = timed('2026-03-16', '06:36', '08:24', 'ICE 903 Hamburg - Berlin', 'jonas');
  const taken = timed('2026-03-16', '08:36', '10:24', 'ICE 905 nach Berlin', 'jonas');
  const [cancelled, back] = [timed('2026-03-18', '15:38', '17:26', 'ICE 800 Berlin - Hamburg', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')];
  assert.deepEqual(textAt([booked, taken, cancelled, back], '2026-03-17', '12:00', wereCancelled('train:ICE 903:2026-03-16', 'train:ICE 800:2026-03-18')), ['~ Jonas ist in Berlin, zurück morgen 19:26']);
  const spare = timed('2026-03-16', '10:36', '12:24', 'ICE 907 Hamburg - Berlin', 'jonas');
  assert.deepEqual(textAt([booked, spare, back], '2026-03-17', '12:00', wereCancelled('train:ICE 907:2026-03-16')), ['~ Jonas ist in Berlin, zurück morgen 19:26'], 'the one before had gone');
});

test('nobody goes on from a place they never reached', () => {
  const toFrankfurt = timed('2026-03-16', '06:00', '09:40', 'ICE 1 Hamburg - Frankfurt', 'lena');
  const toNewYork = timed('2026-03-16', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena');
  const back = timed('2026-03-19', '20:55', '23:30', 'LH 401 JFK - FRA', 'lena');
  const home = timed('2026-03-20', '08:00', '11:40', 'ICE 2 Frankfurt - Hamburg', 'lena');
  const said = (day, time) => textAt([toFrankfurt, toNewYork, back, home], day, time, wereCancelled('flight:LH 400:2026-03-16')).join();
  assert.doesNotMatch(said('2026-03-17', '12:00'), /ist in/);
  assert.doesNotMatch(said('2026-03-20', '07:00'), /ist in/);
  const byName = [timed('2026-03-16', '06:00', '09:40', 'ICE 1 nach Frankfurt', 'lena'), timed('2026-03-16', '10:55', '18:45', 'Flug LH 400 nach New York', 'lena'), timed('2026-03-19', '20:55', '23:30', 'Flug LH 401 nach Hamburg', 'lena')];
  assert.match(textAt(byName, '2026-03-17', '12:00').join(), /ist in New York/);
  assert.doesNotMatch(textAt(byName, '2026-03-17', '12:00', wereCancelled('train:ICE 1:2026-03-16')).join(), /ist in/, 'also when the titles name only the destination');
  const round = [timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'lena'), timed('2026-03-17', '08:00', '12:00', 'ICE 503 Berlin - München', 'lena'),
    timed('2026-03-18', '08:00', '12:00', 'RJX 63 München - Wien', 'lena'), timed('2026-03-20', '19:00', '20:30', 'EW 257 VIE - HAM', 'lena')];
  assert.match(textAt(round, '2026-03-19', '12:00').join(), /ist in Wien/);
  assert.doesNotMatch(textAt(round, '2026-03-19', '12:00', wereCancelled('train:ICE 905:2026-03-16')).join(), /ist in/, 'nor from the place after that');
  const next = [timed('2026-03-23', '10:00', '11:30', 'EW 254 HAM - VIE', 'lena'), timed('2026-03-25', '19:00', '20:30', 'EW 257 VIE - HAM', 'lena')];
  assert.deepEqual(textAt([toFrankfurt, back, home, ...next], '2026-03-24', '12:00', wereCancelled('train:ICE 2:2026-03-20')), ['~ Lena ist in Wien, zurück morgen 20:30'], 'who starts at home got there somehow');
});

test('whose way home was cancelled is not away until the next trip', () => {
  const events = [
    timed('2026-03-10', '08:36', '10:24', 'ICE 905 nach Berlin', 'jonas'), timed('2026-03-11', '17:38', '19:26', 'ICE 802 nach Hamburg', 'jonas'),
    timed('2026-03-16', '18:00', '19:00', 'Kino', 'jonas'),
    timed('2026-03-18', '08:36', '12:24', 'ICE 577 nach Stuttgart', 'jonas'), timed('2026-03-20', '17:38', '21:26', 'ICE 578 nach Hamburg', 'jonas'),
  ];
  const options = wereCancelled('train:ICE 802:2026-03-11');
  assert.deepEqual(textAt(events, '2026-03-16', '07:00', options), ['18:00 Jonas: Kino']);
  assert.deepEqual(textAt(events, '2026-03-19', '12:00', options), ['~ Jonas ist in Stuttgart, zurück morgen 21:26']);
});

test('with a delay somebody arrives later', () => {
  const events = [timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas')];
  const isThere = (time, value) => /ist in Berlin/.test(textAt(events, '2026-03-16', time, { seen: { 'train:ICE 905:2026-03-16': value } }).join());
  assert.equal(isThere('11:20', { arriveDelayMinutes: 60 }), false);
  assert.equal(isThere('11:24', { arriveDelayMinutes: 60 }), true);
  assert.equal(isThere('11:20', { delayMinutes: 60 }), false, 'only the delay of the departure is known');
  assert.equal(isThere('10:30', { delayMinutes: 60, arriveDelayMinutes: 5 }), true);
  assert.equal(isThere('10:20', { arriveDelayMinutes: -10 }), false, 'nobody is said to be there before the time in the calendar');
  const connected = [timed('2026-03-16', '06:00', '09:40', 'ICE 1 Hamburg - Frankfurt', 'lena'), timed('2026-03-16', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'), timed('2026-03-19', '20:55', '23:30', 'LH 401 JFK - HAM', 'lena')];
  assert.doesNotMatch(textAt(connected, '2026-03-16', '19:00', { seen: { 'flight:LH 400:2026-03-16': { arriveDelayMinutes: 60 } } }).join(), /ist in/);
  assert.equal(isThere('10:30', { status: 'scheduled', value: { delayMinutes: 60 } }), true, 'a plan is no delay');
});

test('what somebody does while away is no news at home', () => {
  const events = [
    timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas'),
    timed('2026-03-17', '19:00', '21:00', 'Abendessen Kunde', 'jonas'), timed('2026-03-17', '19:00', '21:00', 'Kino', 'lena'),
  ];
  assert.deepEqual(textAt(events, '2026-03-17', '12:00'), ['19:00 Lena: Kino', '~ Jonas ist in Berlin, zurück morgen 19:26']);
});

test('somebody who is away cannot collect a child', () => {
  const events = [
    timed('2026-03-16', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas'), timed('2026-03-18', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas'),
    timed('2026-03-17', '15:00', '18:00', 'Teamtag', 'lena'), timed('2026-03-17', '16:00', '16:15', 'Ben abholen', 'family', { isRecurring: true, everyDays: 7 }),
  ];
  assert.equal(textAt(events, '2026-03-17', '12:00')[0], '> 16:00 Ben abholen / Wer übernimmt? Jonas ist in Berlin · Lena: Teamtag bis 18:00');
});

test('a trip the user confirmed: on its first and last day nobody knows where the person is', () => {
  const trip = allDay('2026-03-17', 4, 'Dienstreise', 'lena');
  const answers = [answer(words('Dienstreise'), { journey: { to: 'New York', zone: 'America/New_York' } })];
  assert.deepEqual(textAt([trip], '2026-03-17', '07:00', { answers }), ['Heute Lena: Dienstreise bis Freitag']);
  assert.deepEqual(textAt([trip], '2026-03-18', '07:00', { answers }), ['~ Lena ist in New York, zurück Freitag, dort ist es 02:00']);
  assert.deepEqual(textAt([trip], '2026-03-20', '07:00', { answers }), []);
});

test('the zone at the destination is only worth a word when it differs', () => {
  const events = [timed('2026-03-16', '10:00', '11:30', 'EW 254 HAM - VIE', 'jonas'), timed('2026-03-18', '19:00', '20:30', 'EW 257 VIE - HAM', 'jonas')];
  assert.deepEqual(textAt(events, '2026-03-17', '12:00'), ['~ Jonas ist in Wien, zurück morgen 20:30']);
});

// ---- one working day, one line ----

const workday = (events, time, options = {}) => look({ events, household: teacherHousehold, now: Date.parse(moment(0, time)), ...options }).text;
const ofJonas = (from, to, title, more) => teach(0, from, to, title, 'arbeit', more);

test('fewer than three entries are no working day', () => {
  assert.deepEqual(workday([ofJonas('09:00', '10:00', 'Kurs A'), ofJonas('11:00', '12:00', 'Kurs B')], '07:00'), []);
  assert.deepEqual(workday([ofJonas('09:00', '10:00', 'Kurs A'), ofJonas('11:00', '12:00', 'Kurs B'), ofJonas('13:00', '14:00', 'Kurs C')], '07:00'), ['09:00 Jonas: Arbeit bis 14:00 / Heute mit Kurs C']);
});

test('a single entry at the end of the working day is a clause of its line', () => {
  const events = [...lessons, ...series(0, '18:30', '19:30', 'Kompositionskurs', 'arbeit', 14)];
  assert.deepEqual(workday(events, '07:00'), ['09:15 Jonas: Arbeit bis 19:30 / Heute mit Kompositionskurs']);
  assert.deepEqual(workday(events, '07:00', { locale: 'en' }), ['09:15 Jonas: work until 19:30 / Today with Kompositionskurs']);
  const eveningBefore = (locale) => look({ events, household: teacherHousehold, now: Date.parse(moment(-1, '19:00')), locale }).text;
  assert.deepEqual(eveningBefore('de'), ['Morgen 09:15 Jonas: Arbeit bis 19:30 / Mit Kompositionskurs']);
  assert.deepEqual(eveningBefore('en'), ['Tomorrow 09:15 Jonas: work until 19:30 / With Kompositionskurs']);
});

test('an entry without a title belongs to the working day, but is not named', () => {
  assert.deepEqual(workday([...lessons, ofJonas('16:00', '17:00', '(No title)')], '07:00'), ['09:15 Jonas: Arbeit bis 17:00']);
});

test('of several single entries only the last one is named', () => {
  assert.deepEqual(workday([...lessons, ofJonas('11:30', '12:15', 'Notenkonferenz'), ofJonas('16:00', '17:00', 'Kurs B')], '07:00'), ['09:15 Jonas: Arbeit bis 17:00 / Heute mit Kurs B']);
});

test('after the working day has begun, nothing of it is left on the card', () => {
  assert.deepEqual(workday([...lessons, ofJonas('16:00', '17:00', 'Kurs B')], '12:00'), []);
});

test('a clash and a journey still get their own line', () => {
  const dentist = teach(0, '16:30', '17:15', 'Zahnarzt Jonas', 'familie');
  assert.deepEqual(workday([...lessons, ofJonas('16:00', '17:00', 'Kurs B'), dentist], '07:00'), [
    '09:15 Jonas: Arbeit bis 17:00', '> 16:00 Jonas: Kurs B / Überschneidet sich mit Zahnarzt, 16:30 bis 17:15',
  ]);
  assert.deepEqual(workday([...lessons, teach(0, '15:30', '16:15', 'Zahnarzt Jonas', 'familie')], '07:00'), [
    '09:15 Jonas: Arbeit bis 16:00', '> 15:30 Jonas: Zahnarzt / Überschneidet sich mit Arbeit, 09:15 bis 16:00',
  ], 'no pupil is named');
  assert.deepEqual(workday([...lessons, ofJonas('18:00', '20:00', 'ICE 905 Hamburg - Berlin')], '07:00'), ['09:15 Jonas: Arbeit bis 16:00', '18:00 Jonas: ICE 905 nach Berlin']);
});

test('a lesson that is cancelled or moved stays inside the working day', () => {
  const moved = new Map([[lessons[1].id, { from: Date.parse(moment(0, '12:00')) }]]);
  assert.deepEqual(workday([...lessons, ofJonas('11:30', '12:15', 'Clara abgesagt')], '07:00', { moved }), ['09:15 Jonas: Arbeit bis 16:00']);
});

test('the usual end of last week is not said, another one is', () => {
  const lastWeek = (time) => ({ [`m1|${day(-7)}`]: Date.parse(moment(-7, time)) });
  assert.deepEqual(workday(lessons, '07:00', { lastWeek: lastWeek('16:15') }), ['09:15 Jonas: Arbeit bis 16:00']);
  assert.deepEqual(workday(lessons, '07:00', { lastWeek: lastWeek('17:00') }), ['09:15 Jonas: Arbeit bis 16:00 / Letzte Woche bis 17:00']);
});

test('things to take to work stand in the line of the working day', () => {
  assert.deepEqual(workday([...lessons, ofJonas('16:00', '17:00', 'Kurs B', { description: 'Mitbringen: Laptop' })], '07:00'), ['09:15 Jonas: Arbeit bis 17:00 / Heute mit Kurs B · Laptop mitnehmen']);
});

// ---- series of a calendar that does not say how often they repeat ----

test('dates a week apart are the weekly routine, dates of last month say nothing about tomorrow', () => {
  const physio = (...days) => days.map((dayKey) => timed(dayKey, '16:00', '16:30', 'Physio', 'lena', { isRecurring: true, recurringEventId: 'physio' }));
  assert.deepEqual(textAt(physio('2026-03-17', '2026-03-24'), '2026-03-17', '07:00'), []);
  assert.deepEqual(textAt(physio('2026-03-17', '2026-04-14'), '2026-03-17', '07:00'), ['16:00 Lena: Physio']);
  assert.deepEqual(textAt(physio('2026-02-24', '2026-02-26', '2026-03-03', '2026-03-17'), '2026-03-17', '07:00'), ['16:00 Lena: Physio']);
});
