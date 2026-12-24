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
  assert.deepEqual(said('Taucherbrille', 'Mitbringen: Badesachen, Handtuch'), ['Taucherbrille, Badesachen und Handtuch mitnehmen']);
  assert.deepEqual(said('ein Handtuch, Badesachen', 'Mitbringen: badesachen, Handtuch, Duschgel'), ['Ein Handtuch, Badesachen und Duschgel mitnehmen']);
  assert.deepEqual(said('Taucherbrille', ''), ['Taucherbrille mitnehmen']);
  assert.deepEqual(detailOf([swimming('Mitbringen: Badesachen')]), ['Badesachen mitnehmen']);
});

test('of the notes three things count, of a rule everything', () => {
  const said = (bring) => detailOf([swimming('Mitbringen: Badesachen, Handtuch, Duschgel, Föhn')], { answers: takes(bring) });
  assert.deepEqual(said('Kamm, Bürste, Brille, Creme'), ['Kamm, Bürste, Brille, Creme, Badesachen, Handtuch und Duschgel mitnehmen']);
});

test('what the reader model found adds up with a rule as well', () => {
  const event = swimming('Bitte an die Badesachen denken');
  const readings = new Map([[event.id, { bring: ['Badesachen'], meet: null, outdoor: false, who: [], namesake: false }]]);
  assert.deepEqual(detailOf([event], { answers: takes('Taucherbrille'), readings }), ['Taucherbrille und Badesachen mitnehmen']);
});

test('the same appointment in two calendars has the things of both', () => {
  const [family, lena] = [swimming(''), { ...swimming('Mitbringen: Handtuch'), calendarId: 'lena' }];
  [[family, lena], [lena, family]].forEach((events) => assert.deepEqual(detailOf(events, { answers: takes('Badesachen') }), ['Badesachen und Handtuch mitnehmen']));
});

test('a list is taken apart as people write it', () => {
  const said = (bring) => detailOf([swimming('Mitbringen: Obst')], { answers: takes(bring) });
  assert.deepEqual(said('Badesachen und Handtuch'), ['Badesachen, Handtuch und Obst mitnehmen']);
  assert.deepEqual(said('- Helm\n- Handschuhe\n'), ['Helm, Handschuhe und Obst mitnehmen']);
  assert.deepEqual(said('1,5 l Wasser; Brot'), ['1,5 l Wasser, Brot und Obst mitnehmen']);
  assert.deepEqual(said('Snacks (Brot, Käse), Geld für Eis und Karussell, Jacke'), ['Snacks (Brot, Käse), Geld für Eis und Karussell, Jacke und Obst mitnehmen']);
});

test('"und" inside a thing is no end of it', () => {
  const said = (bring, notes, locale) => detailOf([swimming(notes)], { answers: takes(bring), locale });
  assert.deepEqual(said('Geschenk für Karl und Eva', ''), ['Geschenk für Karl und Eva mitnehmen']);
  assert.deepEqual(said('Geschenk für Karl und Eva', 'Mitbringen: Wein'), ['Geschenk für Karl und Eva sowie Wein mitnehmen'], 'Eva is not brought along');
  assert.deepEqual(said('present for Karl and Eva', 'Mitbringen: wine', 'en'), ['Bring present for Karl and Eva as well as wine']);
  assert.deepEqual(said('Vor- und Nachspeise', 'Mitbringen: Wein'), ['Vor- und Nachspeise sowie Wein mitnehmen']);
  assert.deepEqual(said('Badehose & Handtuch, Kamm und Creme', 'Mitbringen: Obst'), ['Badehose, Handtuch, Kamm, Creme und Obst mitnehmen']);
});

test('what one thing says already is not said by another one', () => {
  const said = (bring, notes) => detailOf([swimming(`Mitbringen: ${notes}`)], { answers: takes(bring) });
  assert.deepEqual(said('2 große Handtücher', 'Handtücher, Obst'), ['2 große Handtücher und Obst mitnehmen']);
  assert.deepEqual(said('Snacks (Brot, Käse)', 'Snacks'), ['Snacks (Brot, Käse) mitnehmen']);
  assert.deepEqual(detailOf([swimming('Mitbringen: Handtuch, Obst, großes Handtuch')]), ['Obst und großes Handtuch mitnehmen']);
  assert.deepEqual(said('Handtuch, Kuchen', 'Kuchen (ohne Nüsse)'), ['Handtuch und Kuchen (ohne Nüsse) mitnehmen']);
  assert.deepEqual(said('Kuchen', 'Obst, Saft, Brot, Kuchen (ohne Nüsse)'), ['Kuchen, Obst, Saft und Brot mitnehmen'], 'what the family typed stays when the notes find no room');
});

test('an invitation with an endless list costs no time', () => {
  const start = Date.now();
  assert.deepEqual(detailOf([swimming(`Mitbringen: Obst, ${'a und '.repeat(20000)}`)]), ['Obst und a mitnehmen']);
  assert.ok(Date.now() - start < 500);
});

test('the sentence begins with a capital letter, unless that is wrong', () => {
  const said = (bring, locale) => detailOf([swimming('')], { answers: takes(bring), locale })[0];
  assert.deepEqual(['noten', 'gelbes Heft', 'iPad', '2 Karten'].map((bring) => said(bring)), ['Noten mitnehmen', 'Gelbes Heft mitnehmen', 'iPad mitnehmen', '2 Karten mitnehmen']);
  assert.deepEqual(['a cake', 'Swimsuit, towel, goggles'].map((bring) => said(bring, 'en')), ['Bring a cake', 'Bring Swimsuit, towel and goggles']);
});

test('what the field asks for already is not said twice', () => {
  const said = (bring) => detailOf([swimming('')], { answers: takes(bring) });
  ['Bitte Badesachen mitnehmen!', 'Mitnehmen: Badesachen', 'Badesachen nicht vergessen', 'Denk an Badesachen.', 'Bitte denk dran: Badesachen', 'Badesachen bitte einpacken', 'bring Badesachen', "Don't forget Badesachen"].forEach((bring) => (
    assert.deepEqual(said(bring), ['Badesachen mitnehmen'], bring)));
});

test('a working day names the things of all its entries once', () => {
  const lesson = (from, to, title, description = '') => timed(DAY, from, to, title, 'jonas_work', { isRecurring: true, everyDays: 7, description });
  const day = [lesson('09:00', '10:00', 'Kurs A', 'Mitbringen: Laptop'), lesson('10:00', '11:00', 'Kurs B', 'Mitbringen: Laptop'), lesson('11:00', '12:00', 'Kurs C')];
  assert.deepEqual(detailOf(day, { answers: [answer(words('Kurs C'), { bring: 'Beamer, Kabel, Adapter, Zeiger' })] }), ['Beamer, Kabel, Adapter, Zeiger und Laptop mitnehmen']);
});

test('"Why is this here?" tells which things the family typed and which stand in the entry', () => {
  const event = swimming('Mitbringen: Badesachen');
  const { entries } = cardOf([event], { answers: takes('Taucherbrille') });
  const evidence = evidenceOf({ ids: [event.id], named: [], live: [] }, { entries, live: {}, calendarNameOf: () => 'Familie', calendarIdOf: () => 'family', isUnasked: () => false, timeZone: TIME_ZONE });
  assert.deepEqual(evidence.filter(({ what }) => what === 'bring').map(({ value, evidence: by }) => [value, by]), [['Taucherbrille', 'user'], ['Badesachen', 'notes']]);
});
