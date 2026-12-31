const test = require('node:test');
const assert = require('node:assert/strict');
const { readDay } = require('../src/air/levels');
const { createAir } = require('../src/air/service');
const { ProviderError } = require('../src/live/errors');
const { fakeHttp, sample } = require('./helpers/live');

// What is told of the numbers of a day, and how Open-Meteo is asked for them, with a clock and a network of its own. The route and
// the settings are in httpAir.test.js, the line in the daily brief is in airNote.test.js.

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const START = Date.parse('2026-04-18T07:02:00+02:00');
const MIDNIGHT = Date.parse('2026-04-18T00:00:00+02:00');
const BERLIN = { lat: 52.5234, lon: 13.4114 };
const zone = 'Europe/Berlin';

// ---- levels ----

// A day on which everything is at one value, or at the values of `at`: { hour: { what: value } }.
const dayOf = (values, at = {}) => Array.from({ length: 48 }, (_, hour) => ({ t: MIDNIGHT + hour * HOUR, ...values, ...at[hour] }));
const levelsOf = (values, { now = START, at } = {}) => readDay(dayOf(values, at), { now, zone }).raised.map(({ what, level }) => `${what} ${level}`);

test('pollen: from which mean of the day on something is said, for each kind', () => {
  const table = {
    alder: [11, 70, 250], birch: [11, 70, 300], grass: [20, 50, 150], mugwort: [6, 15, 50], ragweed: [6, 11, 40], olive: [51, 201],
  };
  for (const [kind, starts] of Object.entries(table)) {
    assert.deepEqual(levelsOf({ [kind]: 0 }), [], kind);
    starts.forEach((from, index) => {
      const names = [null, 'moderate', 'high', 'very_high'];
      assert.deepEqual(levelsOf({ [kind]: from }), [`${kind} ${names[index + 1]}`], `${kind} ${from}`);
      assert.deepEqual(levelsOf({ [kind]: from - 1 }), names[index] ? [`${kind} ${names[index]}`] : [], `${kind} ${from - 1}`);
    });
  }
  assert.deepEqual(levelsOf({ olive: 5000 }), ['olive high'], 'its source knows nothing above');
});

test('pollen: the hours of the whole day count, at any time of it, and those of tomorrow do not', () => {
  const at = { 3: { birch: 1200 }, 30: { birch: 9000 } }; // 1200 / 24 = 50
  for (const hour of [0, 7, 23]) assert.deepEqual(levelsOf({ birch: 0 }, { at, now: MIDNIGHT + hour * HOUR }), ['birch moderate'], `${hour}:00`);
});

test('UV: the bands of the WHO, as whole numbers, at the hour that is the highest from now on', () => {
  for (const [value, says] of [[2.4, []], [2.5, ['uv moderate']], [5.4, ['uv moderate']], [5.5, ['uv high']], [7.4, ['uv high']], [7.5, ['uv very_high']], [10.5, ['uv extreme']]]) {
    assert.deepEqual(levelsOf({ uv: 0 }, { at: { 13: { uv: value } } }), says, `${value}`);
  }
  const at = { 12: { uv: 6.1 }, 13: { uv: 7.2 }, 14: { uv: 6.4 }, 15: { uv: 4.6 }, 16: { uv: 2.2 }, 37: { uv: 9 } };
  const sunAt = (hour, minute = 0) => readDay(dayOf({ uv: 0 }, at), { now: MIDNIGHT + hour * HOUR + minute * MIN, zone }).raised.map((uv) => [uv.value, (uv.at - MIDNIGHT) / HOUR]).flat();
  assert.deepEqual([sunAt(7), sunAt(13, 59), sunAt(14), sunAt(15), sunAt(16), sunAt(20)], [[7, 13], [7, 13], [6, 14], [5, 15], [], []]);
});

test('air: only from poor on, by the worst hour that is still to come', () => {
  for (const [value, says] of [[59, []], [60, ['air poor']], [79, ['air poor']], [80, ['air very_poor']], [100, ['air very_poor']], [101, ['air extremely_poor']]]) assert.deepEqual(levelsOf({ air: value }), says, `${value}`);
  const at = { 8: { air: 65 } };
  assert.deepEqual([7, 8, 9].map((hour) => levelsOf({ air: 20 }, { at, now: MIDNIGHT + hour * HOUR })), [['air poor'], ['air poor'], []]);
});

test('the high ones come first', () => {
  const { raised } = readDay(dayOf({ alder: 20, birch: 12, grass: 80, uv: 4, air: 70 }), { now: START, zone });
  assert.deepEqual(raised.map(({ what, isHigh }) => [what, isHigh]), [['grass', true], ['air', true], ['alder', false], ['birch', false], ['uv', false]]);
});

test('a value that nobody knows is no value: no pollen outside Europe', () => {
  const nothing = { alder: null, birch: null, grass: null, mugwort: null, ragweed: null, olive: null };
  assert.deepEqual(readDay(dayOf({ ...nothing, uv: 0, air: 70 }), { now: START, zone }), { hasPollen: false, raised: [{ what: 'air', level: 'poor', isHigh: true }] });
  assert.equal(readDay(dayOf({ ...nothing, birch: 0 }), { now: START, zone }).hasPollen, true, 'none in the air is an answer too');
  assert.deepEqual(levelsOf({ uv: null, air: null }), []);
});

// ---- the service ----

