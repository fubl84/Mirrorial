const test = require('node:test');
const assert = require('node:assert/strict');

const { createMask } = require('../src/brief/privacy');
const { EMPTY, buildReadingRequest, readAnswer, validateReading } = require('../src/brief/reading');
const { membersOf } = require('../src/brief/who');
const { at } = require('./briefCorpus/helper');

// What the reader model is asked, and what of its answer counts. The entry starts on Friday 13 March 2026 at 08:15.

const TIME_ZONE = 'Europe/Berlin';
const DAY = '2026-03-13';
const NOW = at(DAY, '07:00');
const members = membersOf({
  members: [
    { id: 'm1', name: 'Jonas Bergmann' }, { id: 'm2', name: 'Lena Bergmann' }, { id: 'm3', name: 'Mia Bergmann', birthdate: '2017-09-01' }, { id: 'm4', name: 'Ben Bergmann', birthdate: '2020-03-14' },
    { id: 'm5', name: 'Oma Gerda', shareInBrief: false },
  ],
}, NOW, TIME_ZONE);

const entry = ({ title = 'Ausflug', notes = '', start = '08:15', end = '13:00', owners = [], ...more } = {}) => {
  const event = {
    title, description: notes, location: '', isAllDay: false, start: new Date(at(DAY, start)).toISOString(), end: new Date(at(DAY, end)).toISOString(), ...more,
  };
  return { event, sent: createMask(members)({ title, notes, location: event.location }), owners };
};
const read = (raw, options) => validateReading(raw, entry(options), { members, timeZone: TIME_ZONE });
const bring = (notes, thing, more) => read({ bring: [thing] }, { notes, ...more }).bring[0] ?? null;
const meet = (notes, words, more) => read({ meet: words }, { notes, ...more }).meet;

const accepted = (cases) => cases.forEach(([notes, thing, expected = thing]) => assert.equal(bring(notes, thing), expected, `${notes} | ${thing}`));
const refused = (cases) => cases.forEach(([notes, thing, more]) => assert.equal(bring(notes, thing, more), null, `${notes} | ${thing}`));

test('the request: people as codes, a weekday instead of a date, and no more notes than needed', () => {
  const request = buildReadingRequest([
    entry({ title: 'Wandertag Mia', notes: 'Treffpunkt 7:45 Uhr. Fragen an Frau Kaiser, Tel. 0171 1234567.', location: 'Nordeingang', owners: ['m3'] }),
    entry({ title: 'Zelten', isAllDay: true, start: '00:00', end: '00:00', isRecurring: true, notes: 'Zelt '.repeat(200) }),
  ].map((each, index) => (index ? { ...each, event: { ...each.event, start: '2026-03-13', end: '2026-03-15' } } : each)), { members, locale: 'de', timeZone: TIME_ZONE, now: NOW });
  const { language, members: people, entries: [hike, camping] } = JSON.parse(request.prompt);
  assert.equal(language, 'de');
  // Who does not want to be on the mirror is no choice, but still has a code.
  assert.deepEqual(people, [{ id: 'M1', kind: 'adult' }, { id: 'M2', kind: 'adult' }, { id: 'M3', kind: 'child', age: 8 }, { id: 'M4', kind: 'child', age: 5 }]);
  assert.deepEqual(hike, {
    id: 'e1', title: 'Wandertag M3', notes: 'Treffpunkt 7:45 Uhr. Fragen an Frau P3, Tel. .', location: 'Nordeingang',
    start: 'Friday 08:15', end: 'Friday 13:00', all_day: false, repeats: false, calendar: 'M3',
  });
  assert.deepEqual([camping.start, camping.end, camping.all_day, camping.repeats, camping.calendar], ['Friday', 'Saturday', true, true, 'shared']);
  assert.ok(camping.notes.length <= 600 && camping.notes.endsWith('Zelt'));
  assert.deepEqual(Object.keys(request.schema.properties.items.items.properties), request.schema.properties.items.items.required);
  assert.match(request.system, /JSON/, 'an endpoint that only knows "json_object" wants to read the word');
});

test('fields that are not sent are not in the request', () => {
  const { event } = entry({ notes: 'Treffpunkt 7:45 Uhr' });
  const { prompt } = buildReadingRequest([{ event, sent: createMask(members)({ title: event.title }), owners: [] }], { members, locale: 'en', timeZone: TIME_ZONE, now: NOW });
  assert.deepEqual(Object.keys(JSON.parse(prompt).entries[0]), ['id', 'title', 'start', 'end', 'all_day', 'repeats', 'calendar']);
});

