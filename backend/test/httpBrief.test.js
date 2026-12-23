const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const { createCalendar, textOf } = require('./briefCorpus/helper');
const { eventually, startWeekMirror } = require('./helpers/weekMirror');

// The routes of the brief, with the family of the invented week. The clock of the server stands at the time of goTo().

let mirror;
test.before(async () => { mirror = await startWeekMirror(); });
test.after(async () => { await mirror.close(); });

const TUESDAY = '2026-03-17';
const MORNING = ['> Jetzt Restmüll rausstellen', '15:00 Kinderarzt Ben U8 / Los gegen 14:30'];
const EVENING = ['Morgen 12:00 Jonas: Mittagessen mit Karl', 'Morgen 19:00 Elternabend 3b'];
const WITH_JONAS = [...EVENING.slice(0, 1), '> Morgen 19:00 Jonas: Elternabend 3b / Überschneidet sich mit Volleyball, 18:30 bis 20:00'];

const goTo = async (time) => {
  mirror.goTo(TUESDAY, time);
  await mirror.sync();
};

test('what the display gets', async () => {
  await goTo('07:00');
  await mirror.shows(MORNING);
  const { generatedAt, card, ...rest } = await mirror.context();
  assert.equal(generatedAt, '2026-03-17T06:00:00.000Z');
  assert.deepEqual(card.lines[1], {
    key: card.lines[1].key, tone: 'normal', when: { day: '', time: '15:00' }, main: 'Kinderarzt Ben U8', detail: ['Los gegen 14:30'],
    until: '2026-03-17T14:00:00.000Z', liveUntil: null,
  });
  assert.deepEqual(rest, {
    schema: 2,
    birthdays: [{ name: 'Mia', day: '2026-09-01', turning: null }, { name: 'Ben', day: '2026-11-05', turning: null }],
    // What a display of the last release draws.
    brief: { headline: '', householdView: 'Jetzt Restmüll rausstellen.', bullets: ['15:00 Kinderarzt Ben U8. Los gegen 14:30.'], items: [], source: 'deterministic' },
    activeTrip: null,
  });
});

test('the same card is sent once', async () => {
  const ask = (tag) => mirror.request('GET', '/api/display/context', { token: mirror.token, headers: tag ? { 'if-none-match': tag } : {} });
  const first = await ask();
  assert.equal(first.status, 200);
  const second = await ask(first.headers.etag);
  assert.deepEqual([second.status, second.text], [304, '']);
  mirror.goTo(TUESDAY, '14:40');
  const later = await ask(first.headers.etag);
  assert.equal(later.status, 200, 'the card has changed');
  assert.notEqual(later.headers.etag, first.headers.etag);
});

test('the language is the one that was asked for, or that of the mirror', async () => {
  await goTo('07:00');
  await mirror.shows(MORNING);
  assert.equal((await mirror.cardText('?locale=en-GB'))[1], '15:00 Kinderarzt Ben U8 / Leave around 14:30');
  assert.deepEqual(await mirror.cardText('?locale=xx'), MORNING);
});

test('nothing of it is for strangers', async () => {
  const routes = [
    ['GET', '/api/display/context'], ['GET', '/api/brief/explain'], ['GET', '/api/brief/questions'], ['GET', '/api/brief/rules'], ['POST', '/api/brief/rules'], ['POST', '/api/brief/rules/parse'],
    ['DELETE', '/api/brief/rules/x'], ['GET', '/api/brief/sources'], ['POST', '/api/brief/sources/transitous/test'], ['GET', '/api/brief/places?q=Kiel'],
  ];
  for (const [method, path] of routes) {
    assert.equal((await mirror.request(method, path)).status, 401, `${method} ${path}`);
  }
});