const trouble = (kind, message = kind, more = {}) => new ProviderError(kind, message, more);
const start = ({ answer = () => sample('air') } = {}) => {
  const world = { at: START, answer, log: [], located: [] };
  const http = fakeHttp((url, options) => world.answer(options.params));
  const locate = async (place) => { world.located.push(place); return place.text ? BERLIN : place; };
  const air = createAir({ http, now: () => world.at, locate, log: (line) => world.log.push(line) });
  return Object.assign(world, air, { asked: http.requests, wait: (time) => { world.at += time; } });
};
const refuses = (code, status) => (error) => {
  assert.deepEqual([error.code, error.status], [code, status]);
  return true;
};

test('a question has the place as rounded as for the weather, and nothing else of the family', async () => {
  const mirror = start();
  const { at, isOld, until, raised } = await mirror.read(BERLIN);
  const [{ url, params, headers }] = mirror.asked;
  assert.equal(url, 'https://air-quality-api.open-meteo.com/v1/air-quality');
  assert.deepEqual(params, {
    latitude: '52.52', longitude: '13.41', timezone: 'auto', timeformat: 'unixtime', forecast_days: 2,
    hourly: 'uv_index,european_aqi,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen,olive_pollen',
  });
  assert.equal(headers, undefined);
  assert.deepEqual([at, isOld, until], ['2026-04-18T05:02:00.000Z', false, '2026-04-18T22:00:00.000Z']);
  assert.deepEqual(raised, [{ what: 'birch', level: 'high', isHigh: true }, { what: 'uv', level: 'moderate', isHigh: false, value: 4, at: '2026-04-18T11:00:00.000Z', isNow: false }]);
});

test('twelve questions a day for a place, however many tiles and displays there are', async () => {
  const mirror = start({ answer: () => sample('air') });
  await Promise.all([mirror.read(BERLIN), mirror.read({ lat: 52.5199, lon: 13.4096 })]);
  assert.equal(mirror.asked.length, 1);
  for (let minute = 0; minute < 17 * 60; minute += 5) {
    mirror.at = START + minute * MIN;
    await mirror.read(BERLIN);
  }
  assert.equal(mirror.asked.length, 9);
});

test('between two questions the day goes on', async () => {
  const mirror = start();
  const sun = async () => (await mirror.read(BERLIN)).raised.filter(({ what }) => what === 'uv').map(({ value, at, isNow }) => [value, at.slice(11, 16), isNow]).flat();
  mirror.at = MIDNIGHT + 12.5 * HOUR;
  assert.deepEqual(await sun(), [4, '11:00', false]);
  mirror.wait(HOUR);
  assert.deepEqual(await sun(), [4, '11:00', true]);
  assert.equal(mirror.asked.length, 1);
  mirror.at = MIDNIGHT + 16 * HOUR;
  assert.deepEqual(await sun(), []);
});

test('while the service is silent the last answer stays: with a mark after six hours, for a day, and tomorrow is told by its own values', async () => {
  const mirror = start();
  await mirror.read(BERLIN);
  mirror.answer = () => trouble('network', 'ENOTFOUND');
  mirror.wait(6 * HOUR - 1);
  assert.deepEqual(await mirror.read(BERLIN).then(({ at, isOld }) => [at, isOld]), ['2026-04-18T05:02:00.000Z', false]);
  mirror.wait(1);
  assert.equal((await mirror.read(BERLIN)).isOld, true);
  mirror.wait(18 * HOUR - 1);
  const { until, raised } = await mirror.read(BERLIN);
  assert.equal(until, '2026-04-19T22:00:00.000Z');
  assert.deepEqual(raised.map(({ what, level }) => `${what} ${level}`), ['birch moderate']);
  mirror.wait(1);
  await assert.rejects(mirror.read(BERLIN), refuses('network', 503));
});

test('without a network it is asked again soon, and a service that has had enough is left alone', async () => {
  for (const [error, wait] of [[trouble('network'), 2 * MIN], [trouble('format'), HOUR], [trouble('limit'), 2 * HOUR], [trouble('limit', 'HTTP 429', { retryAfterMs: 5 * HOUR }), 5 * HOUR]]) {
    const mirror = start({ answer: () => error });
    await assert.rejects(mirror.read(BERLIN), refuses(error.kind, 503));
    mirror.wait(wait - 1);
    await assert.rejects(mirror.read(BERLIN));
    assert.equal(mirror.asked.length, 1, error.message);
    mirror.answer = () => sample('air');
    mirror.wait(1);
    assert.equal((await mirror.read(BERLIN)).raised.length > 0, true);
  }
});

test('a place that is only a text is looked up, and one that nobody knows is asked for once a day', async () => {
  const mirror = start();
  assert.equal((await mirror.read({ text: 'Berlin' })).hasPollen, true);
  assert.deepEqual(mirror.asked[0].params.latitude, '52.52');
  const lost = createAir({ http: fakeHttp({}), now: () => START, locate: async () => { throw trouble('not_found'); }, log: () => {} });
  await assert.rejects(lost.read({ text: 'Nirgendwo' }), refuses('not_found', 404));
});

test('an answer that nobody can read is none, and the log does not say where the place is', async () => {
  for (const answer of [{}, { timezone: zone, hourly: { time: [] } }, { timezone: zone, hourly: { time: [START / 1000] } }, trouble('format', 'HTTP 400', { sample: 'latitude 52.52' })]) {
    const mirror = start({ answer: () => answer });
    await assert.rejects(mirror.read(BERLIN), refuses('format', 503));
    assert.equal(mirror.log.length, 1);
    assert.doesNotMatch(mirror.log[0], /52\.|13\./);
  }
});