test('things to take: what the text asks for, in its own words', () => {
  accepted([
    ['Treffpunkt 7:45 Uhr am Nordeingang. Bitte Regenkleidung und Lunchpaket einpacken!', 'Regenkleidung'],
    ['Treffpunkt 7:45 Uhr am Nordeingang. Bitte Regenkleidung und Lunchpaket einpacken!', 'lunchpaket', 'Lunchpaket'],
    ['Badesachen nicht vergessen!', 'Badesachen'],
    ['Vergesst die Badesachen nicht!', 'Badesachen'],
    ['Bitte Teller, Becher und Besteck mitbringen', 'Teller'],
    ['Bitte bringen Sie Hausschuhe, Wechselkleidung und ein Foto mit.', 'Wechselkleidung'],
    ['Bitte mitbringen:\n- Kuchen\n- Teller\n- keine Nüsse', 'Teller'],
    ['Oma bringt Kuchen mit, bitte Salat mitbringen', 'Salat'],
    ['Das Fest findet im Garten statt, bitte Decken mitbringen', 'Decken'],
    ['Denkt an eure Schwimmbrille', 'eure Schwimmbrille'],
    ['Remember to bring your swimwear and a towel.', 'a towel'],
    ['Please pack: rain jacket, wellies, lunch', 'wellies'],
    ['Don’t forget the signed form!', 'the signed form'],
    ['Bitte Lenas Turnschuhe mitbringen', 'M2s Turnschuhe', 'Lenas Turnschuhe'],
    ['Bitte Regenkleidung und Lunchpaket einpacken', 'Bitte Regenkleidung und', 'Regenkleidung'],
    ['Bitte Geschenk für Frau Kaiser mitbringen', 'Geschenk für Frau P3', 'Geschenk für Frau Kaiser'],
  ]);
  assert.equal(bring('', 'Kuchen', { title: 'Kuchen mitbringen für die Kita' }), 'Kuchen');
});

test('things to take: not what is only mentioned, not needed, or brought by others', () => {
  refused([
    ['Es gibt Kuchen', 'Kuchen'],
    ['Kein Geschenk mitbringen', 'Geschenk'],
    ['Statt Kuchen bitte Obst mitbringen', 'Kuchen'],
    ['Kuchen ist schon da. Bitte Teller mitbringen', 'Kuchen'],
    ['Handys bitte zu Hause lassen, Jacke mitbringen', 'Handys'],
    ['No need to bring food', 'food'],
    ['Bitte Kuchen mitbringen. Update: Kuchen nicht mehr nötig', 'Kuchen'],
    ['Bitte mitbringen:\n- Kuchen\n- Teller\n- keine Nüsse', 'Nüsse'],
    ['Oma bringt Kuchen, Saft und Obst mit, bitte Teller mitbringen', 'Saft'],
    ['Bitte mitbringen:\n- Kuchen: Oma\n- Salat', 'Kuchen'],
    ['Grandma will bring the cake. Please bring plates.', 'the cake'],
    ['The match will take place in the garden.', 'the garden'],
    ['Kuchen mitbringen übernimmt Oma', 'Kuchen'],
    ['Karl soll Kuchen mitbringen', 'Kuchen'],
    ['Bitte verzichten Sie darauf, Handys mitzubringen', 'Handys'],
  ]);
  accepted([['Jedes Kind soll Badesachen mitbringen', 'Badesachen'], ['Den Ausweis nicht vergessen', 'Ausweis']]);
});

test('things to take: not for another day, not as a question, not only perhaps, not for those who help', () => {
  refused([
    ['Nächste Woche bitte Sportsachen mitbringen', 'Sportsachen'],
    ['Zum nächsten Mal bitte das Buch mitbringen', 'Buch'],
    ['Bitte am Montag das Geld mitbringen', 'Geld'],
    ['Am 24.3. bitte Badesachen mitbringen', 'Badesachen'],
    ['Am 24. März bitte Badesachen mitbringen', 'Badesachen'],
    ['Ab April bitte einen Sonnenhut mitbringen', 'Sonnenhut'],
    ['Tomorrow please bring swimwear', 'swimwear'],
    ['Sollen wir Kuchen mitbringen?', 'Kuchen'],
    ['Falls es regnet, bitte Schirm mitbringen', 'Schirm'],
    ['If it rains, bring an umbrella', 'umbrella'],
    ['Helfer bitte Handschuhe mitbringen', 'Handschuhe'],
  ]);
  accepted([['Bitte am Freitag Badesachen mitbringen', 'Badesachen'], ['Am 13. März bitte Badesachen mitbringen', 'Badesachen'], ['Morgens bitte Badesachen mitbringen', 'Badesachen'], ['You may bring a towel, please bring goggles', 'goggles']]);
});