test('explain: what each line rests on, and why the rest is not there', async () => {
  await goTo('07:00');
  await mirror.shows(MORNING);
  const { card, lines, left } = await mirror.get('/api/brief/explain');
  assert.deepEqual(textOf(card), MORNING);
  assert.deepEqual(lines.map(({ key }) => key), card.lines.map(({ key }) => key));
  assert.deepEqual(lines[1].evidence, [
    { what: 'person', value: 'Ben', evidence: 'title' },
    { what: 'start', value: '15:00', evidence: 'calendar', calendar: 'Familie' },
    { what: 'place', value: 'Kinderarztpraxis Dr. Sommer, Osterstraße 20, Hamburg', evidence: 'notes' },
    { what: 'live', value: 'route', evidence: 'provider', source: 'transitous', status: 'scheduled', approximate: false, observedAt: lines[1].evidence[3].observedAt },
  ]);
  assert.deepEqual({ ...left[0], entryId: '' }, { entryId: '', title: 'Schule', start: '2026-03-17T07:00:00.000Z', why: 'part of the weekly routine' });
  assert.deepEqual(left.map(({ title }) => title), [
    'Schule', 'Daily', 'Kundengespräch', 'Ben abholen', // today
    'Schule', 'Daily', 'Mittagessen mit Karl', 'Ben abholen', 'Volleyball', 'Elternabend 3b',
  ]);

  const tomorrow = await mirror.get('/api/brief/explain?at=2026-03-18T07:00:00%2B01:00');
  assert.deepEqual(textOf(tomorrow.card), ['12:00 Jonas: Mittagessen mit Karl', '19:00 Elternabend 3b']);
  for (const at of ['soon', '%2B275760-09-13T00:00:00Z', '-271821-04-20T00:00:00Z', '2030-03-17T07:00:00Z']) {
    assert.equal((await mirror.request('GET', `/api/brief/explain?at=${at}`, { token: mirror.token })).status, 400, at);
  }
});

test('an answer to a question changes the next card, survives an old settings page, and can be taken back', async () => {
  await goTo('19:00');
  await mirror.shows(EVENING);
  const settings = await mirror.get('/api/config');
  const [question] = (await mirror.get('/api/brief/questions')).questions;
  assert.equal(question.title, 'Elternabend 3b');
  assert.deepEqual((await mirror.post('/api/brief/rules/parse', { text: 'Jonas', eventId: question.eventId })).people, ['m1']);

  const answer = await mirror.post('/api/brief/rules', { rule: { origin: 'answer', match: question.match, people: ['m1'] } });
  assert.deepEqual([answer.before, answer.after].map(textOf), [EVENING, WITH_JONAS]);
  assert.deepEqual(await mirror.cardText(), WITH_JONAS);
  const [{ id, hits, people, createdAt }] = answer.rules;
  assert.deepEqual([answer.rules.length, hits, people, createdAt], [1, 1, ['m1'], '2026-03-17T18:00:00.000Z']);
  assert.deepEqual(answer.eventHintRules.map((rule) => rule.id), [id]);
  assert.deepEqual((await mirror.get('/api/brief/questions')).questions.filter(({ title }) => title === question.title), []);

  await mirror.post('/api/config', settings);
  assert.deepEqual(await mirror.cardText(), WITH_JONAS);

  const undone = await mirror.remove(`/api/brief/rules/${id}`);
  assert.deepEqual([undone.rules, undone.eventHintRules, undone.household], [[], [], undefined]);
  assert.deepEqual(await mirror.cardText(), EVENING);
});

test('one answer says who goes and that it is not fixed yet', async () => {
  await goTo('19:00');
  const rule = { id: 'plan', origin: 'answer', match: { scope: 'words', words: ['Elternabend'] }, people: ['m1'], tentative: true };
  const { after, eventHintRules } = await mirror.post('/api/brief/rules', { rule });
  assert.deepEqual(textOf(after), [...EVENING.slice(0, 1), 'Morgen 19:00 Jonas: Elternabend 3b (noch nicht fest)'], 'and it clashes with nothing');
  assert.deepEqual(eventHintRules.map(({ people, tentative }) => [people, tentative]), [[['m1'], true]]);
  const { tentative, ...fixed } = rule;
  assert.deepEqual(textOf((await mirror.post('/api/brief/rules', { rule: fixed })).after), WITH_JONAS);
  await mirror.remove('/api/brief/rules/plan');
});

