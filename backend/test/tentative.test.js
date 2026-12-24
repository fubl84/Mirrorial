const test = require('node:test');
const assert = require('node:assert/strict');

const { evidenceOf } = require('../src/brief/evidence');
const { planLookups } = require('../src/brief/routes');
const { normalizeEntryRule } = require('../src/config/entryRule');
const { answer, words } = require('./briefCorpus/attacks');
const { TIME_ZONE, at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

// Entries that are only a plan: the calendar says "tentative", or the family says "not fixed yet".

const DAY = '2026-03-16';
const NEXT = '2026-03-17';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', family: 'Familie' });
const household = households.assigned;
const TENTATIVE = { status: 'tentative' };

const cardAt = (events, { day = DAY, time = '07:00', ...options } = {}) => look({ events, household, now: at(day, time), ...options }).text;

test('the calendar or an answer says that an entry is not fixed, the title never does', () => {
  const dinner = (more) => timed(DAY, '18:00', '19:00', 'Abendessen', 'family', more);
  const PLAN = ['18:00 Abendessen (noch nicht fest)'];
  assert.deepEqual(cardAt([dinner()]), ['18:00 Abendessen']);
  assert.deepEqual(cardAt([dinner(TENTATIVE)]), PLAN);
  assert.deepEqual(cardAt([dinner()], { answers: [answer(words('Abendessen'), { tentative: true })] }), PLAN);
  assert.deepEqual(cardAt([timed(DAY, '18:00', '19:00', 'Abendessen vielleicht (tentative)', 'family')]), ['18:00 Abendessen vielleicht (tentative)']);
});

test('one answer says who goes and that it is not fixed, and naming the person does not fix a plan of the calendar', () => {
  const PLAN = ['18:00 Lena: Abendessen (noch nicht fest)'];
  assert.deepEqual(cardAt([timed(DAY, '18:00', '19:00', 'Abendessen', 'family')], { answers: [answer(words('Abendessen'), { people: ['m2'], tentative: true })] }), PLAN);
  assert.deepEqual(cardAt([timed(DAY, '18:00', '19:00', 'Abendessen', 'family', TENTATIVE)], { answers: [answer(words('Abendessen'), { people: ['m2'] })] }), PLAN);
});

test('a rule keeps "tentative" only as true', () => {
  const stored = (tentative) => normalizeEntryRule({ id: 'r', match: words('Abendessen'), people: ['m2'], tentative });
  assert.equal(stored(true).tentative, true);
  [false, 'yes', 1, undefined].forEach((value) => assert.ok(!('tentative' in stored(value)), `${value}`));
});

test('a plan clashes with nothing, neither in its own line nor in the one of the other', () => {
  const [bank, dentist] = [timed(DAY, '10:30', '11:30', 'Telefonat Bank', 'lena'), timed(DAY, '10:00', '11:00', 'Zahnarzt', 'lena')];
  assert.match(cardAt([bank, dentist]).join(), /Überschneidet/);
  assert.deepEqual(cardAt([bank, { ...dentist, ...TENTATIVE }]), ['10:00 Lena: Zahnarzt (noch nicht fest)', '10:30 Lena: Telefonat Bank']);
  assert.deepEqual(cardAt([{ ...bank, ...TENTATIVE }, dentist]), ['10:00 Lena: Zahnarzt', '10:30 Lena: Telefonat Bank (noch nicht fest)']);
});

test('nobody is said to be busy with a plan, and nobody is looked for because of one', () => {
  const pickUp = timed(DAY, '16:00', '16:15', 'Ben abholen', 'family', { isRecurring: true, everyDays: 7 });
  const [workshop, teamDay] = [timed(DAY, '15:00', '18:00', 'Workshop', 'jonas'), timed(DAY, '15:00', '18:00', 'Teamtag', 'lena')];
  const WHO = /Wer übernimmt/;
  assert.match(cardAt([pickUp, workshop, teamDay]).join(), WHO);
  assert.doesNotMatch(cardAt([pickUp, workshop, { ...teamDay, ...TENTATIVE }]).join(), WHO);
  assert.doesNotMatch(cardAt([{ ...pickUp, ...TENTATIVE }, workshop, teamDay]).join(), WHO);
});

const PRACTICE = 'Praxis Sommer, Osterstraße 20, Hamburg';
const HALL = 'Sporthalle, Am Park 3, Hamburg';

test('a plan has no time to leave, and nobody comes from one', () => {
  const dentist = timed(DAY, '15:00', '15:30', 'Zahnarzt', 'lena', { location: PRACTICE });
  const training = timed(DAY, '13:00', '14:00', 'Training', 'lena', { location: HALL });
  const routes = { [PRACTICE]: { minutes: 70 } };
  assert.deepEqual(cardAt([dentist], { routes }), ['15:00 Lena: Zahnarzt / Los gegen 13:45']);
  assert.deepEqual(cardAt([{ ...dentist, ...TENTATIVE }], { routes }), ['15:00 Lena: Zahnarzt (noch nicht fest)']);
  assert.match(cardAt([training, dentist], { routes }).join(), /Nur 60 Min\. nach Training/);
  assert.doesNotMatch(cardAt([{ ...training, ...TENTATIVE }, dentist], { routes }).join(), /Nur 60 Min/);
  assert.doesNotMatch(cardAt([training, { ...dentist, ...TENTATIVE }], { routes }).join(), /Nur 60 Min|Los /);
});

test('nothing is asked outside for a plan', () => {
  const events = [
    timed(DAY, '15:00', '15:30', 'Zahnarzt', 'lena', { location: PRACTICE }), timed(DAY, '17:00', '18:30', 'EW 254 HAM - VIE', 'jonas'),
    timed(DAY, '12:00', '13:40', 'ICE 905 nach Berlin', 'jonas', { location: 'Hamburg Hbf' }),
  ];
  const home = { ...household.home, address: 'Zuhause' };
  const places = new Map(['Zuhause', PRACTICE, 'Hamburg Hbf', 'Berlin'].map((name, index) => [name, { lat: 53 + index, lon: 10 }]));
  const asked = (more) => {
    const { entries } = look({ events: events.map((event) => ({ ...event, ...more })), household, now: at(DAY, '07:00') });
    return planLookups({ entries, household: { ...household, home }, places, privacyMode: 'full', now: at(DAY, '07:00') }).filter(({ entryId }) => entryId).map(({ kind }) => kind);
  };
  assert.deepEqual(asked({}).sort(), ['flight', 'route', 'route', 'route', 'train']);
  assert.deepEqual(asked(TENTATIVE), []);
});

test('a journey that is not fixed brings nobody anywhere', () => {
  const there = timed('2026-03-14', '15:10', '16:45', 'EW 254 HAM - VIE', 'jonas');
  const back = timed('2026-03-18', '12:45', '14:20', 'EW 257 VIE - HAM', 'jonas');
  const AWAY = /ist in/;
  assert.deepEqual(cardAt([there, back]), ['~ Jonas ist in Wien, zurück Mittwoch 14:20']);
  assert.doesNotMatch(cardAt([{ ...there, ...TENTATIVE }, back]).join(), AWAY);
  assert.doesNotMatch(cardAt([there, { ...back, ...TENTATIVE }]).join(), AWAY);
  const earlier = timed(NEXT, '12:45', '14:20', 'EW 259 VIE - HAM', 'jonas', TENTATIVE);
  assert.doesNotMatch(cardAt([there, earlier, back]).join(), AWAY, 'he may be back a day before');
  assert.deepEqual(cardAt([{ ...there, ...TENTATIVE }], { day: '2026-03-14', locale: 'en' }), ['15:10 Jonas: EW 254 to Vienna (not fixed yet)']);
});

test('a trip that the family confirmed as a plan is a plan', () => {
  const trip = allDay('2026-03-14', 5, 'Reise Wien', 'lena');
  const goes = (more) => cardAt([trip], { answers: [answer(words('Reise Wien'), { journey: { to: 'Wien', zone: 'Europe/Vienna' }, ...more })] }).join();
  assert.match(goes({}), /Lena ist in Wien/);
  assert.equal(goes({ tentative: true }), '');
});

test('the same appointment in two calendars is a plan when one of them says so', () => {
  const events = [timed(DAY, '18:00', '19:00', 'Zahnarzt', 'lena'), timed(DAY, '18:00', '19:00', 'Zahnarzt Lena', 'family', TENTATIVE)];
  assert.deepEqual(cardAt(events), ['18:00 Lena: Zahnarzt (noch nicht fest)']);
});

test('a working day ends with what is fixed', () => {
  const meetings = [['09:00', '10:00', 'Budget'], ['11:00', '12:00', 'Sprint'], ['15:00', '16:00', 'Review'], ['17:00', '18:00', 'Retro']]
    .map(([from, to, title]) => timed(DAY, from, to, title, 'jonas_work', { isRecurring: true, everyDays: 7 }));
  assert.deepEqual(cardAt(meetings), ['09:00 Jonas: Arbeit bis 18:00']);
  assert.deepEqual(cardAt([...meetings.slice(0, 3), { ...meetings[3], ...TENTATIVE }]), ['09:00 Jonas: Arbeit bis 16:00']);
});

test('what is cancelled is not called a plan', () => {
  assert.deepEqual(cardAt([timed(DAY, '18:00', '19:00', 'Chor abgesagt', 'family', TENTATIVE)]), ['18:00 Chor abgesagt']);
});

test('a storm is told when only a plan lies ahead', () => {
  const warnings = [{ code: 52, severity: 'severe', onset: at(DAY, '12:00'), expires: at(DAY, '20:00') }];
  const park = timed(DAY, '15:00', '17:00', 'Tierpark', 'family', TENTATIVE);
  assert.deepEqual(cardAt([park], { warnings }), ['12:00 Sturmböen, 12 bis 20 Uhr / Amtliche Warnung', '15:00 Tierpark (noch nicht fest)']);
});

test('"Why is this here?" tells who said that it is not fixed', () => {
  const says = (event, answers) => {
    const { entries } = look({ events: [event], household, now: at(DAY, '07:00'), answers });
    return evidenceOf({ ids: [event.id], named: [], live: [] }, { entries, live: {}, calendarNameOf: () => 'Familie', calendarIdOf: () => 'family', isUnasked: () => false, timeZone: TIME_ZONE })
      .filter(({ what }) => what === 'tentative').map(({ evidence }) => evidence);
  };
  const dinner = timed(DAY, '18:00', '19:00', 'Abendessen', 'family');
  assert.deepEqual(says(dinner), []);
  assert.deepEqual(says({ ...dinner, ...TENTATIVE }), ['calendar']);
  assert.deepEqual(says(dinner, [answer(words('Abendessen'), { tentative: true })]), ['user']);
});