test('things to take: no invention, no half words, no person, no place, no time, no number', () => {
  refused([
    ['Bitte Regenkleidung einpacken', 'Reisepass'],
    ['Reis mitbringen', 'Eis'],
    ['Bitte Ei mitbringen', 'Ei'],
    ['Bitte Frau Kaiser mitbringen', 'Frau P3'],
    ['Ben bitte mitnehmen', 'M4'],
    ['Bitte alle Kinder Hausschuhe mitbringen', 'alle Kinder'],
    ['Bitte in Hamburg die Badesachen mitbringen', 'Hamburg'],
    ['Schwimmbad Karte mitbringen', 'Schwimmbad', { location: 'Schwimmbad Ohlsdorf' }],
    ['Bitte um 7:45 Uhr die Karte mitbringen', '7:45 Uhr die Karte'],
    ['Bitte 98765 mitbringen', '98765'],
    ['Bitte Ausweis QX7RT2 Karte mitbringen', 'Ausweis  Karte'],
    ['Bitte Kuchen mitbringen', 'Bitte Kuchen mitbringen'],
    ['Bitte viele sehr schöne bunte Blätter aus dem Wald mitbringen', 'viele sehr schöne bunte Blätter aus dem Wald'],
    ['Bitte Kuchen mitbringen', 'Kuchen', { title: 'Kuchen' }],
    ['Schwimmen: bitte Badesachen mitbringen', 'Schwimmen', { title: 'Schwimmen Mia' }],
    [`Bitte ${'sehr'.repeat(20)} Kuchen mitbringen`, `${'sehr'.repeat(20)} Kuchen`],
  ]);
  const { bring: things } = read({ bring: ['Brot', 'Käse', 'brot', 'Obst', 'Saft'] }, { notes: 'Bitte Brot, Käse, Obst und Saft mitbringen' });
  assert.deepEqual(things, ['Brot', 'Käse', 'Obst'], 'three at most, each once');
});

test('meeting time: one clock time that the text calls a meeting, at most three hours before the start', () => {
  [
    ['Treffpunkt 7:45 Uhr am Nordeingang.', 'Treffpunkt 7:45 Uhr', '07:45'],
    ['Treffpunkt 7.45 Uhr am Nordeingang.', '7.45 Uhr', '07:45'],
    ['Treffen um 7 am Eingang', 'Treffen um 7', '07:00'],
    ['Treffpunkt Nordeingang, 7:45 Uhr', '7:45 Uhr', '07:45'],
    ['Treffpunkt 7:45 Uhr, Abfahrt 8:00 Uhr', 'Treffpunkt 7:45 Uhr', '07:45'],
    ['Treffen am Freitag 7:45 Uhr', '7:45 Uhr', '07:45'],
    ['Bitte um 8 Uhr da sein', 'um 8 Uhr da sein', '08:00'],
    ['Meet at 7:30 am at the gate', 'Meet at 7:30 am', '07:30'],
  ].forEach(([notes, words, expected]) => assert.equal(meet(notes, words), expected, notes));
  assert.equal(meet('Meet at 1:30 pm', 'Meet at 1:30 pm', { start: '15:00', end: '17:00' }), '13:30');

  [
    ['Treffpunkt 7:45 Uhr', 'Treffpunkt 7:30 Uhr'],
    ['Treffpunkt 9:45 Uhr', 'Treffpunkt 9:45 Uhr'],
    ['Treffpunkt 4:45 Uhr', 'Treffpunkt 4:45 Uhr'],
    ['Treffpunkt 8:15 Uhr', 'Treffpunkt 8:15 Uhr'],
    ['Treffpunkt 7:45 Uhr, Abfahrt 8:00 Uhr', 'Treffpunkt 7:45 Uhr, Abfahrt 8:00 Uhr'],
    ['Treffpunkt 7:45 Uhr, Abfahrt 8:00 Uhr', 'Abfahrt 8:00 Uhr'],
    ['Treffpunkt nicht 7:45 Uhr', '7:45 Uhr'],
    ['Frühstück ab 7:45 Uhr', '7:45 Uhr'],
    ['Treffen am Donnerstag 7:45 Uhr', '7:45 Uhr'],
    ['Treffen am 12.3. um 7:45', 'um 7:45'],
    ['Treffpunkt am Nordeingang', 'Treffpunkt am Nordeingang'],
    ['Vortreffen am 7. März um 7:45 Uhr', 'um 7:45 Uhr'],
    ['Vortreffen am 07.03.26 um 7:45 Uhr', 'um 7:45 Uhr'],
    ['Treffen 2026-03-07 7:45 Uhr', '7:45 Uhr'],
    ['Nächstes Treffen 7:45 Uhr', 'Treffen 7:45 Uhr'],
    ['Letzte Woche war Treffpunkt 7:45 Uhr', 'Treffpunkt 7:45 Uhr'],
    ['Treffpunkt 7:30 Uhr oder 7:45 Uhr', 'Treffpunkt 7:30 Uhr'],
    ['Helfer treffen sich um 7 Uhr', 'um 7 Uhr'],
    ['Sammelbestellung bis 7:45 Uhr', '7:45 Uhr'],
  ].forEach(([notes, words]) => assert.equal(meet(notes, words), null, `${notes} | ${words}`));
  assert.equal(meet('Treffen am 13.3. um 7:45', 'um 7:45'), '07:45');
  assert.equal(meet('Treffen am 13.3. um 7:45', 'um 7:45', { isRecurring: true }), null, 'only true for one of its dates');
});

