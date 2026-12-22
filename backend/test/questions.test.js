const test = require('node:test');
const assert = require('node:assert/strict');

const { createEntryReader, readEntries } = require('../src/brief/entries');
const { collectRules } = require('../src/brief/entryRules');
const { buildQuestions } = require('../src/brief/questions');
const { answer, words } = require('./briefCorpus/attacks');
const { TIME_ZONE, at, createCalendar, look } = require('./briefCorpus/helper');
const { allDay: teachAllDay, day, household: teacherHousehold, moment, series, timed: teach } = require('./briefCorpus/patterns');
const { NOW, eventsOf, households, scenarios } = require('./briefCorpus/scenarios');

const { allDay, timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', mia: 'Mia', family: 'Familie' });
const household = households.assigned;

const ask = (events, { now = moment(0, '07:00'), house = teacherHousehold, answers = [], readings } = {}) => buildQuestions({
  events, household: house, rules: collectRules({ eventHintRules: answers, members: house.members }), readings, now: Date.parse(now), timeZone: TIME_ZONE,
});
const asked = async (...args) => (await ask(...args)).map(({ kind, title }) => `${kind}: ${title}`);

const cleaner = series(4, '09:00', '12:00', 'Frau Kaiser', 'familie', 14);

test('an entry of nobody is asked for once, for the whole series', async () => {
  const [question, ...more] = await ask(cleaner);
  assert.deepEqual(more, []);
  assert.deepEqual({ ...question, id: typeof question.id }, {
    id: 'string',
    kind: 'who',
    eventId: cleaner[0].id,
    title: 'Frau Kaiser',
    start: Date.parse(moment(4, '09:00')),
    calendar: 'Familie',
    repeats: true,
    match: { scope: 'series', uid: 'series:Frau Kaiser:09:00', title: 'Frau Kaiser' },
    suggested: [],
    changes: ['m1', 'm2', 'nobody'],
  });
  assert.equal((await ask(cleaner))[0].id, question.id, 'the same question has the same id');
});

test('every answer a question offers does change a card, and the answers it leaves out do not', async () => {
  const events = [...cleaner, teach(2, '18:00', '19:00', 'Yoga', 'familie'), ...series(1, '16:00', '16:30', 'Physio', 'familie'), teach(1, '16:15', '17:00', 'Zahnarzt Lena', 'familie')];
  const questions = await ask(events);
  assert.deepEqual(questions.map(({ title }) => title), ['Physio', 'Yoga', 'Frau Kaiser']);
  const cards = ({ match, start }, says) => {
    const entryDay = new Date(start).toISOString().slice(0, 10);
    const dayBefore = new Date(start - 24 * 3600000).toISOString().slice(0, 10);
    const answers = says ? [answer(match, says)] : [];
    return [at(dayBefore, '19:00'), at(entryDay, '07:00')].map((now) => look({ events, household: teacherHousehold, now, answers }).text);
  };
  questions.forEach((question) => {
    const possible = { m1: { people: ['m1'] }, m2: { people: ['m2'] }, nobody: { nobody: true } };
    Object.entries(possible).forEach(([name, says]) => {
      const changes = JSON.stringify(cards(question, says)) !== JSON.stringify(cards(question));
      assert.equal(changes, question.changes.includes(name), `${question.title}: ${name}`);
    });
  });
  assert.deepEqual(questions[0].changes, ['m2'], 'only for Lena there is a clash');
});

test('a weekly entry that is silent for everybody is not asked for', async () => {
  const physio = series(0, '16:00', '16:30', 'Physio', 'familie');
  assert.deepEqual(await asked(physio), []);
  assert.deepEqual(await asked([...physio, teach(0, '16:15', '17:00', 'Projektgespräch', 'arbeit')]), ['who: Physio']);
});

test('a plan of somebody the mirror does not know is asked for until the nickname is known', async () => {
  const trip = teachAllDay(4, 3, 'Valencia Joni', 'familie');
  const known = { ...teacherHousehold, members: teacherHousehold.members.map((member) => (member.id === 'm1' ? { ...member, nickname: 'Jonas, Joni' } : member)) };
  assert.deepEqual(await asked([trip]), ['who: Valencia Joni']);
  assert.deepEqual(await asked([{ ...trip, status: 'tentative' }]), ['who: Valencia Joni'], 'a plan too');
  assert.deepEqual(await asked([trip], { answers: [answer(words('Valencia'), { tentative: true })] }), ['who: Valencia Joni'], 'the answer does not say who');
  assert.deepEqual(await asked([trip], { house: known }), []);
});

test('what is answered, hidden or not to be asked is not asked again', async () => {
  for (const says of [{ people: ['m1'] }, { nobody: true }, { hide: true }, { skip: true }]) {
    assert.deepEqual(await asked(cleaner, { answers: [answer(words('Frau Kaiser'), says)] }), [], JSON.stringify(says));
  }
  assert.deepEqual(await asked(cleaner, { answers: [answer(words('Frau Kaiser'), { bring: 'Schlüssel' })] }), ['who: Frau Kaiser'], 'the rule does not say who');
});

test('bins, pick-ups, cancelled entries and a child\'s weekly routine ask nothing', async () => {
  assert.deepEqual(await asked([
    allDay('2026-03-17', 1, 'Restmüll', 'family'),
    timed('2026-03-17', '16:00', '16:15', 'Paket abholen', 'family'),
    timed('2026-03-17', '18:00', '19:00', 'Chor abgesagt', 'family'),
    timed('2026-03-17', '15:00', '16:00', 'Mia Flöte', 'family', { isRecurring: true, everyDays: 7 }),
  ], { house: household }), []);
});

test('a birthday and an entry without a title ask nothing', async () => {
  assert.deepEqual(await asked([allDay('2026-03-17', 1, 'Bernd Geb 58', 'family')], { house: household }), []);
  assert.deepEqual(await asked([timed('2026-03-17', '18:00', '19:00', '(No title)', 'family')], { house: household }), []);
});

test('for a child the question is which adult goes along', async () => {
  const events = [timed('2026-03-17', '15:00', '15:30', 'Kinderarzt Ben', 'family'), timed('2026-03-17', '14:30', '16:00', 'Kundengespräch', 'jonas')];
  const [question] = await ask(events, { house: household });
  assert.deepEqual(question.changes, ['m1', 'nobody']);
  assert.deepEqual(await asked(events.slice(0, 1), { house: household }), [], 'nothing changes on the card, whoever goes');
});

test('at most three questions are open, the soonest first, none for later than a week', async () => {
  const open = [5, 4, 3, 2, 1].map((number) => teach(number, '16:00', '17:00', `Termin ${number}`, 'familie'));
  assert.deepEqual(await asked(open), ['who: Termin 1', 'who: Termin 2', 'who: Termin 3']);
  assert.deepEqual(await asked([teach(8, '16:00', '17:00', 'Termin 8', 'familie')]), []);
});

test('the reader model can suggest somebody', async () => {
  const readings = new Map([[cleaner[0].id, { who: ['nobody'] }]]);
  assert.deepEqual((await ask(cleaner, { readings }))[0].suggested, ['nobody']);
});

test('a member who is not in the brief is no answer', async () => {
  const quiet = { ...teacherHousehold, members: teacherHousehold.members.map((member) => (member.id === 'm2' ? { ...member, shareInBrief: false } : member)) };
  assert.deepEqual((await ask(cleaner, { house: quiet }))[0].changes, ['m1', 'nobody']);
});

test('while the questions are worked out, everybody else gets a turn before each card', async () => {
  let turns = 0;
  let isDone = false;
  const count = () => { turns += 1; if (!isDone) setImmediate(count); };
  setImmediate(count);
  const [question] = await ask(cleaner);
  isDone = true;
  assert.deepEqual(question.changes, ['m1', 'm2', 'nobody']);
  assert.ok(turns >= 4, `the card as it is and one for each answer, but only ${turns} turns`);
});

test('one more rule gives the same entries, whether all events are read again or only those it is about', () => {
  scenarios.forEach((scenario) => {
    const now = Date.parse(scenario.now || NOW);
    const events = eventsOf(scenario, now);
    const input = { events, household: households[scenario.household || 'assigned'], timeZone: TIME_ZONE, now };
    const reader = createEntryReader({ ...input, rules: [] });
    events.forEach(({ id, title, start }) => {
      const rule = answer({ scope: 'entry', id, title, start }, { people: ['m2'] });
      assert.deepEqual(reader.withRule(rule), readEntries({ ...input, rules: [rule] }), `${scenario.id}: ${title}`);
    });
    assert.deepEqual(reader.entries, readEntries({ ...input, rules: [] }), scenario.id);
  });
});

// ---- trips ----

test('a business trip asks whether the person is away from home, and the answer makes the card right', async () => {
  const { events } = scenarios.find(({ id }) => id === 'B08');
  const now = '2026-03-12T07:30:00+01:00';
  const [question, ...more] = await ask(events, { house: household, now });
  assert.deepEqual(more, []);
  assert.equal(question.kind, 'trip');
  assert.equal(question.title, 'Dienstreise nach New York');
  assert.deepEqual(question.changes, ['yes']);
  const yes = answer(question.match, { journey: { to: 'New York', zone: 'America/New_York' } });
  assert.deepEqual(look({ events, household, now: Date.parse(now), answers: [yes] }).text, ['~ Lena ist in New York, zurück Samstag, dort ist es 02:30']);
  assert.deepEqual(await asked(events, { house: household, now, answers: [yes] }), []);
  assert.deepEqual(await asked(events, { house: household, now, answers: [answer(question.match, { journey: false })] }), []);
});

test('only an all-day trip of two days or more with one known person is asked for', async () => {
  const trips = async (title, days, calendarId) => (await asked([allDay(day(1), days, title, calendarId)], { house: household })).filter((question) => question.startsWith('trip'));
  assert.equal((await trips('Business trip Paris', 3, 'jonas')).length, 1);
  assert.equal((await trips('Dienstreise Paris', 1, 'jonas')).length, 0);
  assert.equal((await trips('Dienstreise Paris', 3, 'family')).length, 0, 'first the mirror has to know who');
  assert.equal((await trips('Urlaub', 3, 'jonas')).length, 0);
  assert.equal((await trips('Reisepass abholen', 3, 'jonas')).length, 0);
});