test('a sentence of the family is on the next card, and one that is too long is refused with the reason', async () => {
  await goTo('07:00');
  const save = (remind) => mirror.request('POST', '/api/brief/rules', { token: mirror.token, body: { rule: { id: 'taxi', match: { scope: 'words', words: ['Kinderarzt'] }, remind } } });
  const refused = await save('Denk dran: Taxi vorbestellen und die Karte bei Lena holen, sie liegt im Flur!');
  assert.equal(refused.status, 400);
  assert.match(refused.text, /too long.*50 characters/);
  assert.equal((await save('Denk dran: Taxi vorbestellen!')).status, 200);
  assert.deepEqual((await mirror.cardText())[1], '15:00 Kinderarzt Ben U8 / Los gegen 14:30 · Denk dran: Taxi vorbestellen!');
  await mirror.remove('/api/brief/rules/taxi');
});

test('an answer that changes nothing yet shows the first card that it will change', async () => {
  await goTo('07:00');
  const { at, before, after } = await mirror.post('/api/brief/rules', { rule: { id: 'evening', match: { scope: 'words', words: ['Elternabend'] }, hide: true } });
  assert.equal(at, '2026-03-17T18:00:00.000Z', 'the evening before');
  assert.deepEqual([textOf(before).length, textOf(after)], [2, EVENING.slice(0, 1)]);
  const paused = await mirror.post('/api/brief/rules', { rule: { id: 'evening', enabled: false, match: { scope: 'words', words: ['Elternabend'] }, hide: true } });
  assert.deepEqual(paused.rules.map(({ enabled, hits }) => [enabled, hits]), [[false, 1]], 'changed, not added, and still says what it would hit');
  await mirror.remove('/api/brief/rules/evening');
});

test('an old rule with a letter to the AI shows only its reminder, and keeps the letter when it is saved, switched off or brought back', async () => {
  await goTo('07:00');
  const settings = await mirror.get('/api/config');
  const letter = 'Weise am Abend vorher darauf hin, dass ein Taxi bestellt werden muss. Warne bei Regen und halte den Text kurz und freundlich.';
  const reminder = 'Denk dran: Taxi vorbestellen!';
  const line = `15:00 Kinderarzt Ben U8 / Los gegen 14:30 · ${reminder}`;
  settings.services.context.eventHintRules = [{
    id: 'clinic', keywords: ['Kinderarzt'], prepNotes: letter, additionalInfo: letter, alternativeTransportOptions: [{ id: 'a', label: 'Taxi', showPolicy: 'always', reminderText: reminder }],
  }];
  const stored = JSON.parse(mirror.readFile('config.json'));
  stored.services.context.eventHintRules = settings.services.context.eventHintRules;
  fs.writeFileSync(`${mirror.dir}/config.json`, JSON.stringify(stored));
  await mirror.post('/api/config', settings);

  const texts = (rules) => rules.map(({ bring, remind, oldText }) => [bring, remind, oldText]);
  const kept = [[undefined, reminder, letter]];
  assert.equal((await mirror.cardText())[1], line);
  assert.deepEqual(texts((await mirror.get('/api/brief/rules')).rules), kept);
  await mirror.post('/api/config', await mirror.get('/api/config'));
  const [{ hits, ...rule }] = (await mirror.get('/api/brief/rules')).rules;
  assert.deepEqual(texts([rule]), kept);

  assert.deepEqual(texts((await mirror.post('/api/brief/rules', { rule: { ...rule, enabled: false } })).rules), kept);
  assert.deepEqual(texts((await mirror.post('/api/brief/rules', { rule })).rules), kept);
  await mirror.post('/api/config', await mirror.get('/api/config'));
  assert.equal((await mirror.cardText())[1], line);
  await mirror.remove('/api/brief/rules/clinic');
  assert.deepEqual(texts((await mirror.post('/api/brief/rules', { rule })).rules), kept);
  await mirror.remove('/api/brief/rules/clinic');
});

