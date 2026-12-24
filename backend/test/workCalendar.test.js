const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createBriefService } = require('../src/brief/service');
const { normalizeHousehold } = require('../src/config/household');
const { normalizeConfig } = require('../src/settings/version1');
const { at, createCalendar, textOf } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');
const { fakeHttp, sample } = require('./helpers/live');
const { eventually } = require('./helpers/weekMirror');

// A calendar of work stays in the house until the family says that it may leave: nothing of it goes to the AI, to a map or to a
// timetable. Every request of the brief is written down here.

const TODAY = '2026-03-17';
const MODES = ['full', 'cloud-redacted', 'local-only', 'off'];
const { timed } = createCalendar({ family: 'Familie', jonas_work: 'Jonas Arbeit', roster: 'Dienstplan' });

const AT_HOME = [
  timed(TODAY, '15:00', '15:40', 'Zahnarzt', 'family', { location: 'Osterstraße 20, 20259 Hamburg', description: 'Bitte Impfpass mitbringen' }),
  timed(TODAY, '18:00', '19:30', 'Elternabend 3b', 'family', { description: 'Bitte Stift mitbringen' }),
];
const MEETING = timed(TODAY, '11:00', '12:00', 'Projekt Nordlicht', 'jonas_work', { location: 'Hafenstraße 12, 22767 Hamburg', description: 'Bitte Vertragsentwurf mitbringen' });
const TRAIN = timed(TODAY, '13:10', '14:20', 'ICE 1508 nach Kassel', 'jonas_work', { location: 'Hannover Hbf' });
const FLIGHT = timed(TODAY, '09:35', '10:45', 'LH 2070 HAM - MUC', 'jonas_work');
const AT_WORK = [MEETING, TRAIN, FLIGHT];

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-work-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));

const [hit] = sample('geocoderAddress');
const placeOf = (street, houseNumber, zip, lat, lon) => ({ ...hit, name: `${street} ${houseNumber}`, street, houseNumber, zip, lat, lon });
const PLACES = [placeOf('Lindenallee', '7', '20259', 53.571, 9.951), placeOf('Osterstraße', '20', '20259', 53.576, 9.948), placeOf('Hafenstraße', '12', '22767', 53.546, 9.957)];
const answer = (url, { params }) => {
  if (/geocode/.test(url)) return params.type === 'STOP' ? sample('geocoderStation') : PLACES;
  if (/plan$/.test(url)) return { direct: [], itineraries: [{ startTime: new Date(Date.parse(params.time) - 1800000).toISOString(), endTime: params.time, legs: [{ mode: 'BUS', displayName: '4', realTime: false, from: { departure: params.time } }] }] };
  return new Error('no answer');
};
// The model finds what the notes ask for.
const read = ({ entries }) => ({
  items: entries.map(({ id, notes = '' }) => ({
    id, outdoor: false, outdoor_quote: '', who: [], namesake: false, meet: '', bring: ['Impfpass', 'Stift', 'Vertragsentwurf'].filter((thing) => notes.includes(thing)),
  })),
});

const setup = ({ events, privacyMode = 'full', roles = {} }) => {
  const dir = fs.mkdtempSync(path.join(root, 'mirror-'));
  const world = { events, roles, questions: [], now: at(TODAY, '08:00'), wait: null };
  const http = fakeHttp(async (...question) => {
    await world.wait;
    return answer(...question);
  });
  const service = createBriefService({
    paths: Object.fromEntries(['seen', 'live', 'places', 'readings'].map((name) => [name, path.join(dir, `${name}.json`)])),
    now: () => world.now,
    http,
    loadCalendar: async () => ({ syncedAt: new Date(world.now).toISOString(), events: world.events, calendars: [], sources: [] }),
    loadConfig: async () => normalizeConfig({
      system: { displayLocale: 'de', timezone: 'Europe/Berlin' }, services: { llm: { enabled: true, provider: 'anthropic', model: 'claude-haiku-5-5', privacyMode }, transport: { enabled: true, provider: 'aviationstack' } },
    }),
    loadHousehold: async () => normalizeHousehold({ ...households.assigned, home: { ...households.assigned.home, address: 'Lindenallee 7, 20259 Hamburg' }, calendarRoles: { ...households.assigned.calendarRoles, ...world.roles } }),
    loadSecrets: async () => ({ llm: { apiKey: 'sk-test' }, transport: { apiKey: 'flights-test' } }),
    generateJson: async ({ prompt }) => {
      world.questions.push(JSON.parse(prompt));
      return { text: JSON.stringify(read(world.questions.at(-1))) };
    },
    log: () => {},
  });
  // Everything that left the house, once each and in the same order.
  const left = () => [...new Set([
    ...http.requests.map(({ url, params, body }) => JSON.stringify([url, params, body])),
    ...world.questions.flatMap(({ entries }) => entries.map(({ id, ...entry }) => JSON.stringify(['ai', entry]))),
  ])].sort();
  // Until nothing new comes for a while.
  const settle = async () => {
    await service.build('test');
    let count = -1;
    let quiet = 0;
    await eventually(async () => {
      const now = left().length;
      quiet = now === count ? quiet + 1 : 0;
      count = now;
      await new Promise((resolve) => { setTimeout(resolve, 40); });
      assert.ok(quiet >= 5); // once is not enough on a busy computer, which takes longer from one question to the next
    });
    return left();
  };
  return { world, build: () => service.build('test'), requests: http.requests, settle, text: async () => textOf((await service.card()).card).join('\n') };
};
const mayLeave = { jonas_work: { role: 'person', work: true, mayLeave: true } };
const SAID = /Nordlicht|Vertragsentwurf|Hafenstra|22767|53\.546|1508|Kassel|Hannover|2070/;

