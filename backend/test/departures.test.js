const test = require('node:test');
const assert = require('node:assert/strict');
const { ProviderError } = require('../src/live/errors');
const { createDepartures } = require('../src/departures/service');
const { createStops } = require('../src/departures/stops');
const { row } = require('./helpers/board');
const { fakeHttp, sample } = require('./helpers/live');

// How Transitous is asked for the departures and for the stops, with a clock and a network of its own. What is made of an answer
// is in departuresBoard.test.js, the routes are in httpDepartures.test.js.

const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const START = Date.parse('2026-03-18T07:02:00+01:00'); // a Wednesday
const STERN = { name: 'Am Stern', town: 'Bremen', lat: 53.0897, lon: 8.8372 };
const HBF = { name: 'Hbf', town: 'Bremen', lat: 53.08348, lon: 8.81383 };

const isoAt = (time) => new Date(time).toISOString();
const inMinutes = (minutes, more) => row({ at: isoAt(START + minutes * MIN), line: '6', to: 'Universität', ...more });
const answerOf = (...rows) => ({ stopTimes: rows });
const trouble = (kind, message = kind, more = {}) => new ProviderError(kind, message, more);

// `world.answer` is what the network says next.
const start = ({ at = START, answer = () => answerOf(inMinutes(5), inMinutes(15), inMinutes(25), inMinutes(400)), zone = 'Europe/Berlin' } = {}) => {
  const world = { at, answer, log: [] };
  const http = fakeHttp((url, options) => world.answer(options.params, url));
  const departures = createDepartures({ http, now: () => world.at, readZone: async () => zone, log: (line) => world.log.push(line) });
  return Object.assign(world, departures, { asked: http.requests, wait: (time) => { world.at += time; } });
};
const refuses = (facts = {}) => (error) => {
  assert.deepEqual([error.status, error.code], [503, 'network']);
  assert.deepEqual({ ...error.facts, ...facts }, error.facts);
  return true;
};

test('a question says where the stop is and since when, and nothing of the family', async () => {
  const mirror = start();
  await mirror.read(STERN, []);
  const [{ url, params, headers }] = mirror.asked;
  assert.equal(url, 'https://api.transitous.org/api/v5/stoptimes');
  assert.deepEqual(params, {
    center: '53.0897,8.8372', radius: 100, time: '2026-03-18T06:02:00.000Z', window: 7200, n: 30, withAlerts: false, language: 'de',
  });
  assert.equal(headers, undefined);
});

test('two displays, two tiles and other lines for one stop: one question in five minutes', async () => {
  const mirror = start();
  await Promise.all([mirror.read(STERN, []), mirror.read(STERN, []), mirror.read(STERN, [{ id: '6', to: [] }]), mirror.read({ ...STERN, name: 'Bremen Am Stern' }, [])]);
  assert.equal(mirror.asked.length, 1);
  mirror.wait(2 * MIN);
  const { nextIn, at } = await mirror.read(STERN, []);
  assert.deepEqual([nextIn, at], [180, isoAt(START)]);
  mirror.wait(3 * MIN - 1);
  await mirror.read(STERN, []);
  assert.equal(mirror.asked.length, 1);
  mirror.wait(1);
  assert.equal((await mirror.read(STERN, [])).at, isoAt(START + 5 * MIN));
  assert.equal(mirror.asked.length, 2);
  await mirror.read(HBF, []);
  assert.equal(mirror.asked.length, 3, 'another stop is another question');
});

test('a whole day is 288 questions, however often the displays ask', async () => {
  const mirror = start();
  for (let second = 0; second < 24 * 3600; second += 20) {
    mirror.at = START + second * SECOND;
    await mirror.read(STERN, []);
  }
  assert.equal(mirror.asked.length, 288);
});

test('what has left is not there any more, also between two questions, and what leaves tomorrow is not there yet', async () => {
  const late = () => answerOf(inMinutes(-10, { late: 12, to: 'Flughafen', turn: 1 }), inMinutes(5), inMinutes(15), inMinutes(11 * 60), inMinutes(13 * 60));
  const mirror = start({ answer: late });
  const minutes = async () => (await mirror.read(STERN, [])).departures.map(({ at }) => (Date.parse(at) - START) / MIN);
  assert.deepEqual(await minutes(), [2, 5, 15, 660], 'the late one has not left yet');
  mirror.wait(4 * MIN);
  assert.deepEqual(await minutes(), [5, 15, 660]);
});