test('a word of the old lists is a rule as well: changed or deleted, it leaves the list', async () => {
  const settings = await mirror.get('/api/config');
  const lists = () => JSON.parse(mirror.readFile('config.json')).services.context.rules;
  const stored = JSON.parse(mirror.readFile('config.json'));
  stored.services.context.rules.neverShow = ['Kino', 'Friseur'];
  fs.writeFileSync(`${mirror.dir}/config.json`, JSON.stringify(stored));
  await mirror.post('/api/config', settings);

  const [cinema, hairdresser] = (await mirror.get('/api/brief/rules')).rules;
  assert.deepEqual([cinema, hairdresser].map(({ match, hide, hits }) => [match.words, hide, hits]), [[['Kino'], true, 1], [['Friseur'], true, 1]]);
  await mirror.remove(`/api/brief/rules/${encodeURIComponent(hairdresser.id)}`);
  assert.deepEqual(lists().neverShow, ['Kino']);
  const { rules } = await mirror.post('/api/brief/rules', { rule: { ...cinema, hide: false, pin: true } });
  assert.deepEqual(rules.map(({ match, hide, pin }) => [match.words, hide, pin]), [[['Kino'], undefined, true]]);
  assert.deepEqual(lists().neverShow, []);
  await mirror.remove(`/api/brief/rules/${encodeURIComponent(cinema.id)}`);
});

test('an old word for what is routine never silences a single entry, also after it was switched off or deleted and came back', async () => {
  await goTo('19:00');
  const settings = await mirror.get('/api/config');
  const stored = JSON.parse(mirror.readFile('config.json'));
  stored.services.context.rules.routineHints = ['Elternabend'];
  fs.writeFileSync(`${mirror.dir}/config.json`, JSON.stringify(stored));
  await mirror.post('/api/config', settings);
  await mirror.shows(EVENING);

  const save = (rule) => mirror.post('/api/brief/rules', { rule });
  const [{ hits, ...rule }] = (await mirror.get('/api/brief/rules')).rules;
  assert.deepEqual([rule.origin, rule.routine, hits], ['list', true, 0]);
  await save({ ...rule, enabled: false });
  const other = { id: 'other', origin: 'manual', createdAt: '', enabled: true, match: { scope: 'words', words: ['Zoo'] }, pin: true };
  await save(other);
  const switchedOn = await save({ ...rule, enabled: true });
  assert.deepEqual([textOf(switchedOn.after), await mirror.cardText()], [EVENING, EVENING]);
  assert.deepEqual(switchedOn.rules, [{ ...rule, hits }, { ...other, hits: 0 }], 'it is still known as an old word, and stands where it stood');
  await mirror.remove('/api/brief/rules/other');

  await mirror.remove(`/api/brief/rules/${encodeURIComponent(rule.id)}`);
  const undone = await save(rule);
  assert.deepEqual([textOf(undone.after), await mirror.cardText()], [EVENING, EVENING]);
  assert.deepEqual(undone.rules, [{ ...rule, hits }]);
  await mirror.remove(`/api/brief/rules/${encodeURIComponent(rule.id)}`);
});

test('a keyword of a profile is deleted in the profile', async () => {
  const household = await mirror.get('/api/household');
  household.members[1].tags = ['Elternabend'];
  await mirror.post('/api/household', household);
  await goTo('19:00');
  await mirror.shows([EVENING[0], 'Morgen 19:00 Lena: Elternabend 3b']);
  const [{ id }] = (await mirror.get('/api/brief/rules')).rules;
  const change = await mirror.request('POST', '/api/brief/rules', { token: mirror.token, body: { rule: { id, match: { scope: 'words', words: ['x'] }, hide: true } } });
  assert.equal(change.status, 400);
  const { rules, household: after } = await mirror.remove(`/api/brief/rules/${encodeURIComponent(id)}`);
  assert.deepEqual([rules, after.members[1].tags], [[], []]);
  assert.deepEqual((await mirror.get('/api/household')).members[1].tags, []);
  assert.deepEqual(await mirror.cardText(), EVENING);
});

