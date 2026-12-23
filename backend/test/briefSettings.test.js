const test = require('node:test');
const assert = require('node:assert/strict');

const { readSettings } = require('../src/brief/settings');
const { nextBirthdays } = require('../src/brief/birthdays');
const { normalizeConfig } = require('../src/settings/version1');
const { normalizeHousehold } = require('../src/config/household');
const { at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// The settings of the earlier brief that still mean something.

const DAY = '2026-03-17';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', family: 'Familie', birthdays: 'Geburtstage' });
const WEEKLY = { isRecurring: true, everyDays: 7 };

const settingsOf = ({ context = {}, moduleSettings, system, household = {}, calendarIds = [] }) => readSettings({
  config: normalizeConfig({ services: { context }, moduleSettings, system }), household: normalizeHousehold(household), calendarIds,
});
const cardWith = (context, events, time = '07:00') => {
  const { isOff, routineIsSingle } = settingsOf({ context });
  return look({ events, household: households.assigned, now: at(DAY, time), isOff, routineIsSingle }).text;
};
const off = (signal) => ({ signals: { [signal]: false } });

test('every switch takes its part from the card and nothing else', () => {
  const cinema = timed(DAY, '20:00', '22:00', 'Kino', 'lena');
  const bins = allDay(DAY, 1, 'Restmüll', 'family', WEEKLY);
  const train = timed(DAY, '14:00', '16:00', 'ICE 905 nach Berlin', 'jonas');
  const events = [cinema, bins, train];
  const [now, afternoon, evening] = cardWith({}, events);
  assert.match(now, /Restmüll/);
  assert.match(afternoon, /ICE 905/);
  assert.match(evening, /Kino/);
  assert.deepEqual(cardWith(off('household'), events), [afternoon, evening]);
  assert.deepEqual(cardWith(off('travel'), events), [now, evening]);
  assert.deepEqual(cardWith(off('highlights'), events), [now, afternoon]);
  const craftsman = timed(DAY, '09:00', '12:00', 'Handwerker', 'family');
  assert.deepEqual(cardWith(off('highlights'), [craftsman]), cardWith({}, [craftsman]), 'somebody has to be at home until 12:00');
  assert.deepEqual(cardWith({ signals: { commute: false, visitors: false } }, events), [now, afternoon, evening], 'the old brief guessed these');
});

test('a switch also counts for the note and for the next entry', () => {
  const birthday = allDay(DAY, 1, 'Oma Renate', 'family', { ...WEEKLY, title: 'Renate Geburtstag', everyDays: 365 });
  assert.match(cardWith({}, [birthday]).join(), /Renate/);
  assert.deepEqual(cardWith(off('birthdays'), [birthday]), []);
  const next = timed('2026-03-19', '20:00', '22:00', 'Kino', 'lena');
  assert.match(cardWith({}, [next]).join(), /Kino/);
  assert.deepEqual(cardWith(off('nextEvent'), [next]), []);
});

test('a hidden journey still says who cannot pick up the children', () => {
  const events = [
    timed(DAY, '14:00', '18:00', 'ICE 905 nach Berlin', 'jonas'), timed(DAY, '15:00', '18:00', 'Teamtag', 'lena'), timed(DAY, '16:00', '16:15', 'Ben abholen', 'family', WEEKLY),
  ];
  assert.match(cardWith(off('travel'), events).join('\n'), /Ben abholen .*Jonas/);
});

test('with "hide routine" switched off, what repeats every week counts like everything else', () => {
  const choir = timed(DAY, '19:00', '20:30', 'Chor', 'lena', WEEKLY);
  assert.deepEqual(cardWith({}, [choir]), []);
  assert.deepEqual(cardWith({ suppressRoutineRecurringEvents: false }, [choir]), ['19:00 Lena: Chor']);
});

test('calendars that were left out of the old brief stay out until the table of the calendars is saved', () => {
  const rolesWith = (context, household) => settingsOf({ context, household, calendarIds: ['a', 'b'] }).household.calendarRoles;
  const ignored = { role: 'ignore', info: null, work: false };
  assert.deepEqual(rolesWith({}), {});
  assert.deepEqual(rolesWith({ briefCalendarMode: 'exclude_selected', briefExcludedCalendarIds: ['b', 'gone'] }), { b: ignored });
  assert.deepEqual(rolesWith({ briefCalendarMode: 'include_selected', briefIncludedCalendarIds: ['b'] }), { a: ignored });
  const saved = { a: { role: 'shared', info: null, work: false } };
  assert.deepEqual(rolesWith({ briefCalendarMode: 'exclude_selected', briefExcludedCalendarIds: ['a', 'b'] }, { calendarRoles: saved }), saved);
});

test('the number of lines and the language', () => {
  const lines = (maxItems) => settingsOf({ moduleSettings: { daily_brief: { maxItems } } }).maxLines;
  assert.deepEqual([undefined, 2, 5, 0, 'many'].map(lines), [3, 2, 3, 3, 3]);
  assert.deepEqual(['de', 'de-AT', 'en', 'fr', ''].map((displayLocale) => settingsOf({ system: { displayLocale } }).locale), ['de', 'de', 'en', 'en', 'en']);
});

// ---- the birthdays of the household ----

const birthdaysOn = (day, members, time = '12:00') => nextBirthdays(normalizeHousehold({ members }), { now: at(day, time), timeZone: 'Europe/Berlin' });

test('the display gets the next birthday of everybody it may name, the nearest first', () => {
  const jonas = { name: 'Jonas', birthdate: '1984-03-22' };
  const lena = { name: 'Lena', nickname: 'Leni, Lenchen', birthdate: '1986-03-18', allowAgeReveal: true };
  const mia = { name: 'Mia', birthdate: '2017-03-16', allowAgeReveal: true };
  assert.deepEqual(birthdaysOn(DAY, [mia, jonas, lena]), [
    { name: 'Leni', day: '2026-03-18', turning: 40 },
    { name: 'Jonas', day: '2026-03-22', turning: null },
    { name: 'Mia', day: '2027-03-16', turning: 10 },
  ]);
  assert.deepEqual(birthdaysOn('2026-03-18', [lena], '00:05').map(({ day }) => day), ['2026-03-18'], 'from midnight on');
  assert.deepEqual(birthdaysOn('2026-03-18', [lena], '23:55').map(({ day }) => day), ['2026-03-18'], 'to midnight');
  assert.deepEqual(birthdaysOn(DAY, [{ ...lena, shareInBrief: false }, { name: '', birthdate: '1986-03-18' }]), []);
  for (const birthdate of ['in March', '', '1986-13-01', '1986-00-10', '1986-03-32', '18.03.1986']) assert.deepEqual(birthdaysOn(DAY, [{ name: 'Lena', birthdate }]), [], birthdate);
});

test('the mirror congratulates with the name that it prints everywhere: the first nickname, or the first name', () => {
  const names = birthdaysOn(DAY, [{ name: 'Mia Beispiel', birthdate: '2018-03-19' }, { name: 'Jonas Beispiel', nickname: 'Joni, Jo', birthdate: '2018-03-20' }]).map(({ name }) => name);
  assert.deepEqual(names, ['Mia', 'Joni']);
});

test('birthdays on one day, at the turn of the year, on 29 February, and of a child that is not born yet', () => {
  const next = (day, ...birthdates) => birthdaysOn(day, birthdates.map((birthdate, index) => ({ name: `P${index}`, birthdate, allowAgeReveal: true })))
    .map(({ name, day: when, turning }) => [name, when, turning]);
  assert.deepEqual(next(DAY, '1984-03-18', '2017-03-18'), [['P0', '2026-03-18', 42], ['P1', '2026-03-18', 9]], 'in the order of the household');
  assert.deepEqual(next('2026-12-30', '1986-01-02', '1990-12-31'), [['P1', '2026-12-31', 36], ['P0', '2027-01-02', 41]]);
  assert.deepEqual(next('2026-02-28', '1996-02-29'), [['P0', '2026-03-01', 30]]);
  assert.deepEqual(next('2028-02-28', '1996-02-29'), [['P0', '2028-02-29', 32]]);
  assert.deepEqual(next(DAY, '2026-06-01'), [['P0', '2026-06-01', null]]);
});

test('the number of lines is a setting of the brief, and until version 1 it was one of its part on the mirror', () => {
  const linesOf = (maxLines, maxItems) => settingsOf({ context: { ...(maxLines && { maxLines }) }, moduleSettings: { daily_brief: { ...(maxItems && { maxItems }) } } }).maxLines;
  assert.deepEqual([linesOf(1), linesOf(undefined, 2), linesOf(1, 3), linesOf(9), linesOf()], [1, 2, 1, 3, 3]);
});
