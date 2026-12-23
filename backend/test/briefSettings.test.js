const test = require('node:test');
const assert = require('node:assert/strict');

const { readSettings } = require('../src/brief/settings');
const { buildBirthdayContext } = require('../src/brief/birthdays');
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

test('the number of lines, the language and the days ahead of a birthday', () => {
  const lines = (maxItems) => settingsOf({ moduleSettings: { daily_brief: { maxItems } } }).maxLines;
  assert.deepEqual([undefined, 2, 5, 0, 'many'].map(lines), [3, 2, 3, 3, 3]);
  assert.deepEqual(['de', 'de-AT', 'en', 'fr', ''].map((displayLocale) => settingsOf({ system: { displayLocale } }).locale), ['de', 'de', 'en', 'en', 'en']);
  assert.equal(settingsOf({ context: { birthdayLookaheadDays: 3 } }).lookaheadDays, 3);
});

// ---- the birthday animation ----

const birthdayOn = (day, members, { lookaheadDays = 10, time = '12:00' } = {}) => buildBirthdayContext(
  normalizeHousehold({ members }), { now: at(day, time), timeZone: 'Europe/Berlin', lookaheadDays });

test('the animation gets the next birthday, as before', () => {
  const lena = { id: 'm2', name: 'Lena', nickname: 'Leni', birthdate: '1986-03-18', allowAgeReveal: true };
  const jonas = { id: 'm1', name: 'Jonas', birthdate: '1984-03-22' };
  assert.deepEqual(birthdayOn(DAY, [jonas, lena]), {
    memberId: 'm2', memberName: 'Leni', legalName: 'Lena', birthdate: '1986-03-18', nextOccurrence: '2026-03-17T23:00:00.000Z',
    daysUntil: 1, turning: 40, allowAgeReveal: true, isToday: false, isTomorrow: true,
  });
  assert.equal(birthdayOn(DAY, [{ ...lena, nickname: 'Leni, Lenchen' }]).memberName, 'Leni', 'the first of several nicknames');
  assert.equal(birthdayOn('2026-03-18', [jonas, lena], { time: '00:05' }).isToday, true, 'from midnight on');
  assert.equal(birthdayOn(DAY, [jonas], { lookaheadDays: 4 }), null);
  assert.equal(birthdayOn(DAY, [{ ...lena, shareInBrief: false }]), null);
  assert.equal(birthdayOn(DAY, [{ name: 'Lena', birthdate: 'in March' }, { name: 'Jonas' }]), null);
});

test('a birthday at the turn of the year and one on 29 February', () => {
  const next = (day, birthdate) => { const { daysUntil, turning } = birthdayOn(day, [{ name: 'Lena', birthdate }]); return [daysUntil, turning]; };
  assert.deepEqual(next('2026-12-30', '1986-01-02'), [3, 41]);
  assert.deepEqual(next('2026-02-28', '1996-02-29'), [1, 30]);
  assert.deepEqual(next('2028-02-28', '1996-02-29'), [1, 32]);
});

test('the number of lines is a setting of the brief, and until version 1 it was one of its part on the mirror', () => {
  const linesOf = (maxLines, maxItems) => settingsOf({ context: { ...(maxLines && { maxLines }) }, moduleSettings: { daily_brief: { ...(maxItems && { maxItems }) } } }).maxLines;
  assert.deepEqual([linesOf(1), linesOf(undefined, 2), linesOf(1, 3), linesOf(9), linesOf()], [1, 2, 1, 3, 3]);
});