test('a birthday that is saved in the household reaches the display, also when the brief says nothing about birthdays', async () => {
  const [household, settings] = [await mirror.get('/api/household'), await mirror.get('/api/config')];
  await goTo('19:00');
  Object.assign(household.members[0], { birthdate: '1984-03-20', allowAgeReveal: true });
  await mirror.post('/api/household', household);
  const next = async () => (await mirror.context()).birthdays[0];
  const birthday = { name: household.members[0].name, day: '2026-03-20', turning: 42 };
  assert.deepEqual(await next(), birthday);

  settings.services.context.signals.birthdays = false;
  await mirror.post('/api/config', settings);
  assert.deepEqual(await next(), birthday);
  settings.services.context.signals.birthdays = true;
  await mirror.post('/api/config', settings);
  household.members[0].birthdate = '';
  await mirror.post('/api/household', household);
  assert.equal((await next()).name, 'Mia');
});

test('keywords that are deleted at the same moment are all gone', async () => {
  const household = await mirror.get('/api/household');
  household.members[0].tags = ['Volleyball', 'Werkstatt', 'Skat', 'Chor'];
  await mirror.post('/api/household', household);
  const { rules } = await mirror.get('/api/brief/rules');
  assert.equal(rules.length, 4);
  await Promise.all(rules.map(({ id }) => mirror.remove(`/api/brief/rules/${encodeURIComponent(id)}`)));
  assert.deepEqual((await mirror.get('/api/household')).members[0].tags, []);
});

test('a rule that nobody can read is refused, and the key of the model stays where it is', async () => {
  const settings = await mirror.get('/api/config');
  settings.services.llm.apiKey = 'sk-KEEP-ME-123456';
  await mirror.post('/api/config', settings);
  const before = mirror.readFile('config.json');
  for (const rule of [undefined, null, 'Kino', {}, { match: null }, { match: { scope: 'words', words: [] } }, { match: { scope: 'all' }, hide: true }]) {
    const { status } = await mirror.request('POST', '/api/brief/rules', { token: mirror.token, body: { rule } });
    assert.equal(status, 400, JSON.stringify(rule));
  }
  assert.equal(mirror.readFile('config.json'), before);
  assert.equal((await mirror.request('DELETE', '/api/brief/rules/unknown', { token: mirror.token })).status, 404);

  const saved = await mirror.post('/api/brief/rules', { rule: { id: 'r', match: { scope: 'words', words: ['Kino'] }, hide: true } });
  assert.doesNotMatch(JSON.stringify(saved) + mirror.readFile('config.json'), /KEEP-ME/);
  assert.match(mirror.readFile('data/secrets.json'), /KEEP-ME-123456/);
  await mirror.remove('/api/brief/rules/r');
});

test('the live sources: how each one is doing, and a test on request', async () => {
  const { sources } = await mirror.get('/api/brief/sources');
  const byId = Object.fromEntries(sources.map((source) => [source.id, source]));
  assert.deepEqual([byId.transitous.state, byId.transitous.key, byId.googleRoutes.key], ['works', 'none', 'missing']);
  assert.ok(byId.transitous.callsToday > 0);
  assert.equal((await mirror.post('/api/brief/sources/openMeteo/test')).works, true);
  assert.equal((await mirror.request('POST', '/api/brief/sources/nobody/test', { token: mirror.token })).status, 404);
});

