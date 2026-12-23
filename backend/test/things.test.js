const test = require('node:test');
const assert = require('node:assert/strict');

const { evidenceOf } = require('../src/brief/evidence');
const { answer, words } = require('./briefCorpus/attacks');
const { TIME_ZONE, at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// Things to take along: from a rule, from the notes of the entry, and from both.

const DAY = '2026-03-16';
const { timed } = createCalendar({ jonas_work: 'Jonas Arbeit', lena: 'Lena', family: 'Familie' });

const swimming = (notes, more) => timed(DAY, '15:00', '16:00', 'Schwimmen', 'family', { description: notes, ...more });
const takes = (bring) => [answer(words('Schwimmen'), { bring })];
const cardOf = (events, options = {}) => look({ events, household: households.assigned, now: at(DAY, '07:00'), ...options });
const detailOf = (...args) => cardOf(...args).card.lines[0].detail;

test('the things of a rule and those of the notes add up, the rule first and nothing twice', () => {
  const said = (bring, notes) => detailOf([swimming(notes)], { answers: takes(bring) });
  assert.deepEqual(said('Taucherbrille', 'Mitbringen: Badesachen, Handtuch'), ['Mitnehmen: Taucherbrille, Badesachen, Handtuch']);
  assert.deepEqual(said('ein Handtuch, Badesachen', 'Mitbringen: badesachen, Handtuch, Duschgel'), ['Mitnehmen: ein Handtuch, Badesachen, Duschgel']);
  assert.deepEqual(said('Taucherbrille', ''), ['Mitnehmen: Taucherbrille']);
  assert.deepEqual(detailOf([swimming('Mitbringen: Badesachen')]), ['Mitnehmen: Badesachen']);
});

test('of the notes three things count, of a rule everything', () => {
  const said = (bring) => detailOf([swimming('Mitbringen: Badesachen, Handtuch, Duschgel, Föhn')], { answers: takes(bring) });
  assert.deepEqual(said('Kamm, Bürste, Brille, Creme'), ['Mitnehmen: Kamm, Bürste, Brille, Creme, Badesachen, Handtuch, Duschgel']);
});

test('what the reader model found adds up with a rule as well', () => {
  const event = swimming('Bitte an die Badesachen denken');
  const readings = new Map([[event.id, { bring: ['Badesachen'], meet: null, outdoor: false, who: [], namesake: false }]]);
  assert.deepEqual(detailOf([event], { answers: takes('Taucherbrille'), readings }), ['Mitnehmen: Taucherbrille, Badesachen']);
});

test('the same appointment in two calendars has the things of both', () => {
  const [family, lena] = [swimming(''), { ...swimming('Mitbringen: Handtuch'), calendarId: 'lena' }];
  [[family, lena], [lena, family]].forEach((events) => assert.deepEqual(detailOf(events, { answers: takes('Badesachen') }), ['Mitnehmen: Badesachen, Handtuch']));
});

test('a list is taken apart as people write it', () => {
  const said = (bring) => detailOf([swimming('')], { answers: takes(bring) })[0].replace('Mitnehmen: ', '').split(', ').join('|');
  assert.equal(said('Badesachen und Handtuch'), 'Badesachen|Handtuch');
  assert.equal(said('- Helm\n- Handschuhe\n'), 'Helm|Handschuhe');
  assert.equal(said('1,5 l Wasser; Obst'), '1,5 l Wasser|Obst');
  assert.equal(said('Geld für Eis und Karussell, Jacke'), 'Geld für Eis und Karussell|Jacke');
});

test('what the field asks for already is not said twice', () => {
  const said = (bring) => detailOf([swimming('')], { answers: takes(bring) });
  ['Bitte Badesachen mitnehmen!', 'Mitnehmen: Badesachen', 'Badesachen nicht vergessen', 'Denk an Badesachen.', 'Badesachen bitte einpacken', 'bring Badesachen', "Don't forget Badesachen"].forEach((bring) => (
    assert.deepEqual(said(bring), ['Mitnehmen: Badesachen'], bring)));
});

test('a working day names the things of all its entries once', () => {
  const lesson = (from, to, title, description = '') => timed(DAY, from, to, title, 'jonas_work', { isRecurring: true, everyDays: 7, description });
  const day = [lesson('09:00', '10:00', 'Kurs A', 'Mitbringen: Laptop'), lesson('10:00', '11:00', 'Kurs B', 'Mitbringen: Laptop'), lesson('11:00', '12:00', 'Kurs C')];
  assert.deepEqual(detailOf(day, { answers: [answer(words('Kurs C'), { bring: 'Beamer, Kabel, Adapter, Zeiger' })] }), ['Mitnehmen: Beamer, Kabel, Adapter, Zeiger, Laptop']);
});

test('"Why is this here?" tells which things the family typed and which stand in the entry', () => {
  const event = swimming('Mitbringen: Badesachen');
  const { entries } = cardOf([event], { answers: takes('Taucherbrille') });
  const evidence = evidenceOf({ ids: [event.id], named: [], live: [] }, { entries, live: {}, calendarNameOf: () => 'Familie', timeZone: TIME_ZONE });
  assert.deepEqual(evidence.filter(({ what }) => what === 'bring').map(({ value, evidence: by }) => [value, by]), [['Taucherbrille', 'user'], ['Badesachen', 'notes']]);
});
