const test = require('node:test');
const assert = require('node:assert/strict');
const { at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// The line of the daily brief about what is high in the air. It is the dim note, so it takes no line from an event.

const DAY = '2026-06-18';
const { timed, allDay } = createCalendar({ lena: 'Lena' });
const UV = { what: 'uv', level: 'high', isHigh: true, value: 7, at: new Date(at(DAY, '13:00')).toISOString(), isNow: false };
const raised = (what, level = 'high') => ({ what, level, isHigh: level !== 'moderate' });
const said = ({ air, time = '07:00', events = [], locale }) => look({ events, household: households.assigned, now: at(DAY, time), air, locale }).text;

test('what is high stands in one note, and what is only moderate does not', () => {
  assert.deepEqual(said({ air: [raised('grass', 'very_high'), UV, raised('air', 'poor'), raised('birch', 'moderate')] }), ['~ Gräserpollen sehr hoch, UV 7 gegen 13:00, Luft schlecht']);
  assert.deepEqual(said({ air: [raised('grass'), UV], locale: 'en' }), ['~ Grass pollen high, UV 7 around 13:00']);
  assert.deepEqual(said({ air: [raised('grass', 'moderate')] }), []);
  assert.deepEqual(said({ air: ['alder', 'birch', 'grass', 'olive'].map((what) => raised(what)) }), ['~ Erlenpollen hoch, Birkenpollen hoch, Gräserpollen hoch']);
});

test('every kind has its word in both languages', () => {
  for (const locale of ['de', 'en']) {
    for (const what of ['alder', 'birch', 'grass', 'mugwort', 'ragweed', 'olive', 'air']) assert.doesNotMatch(said({ air: [raised(what, what === 'air' ? 'extremely_poor' : 'high')], locale })[0], /undefined/);
  }
});

test('in the evening it is over', () => {
  assert.deepEqual(said({ air: [raised('grass')], time: '16:59' }).length, 1);
  assert.deepEqual(said({ air: [raised('grass')], time: '17:00' }), []);
});

test('it goes behind every other note, and does not hide the next event', () => {
  const next = timed('2026-06-20', '10:00', '11:00', 'Zahnarzt', 'lena');
  assert.deepEqual(said({ air: [raised('grass')], events: [next] }), ['Samstag 10:00 Lena: Zahnarzt', '~ Gräserpollen hoch']);
  const holiday = allDay(DAY, 1, 'Fronleichnam', 'feiertage');
  const { text } = look({ events: [holiday], household: { ...households.assigned, calendarRoles: { ...households.assigned.calendarRoles, feiertage: { role: 'info', info: 'holidays' } } }, now: at(DAY, '07:00'), air: [raised('grass')] });
  assert.deepEqual(text, ['~ Heute: Fronleichnam']);
});