test('without an answer the last one stays and says that it is old, and there are not more questions', async () => {
  const mirror = start();
  await mirror.read(STERN, []);
  mirror.answer = () => trouble('network', 'HTTP 502');
  mirror.wait(5 * MIN);
  const kept = await mirror.read(STERN, []);
  assert.deepEqual([kept.at, kept.isOld, kept.departures.length, kept.nextIn], [isoAt(START), false, 4, 300]);
  mirror.wait(10 * MIN);
  const old = await mirror.read(STERN, []);
  assert.deepEqual([old.at, old.isOld, old.departures.length], [isoAt(START), true, 3]);
  assert.equal(mirror.asked.length, 3);
  mirror.answer = () => answerOf(inMinutes(30));
  mirror.wait(5 * MIN);
  const fresh = await mirror.read(STERN, []);
  assert.deepEqual([fresh.isOld, fresh.departures.length], [false, 1]);
});

test('without a network it tries again soon, because no question has reached anybody', async () => {
  const mirror = start({ answer: () => trouble('network', 'ENOTFOUND') });
  await assert.rejects(mirror.read(STERN, []), refuses({ nextIn: 30 }));
  mirror.wait(30 * SECOND);
  mirror.answer = () => trouble('network', 'ERR_CANCELED'); // too late, but they had the question
  await assert.rejects(mirror.read(STERN, []), refuses({ nextIn: 300 }));
  mirror.wait(4 * MIN);
  await assert.rejects(mirror.read(STERN, []), refuses({ nextIn: 60 }));
  assert.equal(mirror.asked.length, 2);
});

test('when Transitous says that it is too much, no stop is asked for until its time is over', async () => {
  const mirror = start({ answer: () => trouble('limit', 'HTTP 429', { retryAfterMs: 2 * HOUR }) });
  await assert.rejects(mirror.read(STERN, []), refuses({ nextIn: 7200 }));
  await assert.rejects(mirror.read(HBF, []), refuses({ nextIn: 7200 }));
  await assert.rejects(mirror.lines(HBF), refuses());
  mirror.wait(2 * HOUR - 1);
  await assert.rejects(mirror.read(STERN, []), refuses({ nextIn: 1 }));
  assert.equal(mirror.asked.length, 1);
  mirror.answer = () => answerOf(row({ at: isoAt(mirror.at + 9 * MIN), line: '6', to: 'Universität' }));
  mirror.wait(1);
  assert.equal((await mirror.read(STERN, [])).departures.length, 1);
});

test('an answer that nobody can read counts as none, and the log does not say where the stop is', async () => {
  for (const answer of [() => ({ error: 'no stop at 53.0897,8.8372' }), () => ({ stopTimes: [{ place: null }] }), () => new Error('53.0897,8.8372'), () => trouble('format', 'HTTP 422')]) {
    const mirror = start({ answer });
    await assert.rejects(mirror.read(STERN, []), (error) => refuses({ nextIn: 1800 })(error) && !/53|8\.83|Stern/.test(error.message));
    assert.equal(mirror.log.length, 1);
    assert.doesNotMatch(mirror.log.join(), /53\.|8\.83|Stern/);
  }
});

test('nothing leaves: an empty answer is an answer', async () => {
  const mirror = start({ answer: () => answerOf() });
  assert.deepEqual(await mirror.read(STERN, []), { at: isoAt(START), isOld: false, nextIn: 300, departures: [] });
});

test('over midnight and in the nights of the time change each one is there once and in its order', async () => {
  const nights = {
    midnight: '2026-03-18T23:30:00+01:00',
    'an hour is missing': '2026-03-29T01:30:00+01:00',
    'an hour comes twice': '2026-10-25T02:30:00+02:00',
  };
  for (const [name, time] of Object.entries(nights)) {
    const from = Date.parse(time);
    const leaves = [10, 40, 70, 100];
    const mirror = start({ at: from, answer: () => answerOf(...leaves.map((minutes) => row({ at: isoAt(from + minutes * MIN), line: 'N6', to: 'Universität', number: `${minutes}` }))) });
    const { departures } = await mirror.read(STERN, []);
    assert.deepEqual(departures.map(({ at }) => (Date.parse(at) - from) / MIN), leaves, name);
  }
});

test('the lines to choose from are those of now and those of the next working morning', async () => {
  const morning = isoAt(Date.parse('2026-03-19T07:00:00+01:00'));
  const answer = ({ time }) => (time === morning ? answerOf(row({ at: morning, line: '10', to: 'Gröpelingen' })) : answerOf(inMinutes(5)));
  const mirror = start({ answer });
  const both = [{ line: '6', ways: [['Universität']] }, { line: '10', ways: [['Gröpelingen']] }];
  assert.deepEqual(await mirror.lines(STERN), both);
  assert.deepEqual(mirror.asked.map(({ params }) => params.time), [isoAt(START), morning]);
  await mirror.lines(STERN);
  await mirror.read(STERN, []);
  assert.equal(mirror.asked.length, 2, 'the tile and the page share the answer');
  mirror.wait(6 * MIN);
  await mirror.lines(STERN);
  assert.equal(mirror.asked.length, 3, 'the morning is known for hours');
});

