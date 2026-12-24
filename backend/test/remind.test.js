const test = require('node:test');
const assert = require('node:assert/strict');

const { MAX_REMIND, normalizeEntryRule } = require('../src/config/entryRule');
const { evidenceOf } = require('../src/brief/evidence');
const { answer, words } = require('./briefCorpus/attacks');
const { TIME_ZONE, at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// A sentence of the family's own, on the line of the entry.

const DAY = '2026-03-16';
const TAXI = 'Denk dran: Taxi vorbestellen!';
const CLINIC = 'Klinik am Park';
const WEEKLY = { isRecurring: true, everyDays: 7 };
const { allDay, timed } = createCalendar({ jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', family: 'Familie' });

const textAt = (time, events, says = {}, options = {}) => look({
  events, household: households.assigned, now: at(DAY, time), answers: [answer(words('Physio', 'Sommerfest', 'Restmüll', 'ICE 802', 'ICE 905', 'Ben abholen'), { remind: TAXI, ...says })], ...options,
}).text;
const physio = (more) => timed(DAY, '15:00', '16:00', 'Physio', 'lena', { location: CLINIC, ...more });
const route = { minutes: 20, live: true, line: 'Bus 4', lineAt: at(DAY, '14:39') };

test('the sentence stands word for word on the line of the entry', () => {
  assert.deepEqual(textAt('07:00', [physio()]), [`15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [physio()], {}, { locale: 'en' }), [`15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [physio()], { remind: 'Bitte {{Code}} von null bis undefined!' }), ['15:00 Lena: Physio / Bitte {{Code}} von null bis undefined!']);
});

test('it stays when there is more to say than a line can hold, behind the time to leave', () => {
  const event = physio({ description: 'Mitbringen: Karte' });
  const options = { routes: { [CLINIC]: route }, moved: new Map([[event.id, { from: at(DAY, '14:30') }]]), readings: new Map([[event.id, { meet: '14:55' }]]) };
  assert.deepEqual(textAt('13:50', [event], {}, options), [`> 15:00 Lena: Physio / Neu: 15:00 statt 14:30 · Treffen um 14:55 · Los um 14:30, in 40 Min. · ${TAXI}`]);
  assert.deepEqual(textAt('13:50', [event], {}, { routes: options.routes }), [`> 15:00 Lena: Physio / Los um 14:35, in 45 Min. · ${TAXI} · Bus 4 um 14:39 · Karte mitnehmen`]);
});

test('an entry of every week speaks because of it, from the evening before until it starts', () => {
  const weekly = [physio(WEEKLY), timed(DAY, '08:00', '09:00', 'Rückbildung', 'lena', WEEKLY)];
  assert.deepEqual(textAt('07:00', weekly), [`15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('14:59', weekly), [`> 15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('15:00', weekly), []);
  const tomorrow = [timed('2026-03-17', '15:00', '16:00', 'Physio', 'lena', WEEKLY)];
  assert.deepEqual(textAt('19:00', tomorrow), [`Morgen 15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', weekly, { bring: 'Handtuch' }), [`> 15:00 Lena: Physio / ${TAXI} · Handtuch mitnehmen`]);
  assert.deepEqual(textAt('09:00', weekly, { bring: 'Handtuch' }), [`15:00 Lena: Physio / ${TAXI}`], 'the towel had to be packed before');
});

test('it stands on every other kind of line as well', () => {
  assert.deepEqual(textAt('09:00', [allDay(DAY, 2, 'Sommerfest', 'family')]), [`Heute Sommerfest bis morgen / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [allDay(DAY, 1, 'Restmüll', 'family', WEEKLY)]), [`> Jetzt Restmüll rausstellen / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [timed(DAY, '12:00', '14:00', 'ICE 905 nach Berlin', 'jonas')]), [`12:00 Jonas: ICE 905 nach Berlin / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [timed(DAY, '12:00', '14:00', 'ICE 802 Berlin - Hamburg', 'jonas')]), [`14:00 Jonas: ICE 802 aus Berlin kommt an / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [timed('2026-03-18', '12:00', '14:00', 'Physio', 'lena')]), [`Mittwoch 12:00 Lena: Physio / ${TAXI}`]);
  const talk = timed(DAY, '15:30', '16:30', 'Elterngespräch', 'lena');
  assert.deepEqual(textAt('07:00', [physio(), talk])[0], `> 15:00 Lena: Physio / Überschneidet sich mit Elterngespräch, 15:30 bis 16:30 · ${TAXI}`);
  const busy = [timed(DAY, '15:00', '18:00', 'Teamtag', 'lena'), timed(DAY, '15:00', '17:00', 'Kundentermin', 'jonas'), timed(DAY, '16:00', '16:15', 'Ben abholen', 'family', WEEKLY)];
  assert.equal(textAt('07:00', busy).find((text) => /Ben/.test(text)), `> 16:00 Ben abholen / Wer übernimmt? Jonas: Kundentermin bis 17:00 · Lena: Teamtag bis 18:00 · ${TAXI}`);
  assert.equal(textAt('07:00', busy, { remind: 'x'.repeat(50) }).find((text) => /Ben/.test(text)), '> 16:00 Ben abholen / Wer übernimmt? Jonas: Kundentermin bis 17:00 · Lena: Teamtag bis 18:00', 'who is busy goes first when there is no room for both');
});

test('it is said as well when the clash stands in the line of the other entry', () => {
  const dentist = timed(DAY, '14:30', '15:30', 'Zahnarzt', 'lena');
  assert.deepEqual(textAt('07:00', [dentist, physio()]), ['> 14:30 Lena: Zahnarzt / Überschneidet sich mit Physio, 15:00 bis 16:00', `15:00 Lena: Physio / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [dentist, physio()], { remind: undefined }), ['> 14:30 Lena: Zahnarzt / Überschneidet sich mit Physio, 15:00 bis 16:00']);
});

test('a working day says the sentence of an entry inside it once', () => {
  const lesson = (from, to, title) => timed(DAY, from, to, title, 'jonas_work', WEEKLY);
  const day = [lesson('09:00', '10:00', 'Physio A'), lesson('10:00', '11:00', 'Physio B'), lesson('11:00', '12:00', 'Kurs C')];
  assert.deepEqual(textAt('07:00', day), [`09:00 Jonas: Arbeit bis 12:00 / ${TAXI}`]);
});

test('who takes nobody\'s time is shown when the family wrote a sentence for it', () => {
  assert.deepEqual(textAt('07:00', [physio()], { nobody: true }), [`15:00 Physio / ${TAXI}`]);
  assert.deepEqual(textAt('07:00', [physio()], { nobody: true, remind: undefined }), []);
});

test('what is cancelled reminds of nothing', () => {
  assert.deepEqual(textAt('07:00', [timed(DAY, '15:00', '16:00', 'Physio abgesagt', 'lena')]), ['15:00 Lena: Physio abgesagt']);
  assert.deepEqual(textAt('07:00', [allDay(DAY, 3, 'Sommerfest abgesagt', 'family')], { bring: 'Salat' }), ['Heute Sommerfest abgesagt'], '"abgesagt bis Mittwoch" would mean that it takes place then');
  const seen = { [`train:ICE 905:${DAY}`]: { cancelled: true } };
  assert.deepEqual(textAt('07:00', [timed(DAY, '12:00', '14:00', 'ICE 905 nach Berlin', 'jonas')], {}, { seen }), ['> 12:00 Jonas: ICE 905 nach Berlin / Fällt aus']);
});

test('what is stored is one sentence of at most 50 characters', () => {
  const stored = (remind) => normalizeEntryRule({ id: 'r', match: { scope: 'words', words: ['Physio'] }, remind }).remind;
  assert.equal(MAX_REMIND, 50);
  assert.equal(stored(`  ${TAXI}\n`), TAXI);
  assert.equal(stored('Taxi\nvorbestellen'), 'Taxi vorbestellen');
  assert.equal(stored('x'.repeat(50)), 'x'.repeat(50));
  [' ', 7, null, 'x'.repeat(51)].forEach((remind) => assert.equal(stored(remind), undefined));
});

test('"Why is this here?" says that the family wrote it', () => {
  const event = physio();
  const { entries } = look({ events: [event], household: households.assigned, now: at(DAY, '07:00'), answers: [answer(words('Physio'), { remind: TAXI })] });
  const evidence = evidenceOf({ ids: [event.id], named: [], live: [] }, { entries, live: {}, calendarNameOf: () => 'Lena', calendarIdOf: () => 'family', isUnasked: () => false, timeZone: TIME_ZONE });
  assert.deepEqual(evidence.filter(({ what }) => what === 'remind'), [{ what: 'remind', value: TAXI, evidence: 'user' }]);
});
