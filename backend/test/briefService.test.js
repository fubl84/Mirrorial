const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createBriefService } = require('../src/brief/service');
const { normalizeHousehold } = require('../src/config/household');
const { normalizeConfig } = require('../src/settings/version1');
const { ProviderError } = require('../src/live/errors');
const { at, createCalendar, textOf } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');
const { cases } = require('./helpers/configCases');
const { httpError } = require('./helpers/fakeLlm');
const { fakeHttp, sample } = require('./helpers/live');
const { eventually } = require('./helpers/weekMirror');

// The brief over days: what it remembers, and what happens when something under it fails.

const MIN = 60000;
const TODAY = '2026-03-17';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena' });
const HOME = { label: 'Zuhause', address: 'Hamburg', location: households.assigned.home.location };
const NO_NETWORK = new ProviderError('network', 'ENOTFOUND');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-brief-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

//   model  (question) -> what the language model says, or an Error
const setup = ({ events = [], household = { ...households.assigned, home: HOME }, answer = NO_NETWORK, config = {}, model } = {}) => {
  const dir = fs.mkdtempSync(path.join(root, 'mirror-'));
  const world = {
    now: at(TODAY, '07:00'), events, household, http: fakeHttp((...asked) => (typeof world.answer === 'function' ? world.answer(...asked) : world.answer)), answer, log: [], sources: [], config, model, questions: [],
  };
  const load = (value) => async () => {
    await world.slowDisk;
    const loaded = value();
    if (loaded instanceof Error) throw loaded;
    return loaded;
  };
  const start = () => createBriefService({
    paths: { seen: path.join(dir, 'seen.json'), live: path.join(dir, 'live.json'), places: path.join(dir, 'places.json'), readings: path.join(dir, 'readings.json') },
    now: () => world.now,
    http: world.http,
    loadCalendar: load(() => ({ syncedAt: world.syncedAt, events: world.events, calendars: [], sources: world.sources })),
    loadConfig: load(() => normalizeConfig({ system: { displayLocale: 'de', timezone: 'Europe/Berlin' }, ...world.config })),
    loadHousehold: load(() => (world.household instanceof Error ? world.household : normalizeHousehold(world.household))),
    loadSecrets: load(() => (world.model ? { llm: { apiKey: 'sk-test' } } : {})),
    generateJson: async ({ prompt }) => {
      const question = JSON.parse(prompt);
      world.questions.push(question);
      const said = await world.model(question);
      if (said instanceof Error) throw said;
      return { text: typeof said === 'string' ? said : JSON.stringify(said) };
    },
    log: (text) => world.log.push(text),
  });
  let service = start();
  return {
    world,
    service: () => service,
    text: async () => textOf((await service.card()).card),
    goTo: (time, day = TODAY) => { world.now = at(day, time); },
    sync: async (synced) => {
      world.events = synced;
      world.now += MIN;
      world.syncedAt = new Date(world.now).toISOString();
      await service.build('test');
    },
    restart: () => { service = start(); },
    overwrite: (file, data) => fs.writeFileSync(path.join(dir, file), JSON.stringify(data)),
    memory: (file = 'seen.json') => fs.readFileSync(path.join(dir, file), 'utf8'),
    modeOf: (file) => fs.statSync(path.join(dir, file)).mode & 0o777,
  };
};

const cinema = (time) => ({ ...timed(TODAY, time, '22:30', 'Kino', 'lena'), id: 'cinema' });

test('a working day that finds no room on a full day is listed among what was left out', async () => {
  const { sync, service, text } = setup();
  await sync([
    timed(TODAY, '09:00', '10:00', 'Sprint Planung', 'jonas_work'), timed(TODAY, '13:00', '14:00', 'Budget', 'jonas_work'), timed(TODAY, '15:00', '16:00', 'Review', 'jonas_work'),
    timed(TODAY, '17:00', '17:30', 'Friseur', 'lena'), timed(TODAY, '18:00', '18:30', 'Yoga', 'lena'), timed(TODAY, '20:00', '22:00', 'Kino', 'lena'),
  ]);
  assert.deepEqual(await text(), ['17:00 Lena: Friseur', '18:00 Lena: Yoga', '20:00 Lena: Kino']);
  const { left } = await service().explain({});
  assert.deepEqual(left.filter(({ why }) => why.startsWith('no room')), [
    { entryId: null, title: 'Arbeit', start: '2026-03-17T08:00:00.000Z', why: 'no room: working_day, rank 4' },
  ]);
});