test('on a Friday the next working morning is Monday, by the clock of the mirror and also when that is another one by then', async () => {
  const morningFrom = async (at, zone) => {
    const mirror = start({ at: Date.parse(at), zone });
    await mirror.lines(STERN);
    return mirror.asked[1].params.time;
  };
  assert.equal(await morningFrom('2026-03-27T20:00:00+01:00', 'Europe/Berlin'), '2026-03-30T05:00:00.000Z', 'summer time begins on that Sunday');
  assert.equal(await morningFrom('2026-10-23T20:00:00+02:00', 'Europe/Berlin'), '2026-10-26T06:00:00.000Z');
  assert.equal(await morningFrom('2026-03-18T23:30:00-07:00', 'America/Los_Angeles'), '2026-03-19T14:00:00.000Z');
});

test('without the morning there are the lines of now', async () => {
  const mirror = start({ answer: ({ time }) => (time === isoAt(START) ? answerOf(inMinutes(5)) : trouble('network', 'HTTP 500')) });
  assert.deepEqual(await mirror.lines(STERN), [{ line: '6', ways: [['Universität']] }]);
});

// ---- the stop ----

const HOME = { lat: 53.08212, lon: 8.81377, town: 'Bremen', privacyMode: 'cloud-redacted' };
const searchFor = ({ home = HOME, answer }) => {
  const http = fakeHttp(answer);
  const world = { at: START, asked: http.requests };
  return Object.assign(world, createStops({ http, now: () => world.at, readHome: async () => home }));
};

test('a stop is searched by its name, and those of the own town come first', async () => {
  const search = searchFor({ answer: () => sample('geocoderStops') });
  const stops = await search.find('Hauptbahnhof');
  assert.deepEqual(stops[0], { name: 'Hauptbahnhof', town: 'Bremen', lat: 53.08348, lon: 8.813834 });
  assert.deepEqual(stops.slice(1, 3).map(({ name, town }) => `${name}, ${town}`), ['Hauptbahnhof, Stuttgart', 'Hauptbahnhof/ZOB, Hamburg']);
  assert.deepEqual(search.asked[0].params, { text: 'Hauptbahnhof', type: 'STOP', place: '53.1,8.8', language: 'de' });
});

test('the stops around the home: the nearest first, each once, and Transitous learns only the neighbourhood', async () => {
  const search = searchFor({ answer: () => sample('stopsAround') });
  const stops = await search.near();
  assert.equal(stops[0].name, 'Hbf', 'as its timetable calls it');
  assert.deepEqual(stops.map(({ meters }) => meters), stops.map(({ meters }) => meters).sort((a, b) => a - b));
  assert.equal(new Set(stops.map(({ name }) => name)).size, stops.length);
  assert.ok(stops.length > 3 && stops.length <= 8 && stops.at(-1).meters <= 1500);
  await search.near();
  assert.deepEqual(search.asked.map(({ url, params }) => [url, params]), [['https://api.transitous.org/api/v6/map/stops', { min: '53.06,8.78', max: '53.1,8.84', grouped: true, language: 'de' }]]);
});

test('in the mode in which nothing leaves the house Transitous hears nothing of the home', async () => {
  const search = searchFor({ home: { ...HOME, privacyMode: 'local-only' }, answer: () => sample('geocoderStops') });
  assert.deepEqual(await search.near(), []);
  assert.equal((await search.find('Hauptbahnhof'))[0].town, 'Bremen', 'the mirror still knows where it is');
  assert.deepEqual(search.asked.map(({ params }) => params), [{ text: 'Hauptbahnhof', type: 'STOP', language: 'de' }]);
});

test('without a home there is only the search', async () => {
  const search = searchFor({ home: { town: '', privacyMode: 'off' }, answer: () => sample('geocoderStops') });
  assert.deepEqual(await search.near(), []);
  assert.equal((await search.find('Hauptbahnhof'))[0].town, 'Stuttgart');
});

test('a search that fails says so without the spot, and the next one asks again', async () => {
  let answer = trouble('network', 'HTTP 502');
  const search = searchFor({ answer: () => answer });
  for (const ask of [search.near, () => search.find('Stern')]) {
    await assert.rejects(ask(), (error) => error.status === 503 && error.code === 'network' && !/53/.test(error.message));
  }
  answer = sample('stopsAround');
  assert.ok((await search.near()).length > 0);
});