test('places: a town, or an address to the door, and the picked one is kept as it is', async () => {
  const [address] = (await mirror.get(`/api/brief/places?q=${encodeURIComponent('Osterstraße 20, Hamburg')}`)).places.filter(({ label }) => label.startsWith('Oster'));
  assert.deepEqual(address, {
    label: 'Osterstraße 20, 20259 Hamburg', address: 'Osterstraße 20, 20259 Hamburg', name: 'Hamburg', admin1: 'Hamburg', country: 'Deutschland',
    latitude: 53.576, longitude: 9.948, timezone: 'Europe/Berlin', picked: true,
  });
  mirror.network.answer = () => ({ results: [{ name: 'Kiel', admin1: 'Schleswig-Holstein', country: 'Deutschland', latitude: 54.32, longitude: 10.13, timezone: 'Europe/Berlin' }] });
  const [town] = (await mirror.get('/api/brief/places?q=Kiel')).places;
  assert.deepEqual([town.label, town.picked], ['Kiel, Schleswig-Holstein, Deutschland', undefined]);
  assert.deepEqual((await mirror.get('/api/brief/places?q=K')).places, []);
  assert.equal((await mirror.get('/api/brief/places?q=Kiel&for=weather')).places.length, 1);
  assert.deepEqual((await mirror.get(`/api/brief/places?q=${encodeURIComponent('Osterstraße 20, Hamburg')}&for=weather`)).places, [], 'the weather needs no door');
  mirror.network.answer = mirror.answerAsPlanned;

  const household = await mirror.get('/api/household');
  household.savedPlaces = [{ id: 'p1', name: 'Kinderarzt', address: address.address, location: address }];
  assert.deepEqual((await mirror.post('/api/household', household)).household.savedPlaces[0].location, address);
  household.savedPlaces[0].address = 'Kieler Straße 1, Hamburg';
  assert.equal((await mirror.post('/api/household', household)).household.savedPlaces[0].location, null, 'another address is another place');
  await mirror.post('/api/household', { ...household, savedPlaces: [] });
});

test('who flew three weeks ago is still away, and the calendar on the display starts yesterday as ever', async () => {
  const { timed } = createCalendar({ jonas: 'Jonas' });
  const feeds = mirror.calendars.feeds();
  mirror.calendars.set({
    feeds: {
      ...feeds,
      jonas: {
        name: 'Jonas',
        events: [
          timed('2026-02-24', '10:55', '19:45', 'LH 400 HAM - JFK', 'jonas'),
          timed('2026-03-15', '09:00', '10:00', 'Lauf', 'jonas'),
          timed('2026-03-16', '09:00', '10:00', 'Lauf', 'jonas'),
          timed('2026-03-20', '02:00', '09:15', 'LH 401 JFK - HAM', 'jonas'),
        ],
      },
    },
  });
  await goTo('07:00');
  assert.match((await mirror.cardText()).at(-1), /^~ Jonas ist in New York, zurück Freitag 09:15/);
  const { events } = await mirror.get('/api/display/calendar/events');
  assert.deepEqual(events.filter(({ calendarSummary }) => calendarSummary === 'Jonas').map(({ title }) => title), ['Lauf', 'LH 401 JFK - HAM']);
  mirror.calendars.set({ feeds });
});

test('while the outside world hangs, the display gets its card at once', async () => {
  mirror.network.answer = () => new Promise(() => {});
  await goTo('19:00');
  const started = performance.now();
  assert.deepEqual(await mirror.cardText(), EVENING);
  assert.ok(performance.now() - started < 200);
});

test('with every source down the card says what the calendar said last, and after six hours how old that is', async () => {
  mirror.calendars.set({ mode: 'fail' });
  mirror.network.answer = () => null;
  mirror.goTo(TUESDAY, '19:30');
  await mirror.sync();
  assert.deepEqual(await mirror.cardText(), EVENING);
  mirror.goTo('2026-03-18', '02:00');
  await mirror.sync();
  assert.match((await mirror.cardText()).at(-1), /^~ .*19:00/);
});

test('after a restart without a network the same card is there', async () => {
  mirror.goTo(TUESDAY, '19:30');
  await mirror.restart();
  await eventually(async () => assert.deepEqual(await mirror.cardText(), EVENING));
});