test('every entry of today and tomorrow that is not shown is explained, whatever day it began or ends', async () => {
  const { sync, service } = setup();
  await sync([
    allDay('2026-03-15', 5, 'Messe', 'lena'), timed('2026-03-16', '22:00', '23:30', 'Kino', 'lena'), timed('2026-03-16', '23:00', '23:59', 'Konzert', 'jonas'),
    { ...timed('2026-03-16', '21:00', '22:00', 'Nachtwanderung', 'jonas'), end: '2026-03-17T01:00:00.000Z' },
    { ...timed('2026-03-18', '22:00', '23:00', 'LH 2091 MUC - HAM', 'jonas'), end: '2026-03-19T05:00:00.000Z' }, timed('2026-03-19', '19:00', '20:00', 'Elternabend', 'lena'),
    timed('2026-03-18', '20:00', '21:00', 'Probetraining', 'lena'),
  ]);
  const { left } = await service().explain({});
  assert.deepEqual(left.map(({ title, why }) => `${title}: ${why}`), [
    'Messe: began on an earlier day', 'Nachtwanderung: began on an earlier day', 'LH 2091 MUC - HAM: speaks from 17:00 the evening before',
  ]);
});

test('a train in a calendar of work that stays in the house: the line says why nobody is asked about it', async () => {
  const train = timed(TODAY, '14:00', '16:00', 'ICE 905 nach Berlin', 'jonas_work');
  const role = (more) => ({ ...households.assigned, home: HOME, calendarRoles: { ...households.assigned.calendarRoles, jonas_work: { role: 'person', info: null, work: true, ...more } } });
  const unasked = async (household, llm = {}) => {
    const { sync, service } = setup({ household, config: { services: { llm } } });
    await sync([train]);
    return (await service().explain({})).lines.flatMap(({ evidence }) => evidence).filter(({ what }) => what === 'unasked');
  };
  assert.deepEqual(await unasked(role({ mayLeave: false })), [{ what: 'unasked', value: 'train', evidence: 'calendar', calendar: 'Jonas Arbeit', calendarId: 'jonas_work' }]);
  assert.deepEqual(await unasked(role({ mayLeave: true })), []);
  assert.deepEqual(await unasked(role({ mayLeave: false }), { privacyMode: 'local-only' }), [], 'then nobody is asked about any train');
});

test('after a save the page gets the new card and not the one from before, and the display does not wait', async () => {
  const { world, sync, service, text } = setup();
  await sync([timed(TODAY, '17:00', '17:30', 'Friseur', 'lena'), timed(TODAY, '18:00', '18:30', 'Yoga', 'lena')]);
  const disk = {};
  world.slowDisk = new Promise((resolve) => { disk.isRead = resolve; });
  world.config = { services: { context: { maxLines: 1 } } };
  service().build('settings');
  const explained = service().explain({});
  assert.equal((await text()).length, 2);
  disk.isRead();
  assert.equal((await explained).card.lines.length, 1);
});

test('an entry has moved when two reads of the calendar say so, also over a restart', async () => {
  const { sync, text, service, restart } = setup();
  await sync([cinema('20:00')]);
  await sync([cinema('20:30')]);
  await service().build('settings');
  assert.deepEqual(await text(), ['20:30 Lena: Kino'], 'building again is not reading again');
  restart();
  assert.deepEqual(await text(), ['20:30 Lena: Kino'], 'neither is starting again');
  await sync([cinema('20:30')]);
  const moved = ['20:30 Lena: Kino / Neu: 20:30 statt 20:00'];
  assert.deepEqual(await text(), moved);
  restart();
  assert.deepEqual(await text(), moved);
});