for (const privacyMode of MODES) {
  test(`in "${privacyMode}" the world hears the same as from a family without a calendar of work`, async () => {
    const without = await setup({ events: AT_HOME, privacyMode }).settle();
    const withWork = await setup({ events: [...AT_WORK, ...AT_HOME], privacyMode }).settle();
    assert.deepEqual(withWork, without);
    assert.ok(without.length > 0);
    const called = await setup({ events: [...AT_WORK.map((event) => ({ ...event, calendarId: 'roster', calendarSummary: 'Dienstplan' })), ...AT_HOME], privacyMode }).settle();
    assert.deepEqual(called, without, 'nobody has said yet that it is one, only its name does');
  });
}

test('when it may leave, it is asked about like every other calendar: by what may leave the house at all', async () => {
  const saidIn = async (privacyMode) => (await setup({ events: [...AT_WORK, ...AT_HOME], privacyMode, roles: mayLeave }).settle()).filter((request) => SAID.test(request));
  const full = (await saidIn('full')).join('\n');
  [/ai.*"title":"Projekt Nordlicht","notes":"Bitte Vertragsentwurf mitbringen"/, /geocode.*Hafenstraße 12/, /geocode.*Hannover Hbf/, /LH2070/].forEach((said) => assert.match(full, said));
  const titles = (await saidIn('cloud-redacted')).join('\n');
  assert.match(titles, /LH2070/);
  assert.doesNotMatch(titles, /Vertragsentwurf|Hafenstraße/);
  assert.deepEqual([await saidIn('local-only'), await saidIn('off')], [[], []]);
});

test('switched off again, what the AI had read is gone from the card, and nothing new is asked', async () => {
  const { world, settle, text } = setup({ events: [{ ...MEETING, start: TRAIN.start, end: TRAIN.end }], roles: mayLeave });
  world.now = at(TODAY, '12:30');
  const asked = await settle();
  await settle(); // the reading leads to one more look
  assert.match(await text(), /Projekt Nordlicht.*Vertragsentwurf/);
  world.roles = { jonas_work: { role: 'person', work: true, mayLeave: false } };
  const later = await settle();
  assert.deepEqual(later.filter((request) => !asked.includes(request) && SAID.test(request)), []);
  assert.doesNotMatch(await text(), /Vertragsentwurf|Los/);
});

test('an appointment that the family has in its own calendar as well keeps its way, and the AI still does not read it', async () => {
  const [dentist] = AT_HOME;
  const copy = timed(TODAY, '15:00', '15:40', 'Zahnarzt', 'jonas_work', { location: dentist.location, description: 'Bitte Akte Nordlicht mitbringen' });
  for (const events of [[dentist, copy], [copy, dentist]]) {
    const { settle, text } = setup({ events });
    const said = await settle();
    assert.deepEqual(said.filter((request) => /"ai"|Nordlicht/.test(request)), []);
    assert.match(await text(), /15:00 .*Zahnarzt.*Los gegen/);
  }
});

test('who comes from a meeting that stays in the house does not get a time to leave from home', async () => {
  const before = timed(TODAY, '14:00', '14:45', 'Projekt Nordlicht', 'jonas_work', { location: MEETING.location });
  const pickup = timed(TODAY, '15:00', '15:40', 'Jonas Zahnarzt', 'family', { location: 'Osterstraße 20, 20259 Hamburg' });
  const { settle, text } = setup({ events: [before, pickup] });
  assert.deepEqual((await settle()).filter((request) => /plan"/.test(request)), []);
  assert.doesNotMatch(await text(), /Los/);
  const allowed = setup({ events: [before, pickup], roles: mayLeave });
  assert.match((await allowed.settle()).join('\n'), /"fromPlace":"53\.546,9\.957","toPlace":"53\.576,9\.948"/);
  // The map knows the place of the meeting, because the family goes there in the evening.
  const cinema = timed(TODAY, '19:00', '21:00', 'Jonas Kino', 'family', { location: MEETING.location });
  const ways = (await setup({ events: [before, pickup, cinema] }).settle()).filter((request) => /plan"/.test(request));
  assert.equal(ways.length, 1);
  assert.match(ways[0], /"toPlace":"53\.546,9\.957"/);
});

test('nothing is looked up of a calendar that is not in the brief', async () => {
  for (const role of [{ role: 'ignore' }, { role: 'info', info: 'other' }]) {
    const { settle } = setup({ events: AT_WORK, roles: { jonas_work: role } });
    assert.deepEqual((await settle()).filter((request) => SAID.test(request)), [], role.role);
  }
});

test('when it is switched off while the map is slow, the map is not asked for the next place', async () => {
  const { world, build, requests, settle } = setup({ events: AT_WORK, roles: mayLeave });
  let goesOn;
  world.wait = new Promise((resolve) => { goesOn = resolve; });
  await build();
  await eventually(async () => assert.match(requests[0].params.text, /Lindenallee/));
  world.roles = { jonas_work: { role: 'person', work: true, mayLeave: false } };
  await build();
  goesOn();
  assert.deepEqual((await settle()).filter((request) => !request.startsWith('["ai"') && SAID.test(request)), []);
});
