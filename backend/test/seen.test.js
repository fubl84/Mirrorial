const test = require('node:test');
const assert = require('node:assert/strict');

const { updateJourneys, updateSeen } = require('../src/brief/seen');
const { workDays } = require('../src/brief/spans');
const { HOUR, at, createCalendar, look } = require('./briefCorpus/helper');
const { day, household: teacherHousehold, lessons, moment } = require('./briefCorpus/patterns');
const { households } = require('./briefCorpus/scenarios');

const DAY = '2026-03-19';
const { allDay, timed } = createCalendar({ mia: 'Mia', family: 'Familie' });
const NOON = at(DAY, '12:00');

// Reads the calendar several times, five minutes apart, through a file on disk as the service does.
const readAll = (reads, first = NOON) => reads.reduce(({ seen }, events, index) => (
  updateSeen(JSON.parse(JSON.stringify(seen)), events, [], first + index * 5 * 60000)), { seen: {} });
const movedFrom = (reads) => [...readAll(reads).moved].map(([id, { from }]) => `${id} from ${new Date(from).toISOString().slice(5, 16)}`);

const flute = (time, more = {}) => timed(DAY, time, '18:00', 'Flöte', 'mia', { id: 'flute', ...more });

test('an entry has moved after two reads with the same new start', () => {
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')]]), []);
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')], [flute('16:30')]]), ['flute from 03-19T14:00']);
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')], [flute('17:00')]]), []);
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')], [flute('15:00')], [flute('16:30')]]), [], 'the calendar cannot decide');
});

test('it stays moved, and a second move starts from the last start that counted', () => {
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')], [flute('16:30')], [flute('16:30')]]), ['flute from 03-19T14:00']);
  assert.deepEqual(movedFrom([[flute('15:00')], [flute('16:30')], [flute('16:30')], [flute('17:00')], [flute('17:00')]]), ['flute from 03-19T15:30']);
});

test('an entry of a series is found again by its day when the feed gives it a new id', () => {
  const inSeries = (time) => [flute(time, { id: `uid:${time}`, isRecurring: true, recurringEventId: 'uid' })];
  assert.deepEqual(movedFrom([inSeries('15:00'), inSeries('16:30'), inSeries('16:30')]), ['uid:16:30 from 03-19T14:00']);
  const twice = (time) => [...inSeries(time), flute('10:00', { id: 'uid:10:00', isRecurring: true, recurringEventId: 'uid' })];
  assert.deepEqual(movedFrom([twice('15:00'), twice('16:30'), twice('16:30')]), [], 'two lessons on one day cannot be told apart');
});

test('an entry that vanished says nothing, and is still known when it comes back', () => {
  assert.deepEqual(movedFrom([[flute('15:00')], [], [], []]), []);
  assert.deepEqual(movedFrom([[flute('15:00')], [], [flute('15:00')]]), []);
});

test('all-day entries do not move', () => {
  assert.deepEqual(movedFrom([[allDay(DAY, 1, 'Zoo', 'family', { id: 'zoo' })], [allDay('2026-03-20', 1, 'Zoo', 'family', { id: 'zoo' })], [allDay('2026-03-20', 1, 'Zoo', 'family', { id: 'zoo' })]]), []);
});

test('what was not read for two weeks is forgotten', () => {
  const { seen } = readAll([[flute('15:00')]]);
  const later = NOON + 15 * 24 * HOUR;
  assert.deepEqual(updateSeen(seen, [], [], later).seen.starts, {});
});

test('the mirror says the new time, with the day when it was another one', () => {
  const lineFor = (from) => look({ events: [flute('16:30')], household: households.assigned, now: NOON, moved: new Map([['flute', { from }]]) }).text;
  assert.deepEqual(lineFor(at(DAY, '15:00')), ['16:30 Mia: Flöte / Neu: 16:30 statt 15:00']);
  assert.deepEqual(lineFor(at('2026-03-21', '15:00')), ['16:30 Mia: Flöte / Neu: 16:30 statt Samstag 15:00']);
  assert.deepEqual(lineFor(at('2026-03-12', '15:00')), ['16:30 Mia: Flöte / Neu: 16:30 statt 12. März 15:00']);
});

test('the end of a working day is kept for the week after', () => {
  const read = (time, seen = {}) => {
    const now = Date.parse(moment(0, time));
    const { entries } = look({ events: lessons, household: teacherHousehold, now });
    return updateSeen(seen, lessons, workDays(entries, [day(0)]), now).seen;
  };
  const morning = read('07:00');
  assert.deepEqual(morning.workDayEnds, { [`m1|${day(0)}`]: Date.parse(moment(0, '16:00')) });

  const cancelled = updateSeen(morning, [], [], Date.parse(moment(0, '08:00'))).seen;
  assert.deepEqual(cancelled.workDayEnds, {}, 'a day that is still to come may vanish');
  const evening = updateSeen(morning, [], [], Date.parse(moment(0, '20:00'))).seen;
  assert.deepEqual(Object.keys(evening.workDayEnds), [`m1|${day(0)}`], 'a day that is over stays');

  const nextWeek = lessons.filter(({ start }) => start.startsWith(day(7)));
  const shorter = nextWeek.slice(0, 4);
  const { text } = look({ events: shorter, household: teacherHousehold, now: Date.parse(moment(7, '07:00')), lastWeek: evening.workDayEnds });
  assert.deepEqual(text, ['09:15 Jonas: Arbeit bis 13:45 / Letzte Woche bis 16:00']);
});

test('what a source said about a journey is kept until the trip is over', () => {
  const train = timed(DAY, '14:00', '16:00', 'ICE 905 Hamburg - Berlin', 'mia');
  const { entries } = look({ events: [train], household: households.assigned, now: NOON });
  const key = `train:ICE 905:${DAY}`;
  const say = (known, value, now = NOON, status = 'live') => updateJourneys(known, entries, value ? { [key]: { status, value } } : {}, now);
  const kept = (known) => Object.entries(known).map(([about, { cancelled, late }]) => [about, cancelled, late]);

  const late = say({}, { delayMinutes: 25 });
  assert.deepEqual(kept(late), [[key, false, 25]]);
  assert.deepEqual(kept(say(late, null)), [[key, false, 25]], 'the source is silent');
  assert.deepEqual(kept(say(late, { delayMinutes: 25, arriveDelayMinutes: 5 })), [[key, false, 5]], 'it made up for it');
  const cancelled = say(late, { cancelled: true });
  assert.deepEqual(kept(say(cancelled, {}, NOON, 'scheduled')), [[key, true, 25]], 'the timetable knows nothing about it');
  assert.deepEqual(kept(say(cancelled, { delayMinutes: 0 })), [[key, false, 0]], 'it runs after all');
  assert.deepEqual(say(cancelled, null, NOON + 32 * 24 * HOUR), {});
});