test('a damaged file of the brief counts as an empty one', async () => {
  const files = { 'seen.json': ['starts', 'workDayEnds', 'moved', 'journeys'], 'live.json': ['asks', 'sources'], 'places.json': ['place:x'], 'readings.json': ['readings', 'model'] };
  for (const [file, parts] of Object.entries(files)) {
    for (const damaged of [null, 7, [null], { x: null }]) {
      const { sync, text, service, restart, overwrite } = setup();
      overwrite(file, Object.fromEntries(parts.map((part) => [part, damaged])));
      restart();
      await sync([cinema('20:00')]);
      const what = `${file} ${JSON.stringify(damaged)}`;
      assert.deepEqual(await text(), ['20:00 Lena: Kino'], what);
      assert.equal((await service().explain({})).lines.length, 1, what);
      await eventually(() => assert.ok(service().sources(), what));
    }
  }
});

test('what a broken source delivered earlier is no second read', async () => {
  const { sync, text, world } = setup();
  const inFeed = (time) => [{ ...cinema(time), sourceId: 'feed' }];
  await sync(inFeed('20:00'));
  await sync(inFeed('20:30'));
  world.sources = [{ id: 'feed', stale: true }];
  await sync(inFeed('20:30'));
  assert.deepEqual(await text(), ['20:30 Lena: Kino']);
  world.sources = [{ id: 'feed', stale: false }];
  await sync(inFeed('20:30'));
  world.sources = [{ id: 'feed', stale: true }];
  await sync(inFeed('20:30'));
  assert.deepEqual(await text(), ['20:30 Lena: Kino / Neu: 20:30 statt 20:00'], 'and what was known stays');
});

// ---- trains ----

