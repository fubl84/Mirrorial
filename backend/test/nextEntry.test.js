const test = require('node:test');
const assert = require('node:assert/strict');

const { at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// The next entry on a card that has nothing else to say.

const MONDAY = '2026-03-16';
const TUESDAY = '2026-03-17';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', family: 'Familie', birthdays: 'Geburtstage' });
const lookAt = (events, options = {}) => look({ events, household: households.assigned, now: at(MONDAY, '13:00'), ...options });
const party = (more) => timed(TUESDAY, '15:00', '17:00', 'Sommerfest', 'family', { location: 'Stadtpark', ...more });

test('the next entry is a line with its day and time where every line has them', () => {
  const [line, ...others] = lookAt([party()]).card.lines;
  assert.deepEqual([line.when, line.main, line.detail, line.tone], [{ day: 'Morgen', time: '15:00' }, 'Sommerfest', [], 'normal']);
  assert.deepEqual(others, []);
  assert.equal(line.until, new Date(at(TUESDAY, '15:00')).toISOString());
  assert.deepEqual(lookAt([party()], { locale: 'en' }).card.lines[0].when, { day: 'Tomorrow', time: '15:00' });
  assert.deepEqual(lookAt([allDay('2026-03-19', 1, 'Wandertag', 'family')]).card.lines[0].when, { day: 'Donnerstag', time: '' });
});

test('it says what is known days before', () => {
  assert.deepEqual(lookAt([party({ description: 'Mitbringen: Salat' })]).text, ['Morgen 15:00 Sommerfest / Salat mitnehmen']);
  const event = party();
  assert.deepEqual(lookAt([event], { readings: new Map([[event.id, { meet: '14:45' }]]) }).text, ['Morgen 15:00 Sommerfest / Treffen um 14:45']);
  assert.deepEqual(lookAt([event], { moved: new Map([[event.id, { from: at(TUESDAY, '14:00') }]]) }).text, ['Morgen 15:00 Sommerfest / Neu: 15:00 statt 14:00']);
});

test('it is no time yet to say when to leave', () => {
  assert.deepEqual(lookAt([party()], { routes: { Stadtpark: { minutes: 20 } } }).text, ['Morgen 15:00 Sommerfest']);
});

test('a line or another note goes first', () => {
  assert.deepEqual(lookAt([party(), timed(MONDAY, '20:00', '21:00', 'Kino', 'lena')]).text, ['20:00 Lena: Kino']);
  assert.deepEqual(lookAt([party(), allDay(MONDAY, 1, 'Tante Rosi', 'birthdays')]).text, ['~ Tante Rosi hat heute Geburtstag']);
});

test('the page can explain it like every other line', () => {
  const event = party();
  const { left, basis } = lookAt([event]);
  assert.deepEqual(left, []);
  assert.deepEqual(basis, [{ key: `next:${event.id}`, ids: [event.id], named: [], live: [] }]);
});

test('a train that will not run is not told as if it did', () => {
  const home = timed(TUESDAY, '12:00', '14:00', 'ICE 802 Berlin - Hamburg', 'jonas');
  assert.deepEqual(lookAt([home]).text, ['Morgen 14:00 Jonas: ICE 802 aus Berlin kommt an']);
  const journeys = { [`train:ICE 802:${TUESDAY}`]: { cancelled: true, late: 0, until: at(TUESDAY, '20:00') } };
  assert.deepEqual(lookAt([home], { journeys }).text, ['Morgen 14:00 Jonas: ICE 802 aus Berlin / Fällt aus']);
});
