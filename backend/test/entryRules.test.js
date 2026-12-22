const test = require('node:test');
const assert = require('node:assert/strict');

const { collectRules, parseAnswer, removeRule, upsertRule } = require('../src/brief/entryRules');
const { answer, words } = require('./briefCorpus/attacks');
const { at, createCalendar, hours, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

const DAY = '2026-03-16';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', family: 'Familie' });
const household = {
  ...households.assigned,
  savedPlaces: [{ id: 'p1', name: 'Musikschule', address: 'Beispielweg 3, Hamburg', tags: ['music school'] }],
};
const withTags = (tags) => ({ ...household, members: household.members.map((member) => ({ ...member, tags: tags[member.id] || [] })) });

const linesOf = (events, options = {}) => look({ events, household, now: at(DAY, '07:00'), ...options }).text;
const lineOf = (event, answers, options) => linesOf([event], { answers, ...options })[0];
const WEEKLY = { isRecurring: true, everyDays: 7 };

// ---- rules from earlier versions ----

const oldRule = (more) => ({ id: 'old', keywords: ['Chor'], enabled: true, transportMode: 'car', weatherRule: 'none', ...more });
const choir = timed(DAY, '18:00', '19:30', 'Chor', 'family');

test('an old event rule: the person', () => {
  assert.equal(lineOf(choir, [oldRule({ personLabel: 'Lena' })]), '18:00 Lena: Chor');
  assert.equal(lineOf(choir, [oldRule({ personLabel: 'Tante Rosi' })]), '18:00 Chor');
});

test('an old event rule: things to take', () => {
  assert.equal(lineOf(choir, [oldRule({ prepNotes: 'Notenmappe' })]), '18:00 Chor / Mitnehmen: Notenmappe');
});

test('an old event rule: the address and the minutes to be early', () => {
  const routes = { 'Beispielweg 3, Hamburg': { minutes: 20 } };
  assert.equal(lineOf(choir, [oldRule({ locationAddress: 'Beispielweg 3, Hamburg' })], { routes }), '18:00 Chor / Los gegen 17:35');
  assert.equal(lineOf(choir, [oldRule({ locationAddress: 'Beispielweg 3, Hamburg', arriveEarlyMinutes: 15 })], { routes }), '18:00 Chor / Los gegen 17:25');
});

test('an old event rule: the way to travel', () => {
  const routes = { 'Beispielweg 3, Hamburg': { minutes: 20, mode: 'walk' } };
  const open = { ...household, travelMode: undefined };
  const at3 = { locationAddress: 'Beispielweg 3, Hamburg' };
  assert.equal(lineOf(choir, [oldRule(at3)], { routes, household: open }), '18:00 Chor / Los gegen 17:35 zu Fuß', 'every old rule says "car", also when nobody chose it');
  assert.equal(lineOf(choir, [oldRule({ ...at3, transportMode: 'walk' })], { routes, household: open }), '18:00 Chor / Los gegen 17:35');
});

test('an old event rule: the weather counts for the whole entry', () => {
  const weather = hours(DAY, { rain: [19, 21] });
  assert.equal(lineOf(choir, [], { weather }), '18:00 Chor');
  assert.equal(lineOf(choir, [oldRule({ weatherRule: 'outdoor' })], { weather }), '18:00 Chor / Regen ab 19 Uhr');
});

test('an old event rule that is switched off has no effect, and its other fields have none either', () => {
  assert.equal(lineOf(choir, [oldRule({ personLabel: 'Lena', enabled: false })]), '18:00 Chor');
  assert.equal(lineOf(choir, [oldRule({ category: 'music', freeformContext: 'Lena sings', additionalInfo: 'x', alternativeTransportOptions: 'y' })]), '18:00 Chor');
});

// ---- the old word lists ----

test('the word lists pin, hide and mark a routine', () => {
  const weekly = timed(DAY, '18:00', '19:30', 'Chor', 'family', WEEKLY);
  assert.deepEqual(linesOf([weekly]), []);
  assert.deepEqual(linesOf([weekly], { lists: { alwaysShow: ['chor'] } }), ['18:00 Chor']);
  assert.deepEqual(linesOf([choir], { lists: { neverShow: ['Chor'] } }), []);
  const monthly = timed(DAY, '18:00', '19:30', 'Chor', 'family', { isRecurring: true, everyDays: 30 });
  assert.deepEqual(linesOf([monthly]), ['18:00 Chor']);
  assert.deepEqual(linesOf([monthly], { lists: { routineHints: ['Chor'] } }), []);
  assert.deepEqual(linesOf([choir], { lists: { routineHints: ['Chor'] } }), ['18:00 Chor'], 'a single entry is no routine');
});

// ---- which rule wins ----

test('rules for different things add up, the narrower one wins for the same thing, then the newer one', () => {
  const everywhere = answer(words('Chor'), { people: ['m1'], bring: 'Notenmappe' });
  const series = answer({ scope: 'series', uid: choir.id, title: 'Chor' }, { people: ['m2'] });
  const entry = answer({ scope: 'entry', id: choir.id, title: 'Chor', start: choir.start }, { people: ['m3'] });
  assert.equal(lineOf(choir, [series, everywhere]), '18:00 Lena: Chor / Mitnehmen: Notenmappe');
  assert.equal(lineOf(choir, [entry, series, everywhere]), '18:00 Mia: Chor / Mitnehmen: Notenmappe');
  const newer = { ...everywhere, createdAt: '2026-03-02T10:00:00Z', people: ['m4'] };
  assert.equal(lineOf(choir, [newer, everywhere]), '18:00 Ben: Chor / Mitnehmen: Notenmappe');
});

test('"nobody" and a person exclude each other, the later answer counts', () => {
  const nobody = answer(words('Chor'), { nobody: true });
  const lena = { ...answer(words('Chor'), { people: ['m2'] }), createdAt: '2026-03-02T10:00:00Z' };
  assert.equal(lineOf(choir, [nobody]), undefined);
  assert.equal(lineOf(choir, [nobody, lena]), '18:00 Lena: Chor');
  assert.equal(lineOf(choir, [{ ...lena, createdAt: '2026-02-01T10:00:00Z' }, nobody]), undefined);
});

test('an answer for a series holds for its other entries, also when a feed gives them new ids', () => {
  const next = timed(DAY, '18:00', '19:30', 'Chor', 'family', { isRecurring: true, everyDays: 14, recurringEventId: 'choir-series' });
  assert.equal(lineOf(next, [answer({ scope: 'series', uid: 'choir-series', title: 'Chor' }, { people: ['m2'] })]), '18:00 Lena: Chor');
  assert.equal(lineOf(next, [answer({ scope: 'series', uid: 'another-feed', title: 'chor' }, { people: ['m2'] })]), '18:00 Lena: Chor');
  assert.equal(lineOf(choir, [answer({ scope: 'series', uid: 'another-feed', title: 'Chor' }, { people: ['m2'] })]), '18:00 Chor', 'a single entry with the same title');
});

test('an answer about a child keeps the child in the line, and the adult goes along', () => {
  const doctor = timed(DAY, '15:00', '15:30', 'Kinderarzt Ben', 'family');
  const { text, entries } = look({ events: [doctor], household, now: at(DAY, '07:00'), answers: [answer(words('Kinderarzt'), { people: ['m1'] })] });
  assert.deepEqual(text, ['15:00 Ben: Kinderarzt']);
  assert.deepEqual(entries[0].busy.map(({ id }) => id), ['m1', 'm4']);
});

test('what a rule can say about an entry', () => {
  const party = timed(DAY, '18:00', '19:30', 'Sommerfest', 'family', { location: 'Beispielweg 3, Hamburg' });
  const routes = { Musikschule: { minutes: 10 }, 'Beispielweg 3, Hamburg': { minutes: 40 } };
  const says = (rule) => lineOf(party, [answer(words('Sommerfest'), rule)], { routes });
  assert.equal(says({ hide: true }), undefined);
  assert.equal(says({ placeId: 'p1' }), '18:00 Sommerfest / Los gegen 17:45');
  assert.equal(says({ early: 30 }), '18:00 Sommerfest / Los gegen 16:50');
  assert.equal(says({ bring: 'Salat' }), '18:00 Sommerfest / Los gegen 17:15 · Mitnehmen: Salat');
  const daily = { ...party, isRecurring: true, everyDays: 1 };
  assert.deepEqual(linesOf([daily]), []);
  assert.deepEqual(linesOf([daily], { answers: [answer(words('Sommerfest'), { routine: false })] }), ['18:00 Sommerfest']);
});

test('words call only what repeats a routine, an answer about one entry or a series means just that', () => {
  const monthly = { ...choir, isRecurring: true, everyDays: 30 };
  const routine = (match, more) => [answer(match, { routine: true, ...more })];
  assert.deepEqual([lineOf(monthly, routine(words('Chor'))), lineOf(choir, routine(words('Chor')))], [undefined, '18:00 Chor']);
  assert.equal(lineOf(choir, routine({ scope: 'entry', id: choir.id, title: 'Chor', start: choir.start })), undefined);
  assert.equal(lineOf(monthly, routine({ scope: 'series', uid: choir.id, title: 'Chor' })), undefined);
  assert.equal(lineOf(choir, routine(words('Chor'), { people: ['m2'] })), '18:00 Lena: Chor', 'what else the rule says holds for a single entry too');
  assert.equal(lineOf(choir, routine(words('Chor'), { hide: true })), undefined);
});

test('a train number that is none can be taken back', () => {
  const event = timed(DAY, '18:00', '19:30', 'RE 7 nach Kiel', 'family');
  assert.equal(lineOf(event, [answer(words('Kiel'), { journey: false })]), '18:00 RE 7 nach Kiel');
  assert.equal(look({ events: [event], household, now: at(DAY, '07:00'), answers: [answer(words('Kiel'), { journey: false })] }).entries[0].journey, null);
});

// ---- keywords in a profile ----

test('a keyword of an adult says who goes, a keyword of a child names the topic', () => {
  const tags = withTags({ m2: ['Chor'], m3: ['3b'] });
  assert.equal(lineOf(choir, [], { household: tags }), '18:00 Lena: Chor');
  const evening = timed(DAY, '19:00', '20:00', 'Elternabend 3b', 'family');
  const { text, entries } = look({ events: [evening], household: tags, now: at(DAY, '07:00') });
  assert.deepEqual(text, ['19:00 Elternabend 3b (Mia)']);
  assert.deepEqual(entries[0].busy, [], 'the parents evening takes no time from the child');
});

test('a keyword counts only in a shared calendar, and not when two members have it or everybody could', () => {
  assert.equal(lineOf(timed(DAY, '18:00', '19:30', 'Chor', 'jonas'), [], { household: withTags({ m2: ['Chor'] }) }), '18:00 Jonas: Chor');
  assert.equal(lineOf(choir, [], { household: withTags({ m1: ['Chor'], m2: ['chor'] }) }), '18:00 Chor');
  const party = timed(DAY, '18:00', '19:00', 'Kind Party', 'family');
  assert.equal(lineOf(party, [], { household: withTags({ m3: ['Kind'] }) }), '18:00 Kind Party');
});

test('a keyword is no reason to ask who else is meant: two adults with keywords in one title stay unnamed', () => {
  const both = timed(DAY, '18:00', '19:00', 'Chor und Volleyball', 'family');
  assert.equal(lineOf(both, [], { household: withTags({ m1: ['Volleyball'], m2: ['Chor'] }) }), '18:00 Chor und Volleyball');
});

// ---- the user's own words ----

const parse = (text, owners = []) => parseAnswer(text, { members: household.members, savedPlaces: household.savedPlaces, owners });

test('reads people, places, nobody and hide from an answer in own words', () => {
  assert.deepEqual(parse('I hold it at the music school', ['m1']), { people: ['m1'], placeId: 'p1', nobody: false, hide: false });
  assert.deepEqual(parse('Ich halte es in der Musikschule', ['m1']), { people: ['m1'], placeId: 'p1', nobody: false, hide: false });
  assert.deepEqual(parse('macht Lena'), { people: ['m2'], placeId: '', nobody: false, hide: false });
  assert.deepEqual(parse('Jonas und Lena'), { people: ['m1', 'm2'], placeId: '', nobody: false, hide: false });
  assert.deepEqual(parse('niemand'), { people: [], placeId: '', nobody: true, hide: false });
  assert.deepEqual(parse('immer ausblenden'), { people: [], placeId: '', nobody: false, hide: true });
});

test('leaves out what it cannot be sure of', () => {
  assert.deepEqual(parse('ich', ['m1', 'm2']).people, [], 'a calendar with two owners');
  assert.deepEqual(parse('ich').people, [], 'a calendar without an owner');
  assert.deepEqual(parse('nicht Lena').people, []);
  assert.deepEqual(parse("that isn't Lena").people, []);
  assert.deepEqual(parse("I don't know", ['m1']).people, []);
  assert.equal(parse('nicht ausblenden').hide, false);
  assert.equal(parse("don't hide it").hide, false);
  assert.deepEqual(parse('die Putzfrau'), { people: [], placeId: '', nobody: false, hide: false });
});

// ---- storing ----

test('a rule is replaced by its id, or added', () => {
  const list = [answer(words('Chor'), { people: ['m1'] })];
  const changed = answer(words('Chor'), { people: ['m2'] });
  assert.deepEqual(upsertRule(list, changed), [changed]);
  assert.equal(upsertRule(list, { ...changed, id: 'second' }).length, 2);
});

test('a deleted rule is gone from the config, wherever it was stored', () => {
  const config = {
    system: { timezone: 'Europe/Berlin' },
    services: { context: { eventHintRules: [answer(words('Chor'), { hide: true })], rules: { alwaysShow: ['Kino', 'Zoo'], neverShow: ['Daily'] } } },
  };
  assert.deepEqual(removeRule(config, 'answer').services.context.eventHintRules, []);
  const kino = collectRules({ ...config.services.context }).find((rule) => rule.pin && rule.match.words.includes('Kino'));
  const after = removeRule(config, kino.id);
  assert.deepEqual(after.services.context.rules, { alwaysShow: ['Zoo'], neverShow: ['Daily'] });
  assert.deepEqual(after.system, config.system);
  assert.deepEqual(config.services.context.rules.alwaysShow, ['Kino', 'Zoo'], 'the old config is not changed');
});

test('an all-day entry follows the rules too', () => {
  assert.deepEqual(linesOf([allDay(DAY, 1, 'Sommerfest', 'family')], { answers: [answer(words('Sommerfest'), { bring: 'Salat' })] }), ['Heute Sommerfest / Mitnehmen: Salat']);
});