const TRAIN = timed(TODAY, '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas', { location: 'Hamburg Hbf' });
const BACK = timed('2026-03-19', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas');
const board = (row) => (url) => {
  if (url.endsWith('/geocode')) return sample('geocoderStation');
  if (!url.endsWith('/stoptimes')) return NO_NETWORK;
  const scheduledDeparture = new Date(at(TODAY, '08:36')).toISOString();
  return { stopTimes: [{ displayName: 'ICE 905', tripShortName: '905', realTime: true, place: { scheduledDeparture, departure: scheduledDeparture }, ...row }] };
};

test('a cancelled train took nobody to Berlin, also when the source is silent later', async () => {
  const { sync, text, goTo, world, restart, memory } = setup({ answer: board({ cancelled: true }) });
  await sync([TRAIN, BACK]);
  await eventually(async () => assert.match((await text()).join(), /ICE 905 nach Berlin.*Fällt aus/));
  await eventually(() => assert.match(memory(), /"cancelled":true/));
  world.answer = NO_NETWORK;
  restart();
  goTo('12:00');
  assert.doesNotMatch((await text()).join(), /ist in Berlin/);
});

test('a calendar that was never read is said, a calendar that is switched off is not', async () => {
  const { world, sync, text, service } = setup();
  const says = async (sources, events = []) => {
    world.sources = sources;
    await sync(events);
    return text();
  };
  const [READY, BROKEN, OFF] = [{ id: 'a', status: 'ready', lastSuccessAt: '2026-03-17T05:59:00.000Z' }, { id: 'b', status: 'error', error: 'refused' }, { id: 'c', status: 'disabled' }];
  assert.deepEqual(await says([]), []);
  assert.deepEqual(await says([OFF]), []);
  assert.deepEqual(await says([BROKEN]), ['~ Ein Kalender konnte noch nie gelesen werden']);
  assert.deepEqual(textOf((await service().card('en')).card), ['~ A calendar has never been read']);
  assert.deepEqual(await says([READY, BROKEN, OFF], [cinema('20:00')]), ['20:00 Lena: Kino', '~ Ein Kalender konnte noch nie gelesen werden']);
  assert.deepEqual(await says([READY, OFF], [cinema('20:00')]), ['20:00 Lena: Kino']);
});

test('a train that runs again after it was cancelled takes him there', async () => {
  const { sync, text, goTo, world, service, memory } = setup({ answer: board({ cancelled: true }) });
  await sync([TRAIN, BACK]);
  await eventually(() => assert.match(memory(), /"cancelled":true/));
  world.answer = board({});
  goTo('07:45');
  await service().build('time');
  await eventually(() => assert.match(memory(), /"cancelled":false/));
  world.answer = NO_NETWORK;
  goTo('08:30');
  assert.deepEqual(await text(), ['> 08:36 Jonas: ICE 905 nach Berlin'], 'the last answer is too old');
  goTo('12:00');
  assert.deepEqual(await text(), ['~ Jonas ist in Berlin, zurück Donnerstag 19:26']);
});

test('what a source said about a train does not count for the next one that the family writes into the same entry', async () => {
  const { sync, text, goTo, memory } = setup({ answer: board({ cancelled: true }) });
  await sync([TRAIN, BACK]);
  await eventually(() => assert.match(memory(), /"cancelled":true/));
  const next = { ...timed(TODAY, '10:36', '12:24', 'ICE 907 Hamburg - Berlin', 'jonas', { location: 'Hamburg Hbf' }), id: TRAIN.id };
  await sync([next, BACK]);
  await sync([next, BACK]);
  assert.deepEqual(await text(), ['10:36 Jonas: ICE 907 nach Berlin']);
  goTo('12:30');
  assert.deepEqual(await text(), ['~ Jonas ist in Berlin, zurück Donnerstag 19:26']);
});

test('a train that was not cancelled did take him there', async () => {
  const { sync, text, goTo } = setup({ answer: board({}) });
  await sync([TRAIN, BACK]);
  goTo('12:00');
  assert.deepEqual(await text(), ['~ Jonas ist in Berlin, zurück Donnerstag 19:26']);
});

test('a train on its way home is there when its arrival says so, not when it left, whatever the station is called', async () => {
  const [left, planned] = [at(TODAY, '17:38'), at(TODAY, '19:26')].map((ms) => new Date(ms).toISOString());
  const later = (iso, minutes) => new Date(Date.parse(iso) + minutes * MIN).toISOString();
  const { sync, text, goTo, service, world } = setup({
    answer: (url) => {
      if (url.endsWith('/geocode')) return sample('geocoderStation').map((hit) => ({ ...hit, name: hit.name.replace('Hamburg', 'Berlin') }));
      if (url.endsWith('/stoptimes')) return { stopTimes: [{ displayName: 'ICE 802', tripShortName: '802', realTime: true, place: { scheduledDeparture: left, departure: later(left, 10) } }] };
      if (url.endsWith('/trip')) return { legs: [{ intermediateStops: [], to: { name: 'Hamburg Hauptbahnhof', scheduledArrival: planned, arrival: later(planned, 48) } }] };
      return NO_NETWORK;
    },
  });
  await sync([timed(TODAY, '17:38', '19:26', 'ICE 802 von Berlin Hbf nach Hamburg Hbf', 'jonas', { location: 'Berlin Hbf' })]);
  goTo('17:30');
  await service().build('time');
  const says = (delay) => eventually(async () => assert.deepEqual((await text()).map((line) => line.replace('> ', '')), [`19:26 Jonas: ICE 802 aus Berlin kommt an / Etwa ${delay} statt 19:26`]));
  await says('19:36');
  goTo('18:00');
  await service().build('time');
  await says('20:14');
  world.now = at(TODAY, '18:15');
  await says('20:14');
});

// ---- the language model that reads notes ----

const WITH_MODEL = { services: { llm: { enabled: true, provider: 'anthropic', model: 'claude-haiku-5-5', privacyMode: 'full' } } };
const HIKE = { ...timed(TODAY, '08:15', '13:00', 'Wandertag', 'lena', { description: 'Treffpunkt 7:45 Uhr am Nordeingang. Bitte Regenkleidung und Lunchpaket einpacken!' }), id: 'hike' };
const readsHike = ({ entries }) => ({
  items: entries.map(({ id }) => ({ id, bring: ['Regenkleidung', 'Lunchpaket'], meet: 'Treffpunkt 7:45 Uhr', outdoor: false, outdoor_quote: '', who: [], namesake: false })),
});
const UNREAD = ['> 08:15 Lena: Wandertag'];
const READ = ['> 08:15 Lena: Wandertag / Treffen um 07:45 · Regenkleidung und Lunchpaket mitnehmen'];

test('what a model reads in the notes joins the card later, and is asked once, also over a restart and with another start', async () => {
  let answer;
  const { sync, text, world, restart, memory, modeOf, goTo } = setup({ config: WITH_MODEL, model: (question) => new Promise((resolve) => { answer = () => resolve(readsHike(question)); }) });
  await sync([HIKE]);
  assert.deepEqual(await text(), UNREAD, 'the card does not wait for it');
  await eventually(() => assert.equal(world.questions.length, 1));
  answer();
  await eventually(async () => assert.deepEqual(await text(), READ));

  assert.equal(modeOf('readings.json'), 0o600);
  assert.doesNotMatch(memory('readings.json'), /Wandertag|Nordeingang|sk-test/, 'it keeps what was taken from the notes, not the notes');
  restart();
  assert.deepEqual(await text(), READ);
  await sync([HIKE]);
  goTo('07:10');
  await sync([{ ...HIKE, id: 'hike-again' }]);
  assert.deepEqual(await text(), READ);
  assert.equal(world.questions.length, 1);
});

test('a model that hangs, fails or talks nonsense changes nothing', async () => {
  const cases = [
    () => new Promise(() => {}), () => httpError(500), () => httpError(401), () => new Error('socket hang up'), () => 'Gerne! Hier ist Ihre Zusammenfassung.', () => '{"items": [{"id": "e1", "bring": ["Regen',
    () => null, () => [], () => ({ items: [null, 7, { id: 'e1', bring: 'Regenkleidung', meet: 745, who: { m1: true } }] }), () => ({ items: [{ id: 'e1', bring: ['Reisepass'], meet: '7:30', outdoor: true, outdoor_quote: 'im Garten', who: ['M9'], namesake: true }] }),
  ];
  for (const model of cases) {
    const { sync, text, world, service } = setup({ config: WITH_MODEL, model });
    await sync([HIKE]);
    await eventually(() => assert.equal(world.questions.length, 1));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    await sync([HIKE]);
    assert.deepEqual(await text(), UNREAD, `${model}`);
    assert.equal(world.questions.length, 1, `not asked again a minute later: ${model}`);
    assert.equal((await service().sources()).find(({ id }) => id === 'model').callsToday, 1);
  }
});

test('without permission no model is asked, and what it read before leaves the card', async () => {
  const { sync, text, world } = setup({ config: WITH_MODEL, model: readsHike });
  await sync([HIKE]);
  await eventually(async () => assert.deepEqual(await text(), READ));
  for (const change of [{ enabled: false }, { privacyMode: 'off' }, { privacyMode: 'local-only' }]) {
    world.config = { services: { llm: { ...WITH_MODEL.services.llm, ...change } } };
    await sync([HIKE, { ...HIKE, id: 'other', title: 'Radtour', start: new Date(at(TODAY, '14:00')).toISOString(), end: new Date(at(TODAY, '15:00')).toISOString() }]);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    assert.deepEqual([await text(), world.questions.length], [[...UNREAD, '14:00 Lena: Radtour'], 1], JSON.stringify(change));
  }
});

test('a guess of the model about who is meant is a question to the family, never a line', async () => {
  const model = ({ entries }) => ({ items: entries.map(({ id }) => ({ id, bring: [], meet: '', outdoor: false, outdoor_quote: '', who: ['M1'], namesake: false })) });
  const { sync, text, world, service } = setup({ config: WITH_MODEL, model, household: { ...households.assigned, home: HOME, calendarRoles: { family: { role: 'shared' } } } });
  const calendar = createCalendar({ family: 'Familie' });
  await sync([calendar.timed(TODAY, '18:00', '19:00', 'Elternabend', 'family')]);
  await eventually(() => assert.equal(world.questions.length, 1));
  await eventually(async () => assert.deepEqual((await service().questions())[0].suggested, ['m1']));
  assert.deepEqual(await text(), ['18:00 Elternabend']);
});

// ---- places ----

test('coordinates of an old first hit are not taken for the door of a saved place', async () => {
  const school = { id: 'p1', name: 'Musikschule', address: 'Rathausmarkt 1, Hamburg', location: { latitude: 60, longitude: 10 } };
  const household = { ...households.assigned, home: { ...HOME, address: 'Rathausmarkt 19, Hamburg' }, savedPlaces: [school] };
  const lesson = timed(TODAY, '15:00', '16:00', 'Vorspiel', 'lena', { location: 'Musikschule' });
  const { sync, world } = setup({ household, answer: (url) => (url.endsWith('/geocode') ? sample('geocoderAddress') : NO_NETWORK) });
  await sync([lesson]);
  await eventually(() => assert.ok(world.http.requests.some(({ url }) => url.endsWith('/plan'))));
  const { params: { fromPlace, toPlace } } = world.http.requests.find(({ url }) => url.endsWith('/plan'));
  assert.deepEqual([fromPlace, toPlace], ['53.549891,9.9932559', '53.5502503,9.992872']);
});

test('no place is asked for in the mode that keeps everything in the house', async () => {
  const { sync, service, world } = setup({
    household: { ...households.assigned, home: { ...HOME, address: 'Rathausmarkt 19, Hamburg' } }, config: { services: { llm: { privacyMode: 'local-only' } } },
  });
  await sync([TRAIN]);
  assert.deepEqual(await service().findPlaces('Rathausmarkt 1, Hamburg'), []);
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  assert.deepEqual(world.http.requests.filter(({ url }) => /geocod|stoptimes|plan/.test(url)), []);
});

test('a town for the weather is found in that mode too, and an address in its field goes to nobody', async () => {
  const { sync, service, world } = setup({
    config: { services: { llm: { privacyMode: 'local-only' } } },
    answer: (url) => (url.includes('geocoding-api.open-meteo') ? { results: [{ name: 'Kiel', country: 'Deutschland', latitude: 54.32, longitude: 10.13, timezone: 'Europe/Berlin' }] } : NO_NETWORK),
  });
  await sync([]);
  const asked = () => world.http.requests.filter(({ url }) => /geocod/.test(url)).map(({ params }) => params.name ?? params.text);
  const find = (text) => service().findPlaces(text, { isForWeather: true });
  assert.deepEqual((await find('Kiel')).map(({ label }) => label), ['Kiel, Deutschland']);
  assert.deepEqual(await find('Rathausmarkt 1, Hamburg'), []);
  assert.deepEqual(asked(), ['Kiel']);
});

// ---- when something fails ----

test('a household that cannot be read does not turn a private calendar into a public one', async () => {
  const household = { ...households.assigned, calendarRoles: { lena: { role: 'ignore' } } };
  const { sync, text, world, service } = setup({ household: new Error('Unexpected end of JSON input') });
  world.events = [cinema('20:00')];
  await assert.rejects(service().card(), { status: 503 });
  world.household = household;
  assert.deepEqual(await text(), [], 'readable again');
  world.household = new Error('Unexpected end of JSON input');
  await sync([cinema('20:00')]);
  assert.deepEqual(await text(), []);
  assert.match(world.log.join('\n'), /could not build \(test\): Unexpected end/);
});

test('every config that was ever stored builds a card', async () => {
  for (const [name, config] of Object.entries(cases)) {
    const { sync, service } = setup({ config });
    await sync([cinema('20:00')]);
    const { card: { lines } } = await service().card();
    assert.equal(lines.length, 1, name);
  }
});

test('while it runs it asks the sources every minute, reads the files every 15 minutes, and survives a disk that is full', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.method(fs.promises, 'open', async () => { throw new Error('ENOSPC'); });
  const { world, service, text, goTo } = setup({ events: [cinema('20:00')], answer: (url) => (url.includes('open-meteo') ? sample('openMeteo') : NO_NETWORK) });
  const asked = () => world.http.requests.filter(({ url }) => url.includes('open-meteo')).length;
  const passes = async (minutes) => {
    world.now += minutes * MIN;
    t.mock.timers.tick(MIN);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
  };
  service().start();
  await eventually(() => assert.equal(asked(), 1));
  world.events = [cinema('20:15')];
  await passes(14);
  assert.deepEqual([asked(), await text()], [1, ['20:00 Lena: Kino']]);
  await passes(1);
  assert.deepEqual(await text(), ['20:15 Lena: Kino']);
  await passes(46);
  await eventually(() => assert.equal(asked(), 2, 'the weather of an hour ago'));
  service().stop();
  await passes(120);
  goTo('07:00', '2026-03-18');
  assert.equal(asked(), 2);
  assert.ok(world.log.some((line) => /ENOSPC/.test(line)));
});