test('outside only with the words that say so', () => {
  const outdoor = (notes, words, more = {}) => read({ outdoor: true, outdoor_quote: words, ...more }, { notes }).outdoor;
  assert.equal(outdoor('Wir grillen draußen im Garten', 'draussen im garten'), true);
  assert.equal(outdoor('Wir grillen', 'im Garten'), false);
  assert.equal(outdoor('Wir grillen', ''), false);
  assert.equal(outdoor('Bei Regen nicht draußen', 'draußen'), false);
  assert.equal(outdoor('Bei schönem Wetter draußen', 'draußen'), false);
  assert.equal(outdoor('Park Theater, drinnen', 'Park Theater'), true, 'a clause of its own');
  assert.equal(outdoor('Picknick in der Sporthalle', 'Picknick'), false);
  assert.equal(outdoor('Wir grillen draußen', 'draußen', { outdoor: false }), false);
});

test('who is a suggestion of known people, or nobody', () => {
  const who = (list) => read({ who: list }).who;
  assert.deepEqual(who(['M3', 'M1']), ['m1', 'm3']);
  assert.deepEqual(who(['nobody']), ['nobody']);
  assert.deepEqual(who(['M3', 'nobody']), ['m3']);
  assert.deepEqual(who(['M5', 'M9', 'P1', 'm1', 'Lena', 7]), [], 'M5 does not want to be on the mirror');
});

test('namesake only takes a first name away that has another family name behind it', () => {
  const namesake = (title) => read({ namesake: true }, { title }).namesake;
  assert.deepEqual(['Lena Vogt', 'Geburtstag Ben Albrecht'].map(namesake), [true, true]);
  assert.deepEqual(['Lena Bergmann', 'Zahnarzt Mia', 'Mia Ballett', 'Ben Schwimmen', 'Lena Zahnarzt', 'Mia und Ben', 'Ben abholen', 'Mia'].map(namesake), Array(8).fill(false));
});

test('a wrong field costs only that field', () => {
  assert.deepEqual(read({ bring: 'Kuchen', meet: 7, outdoor: 'yes', outdoor_quote: null, who: 'M1', namesake: 'true' }, { notes: 'Bitte Kuchen mitbringen' }), EMPTY);
  assert.deepEqual(read({ bring: ['Kuchen', null, {}], meet: 'nonsense' }, { notes: 'Bitte Kuchen mitbringen' }), { ...EMPTY, bring: ['Kuchen'] });
  [undefined, null, 'x', 7].forEach((raw) => assert.deepEqual(read(raw), EMPTY));
});

test('the answer: by id, unknown and extra items are dropped, a missing one is an empty reading', () => {
  const entries = [entry(), entry({ notes: 'Bitte Kuchen mitbringen' }), entry({ notes: 'Bitte Saft mitbringen' })];
  const options = { members, timeZone: TIME_ZONE };
  const items = [{ id: 'e7', bring: ['x'] }, null, { id: 'e2', bring: ['Kuchen'] }, { id: 'e2', bring: [] }];
  const expected = [EMPTY, { ...EMPTY, bring: ['Kuchen'] }, EMPTY];
  assert.deepEqual(readAnswer(JSON.stringify({ items }), entries, options), expected);
  assert.deepEqual(readAnswer(`\`\`\`json\n${JSON.stringify({ items })}\n\`\`\``, entries, options), expected);
  ['Sorry, I cannot', '{"items":', '{}', 'null', '[]', '"x"'].forEach((text) => assert.throws(() => readAnswer(text, entries, options), /not the JSON/, text));
});
