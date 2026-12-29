const test = require('node:test');
const assert = require('node:assert/strict');
const { ProviderError } = require('../src/live/errors');
const { createWeather } = require('../src/weather/service');
const { fakeHttp, fakeStore, sample } = require('./helpers/live');

// The weather behind GET /api/display/weather, with a clock and a network of its own. The route is in httpWeather.test.js.

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const START = Date.parse('2026-03-18T06:02:00.000Z');
const BREMEN = { lat: 53.0758, lon: 8.8072 };
const LUEBECK = { lat: 53.8689, lon: 10.6873 };

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const TOWNS = 'https://geocoding-api.open-meteo.com/v1/search';
const OPEN_WEATHER = 'https://api.openweathermap.org/data/2.5/weather';
const OPEN_WEATHER_NEXT = 'https://api.openweathermap.org/data/2.5/forecast';
const trouble = (kind, more) => new ProviderError(kind, `trouble: ${kind}`, more);

// `world.answer` is what the network says next, `world.service` what is chosen in the settings.
const start = ({ answer = () => sample('weatherOpenMeteo'), service = { id: 'open-meteo', key: null }, store = fakeStore() } = {}) => {
  const world = { at: START, answer, service, store, log: [] };
  const http = fakeHttp((url, options) => world.answer(url, options));
  const weather = createWeather({ http, store, now: () => world.at, readService: async () => world.service, log: (line) => world.log.push(line) });
  const asked = (url = FORECAST) => http.requests.filter((request) => request.url === url);
  return Object.assign(world, weather, { asked, wait: (time) => { world.at += time; } });
};
const refuses = (code, status) => (error) => {
  assert.deepEqual([error.code, error.status], [code, status]);
  return true;
};

const withCodes = (code) => {
  const answer = sample('weatherOpenMeteo');
  answer.current.weather_code = code;
  return answer;
};

test('rain showers are no storm, and every other number has its kind', async () => {
  const kinds = {
    clear: [0], partly_cloudy: [1, 2], cloudy: [3], fog: [45, 48],
    rain: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67], snow: [71, 73, 75, 77],
    rain_showers: [80, 81, 82], snow_showers: [85, 86], storm: [95, 96, 99],
  };
  for (const [kind, codes] of Object.entries(kinds)) {
    for (const code of codes) {
      const { now } = await start({ answer: () => withCodes(code) }).read(BREMEN);
      assert.equal(now.kind, kind, `number ${code}`);
    }
  }
});

test('all parts with the same place share one answer for half an hour', async () => {
  const mirror = start();
  const [first] = await Promise.all([mirror.read(BREMEN), mirror.read(BREMEN), mirror.read({ lat: 53.0761, lon: 8.8069 })]);
  mirror.wait(29 * MIN);
  assert.deepEqual((await mirror.read(BREMEN)).now, first.now);
  assert.equal(mirror.asked().length, 1);
  mirror.wait(MIN);
  await mirror.read(BREMEN);
  assert.equal(mirror.asked().length, 2);
});

test('two places have two answers', async () => {
  const mirror = start({
    answer: (url, { params }) => {
      const answer = sample('weatherOpenMeteo');
      answer.current.temperature_2m = params.latitude === '53.87' ? 2 : 6;
      return answer;
    },
  });
  const temps = await Promise.all([BREMEN, LUEBECK, BREMEN].map(async (place) => (await mirror.read(place)).now.temp));
  assert.deepEqual([temps, mirror.asked().length], [[6, 2, 6], 2]);
});

test('the chance of rain belongs to the hour that ends when it is given', async () => {
  const answer = sample('weatherOpenMeteo');
  answer.hourly.precipitation_probability = answer.hourly.time.map((time) => (time * 1000 === Date.parse('2026-03-18T15:00:00.000Z') ? 90 : 0));
  const { hours } = await start({ answer: () => answer }).read(BREMEN);
  assert.deepEqual(hours.filter(({ rain }) => rain > 0).map(({ at }) => at), ['2026-03-18T14:00:00.000Z']);
});

test('the night begins with the sunset of the place', async () => {
  const mirror = start();
  const { now, hours } = await mirror.read(BREMEN);
  assert.deepEqual([now.isNight, hours.filter(({ isNight }) => isNight).map(({ at }) => at).at(0)], [false, '2026-03-18T18:00:00.000Z']);
  const clear = { dt: START / 1000, main: { temp: 1 }, weather: [{ id: 800, icon: '01n' }], timezone: 3600 };
  assert.equal((await start({ answer: openWeather(clear), service: CHOSEN }).read(BREMEN)).now.isNight, true);
});

test('an answer as old as it may be still knows twelve hours', async () => {
  const mirror = start();
  await mirror.read(BREMEN);
  mirror.answer = () => trouble('network');
  mirror.wait(12 * HOUR - MIN);
  const { hours } = await mirror.read(BREMEN);
  assert.deepEqual([hours[0].at, hours.length], ['2026-03-18T18:00:00.000Z', 12]);
  const [{ params }] = mirror.asked();
  assert.equal(params.forecast_hours, 25, 'the last one has no chance of rain of its own');
});

test('hours and days that are over are gone from an answer that was kept', async () => {
  const mirror = start();
  assert.equal((await mirror.read(BREMEN)).hours[0].at, '2026-03-18T06:00:00.000Z');
  mirror.answer = () => trouble('network');
  mirror.wait(2 * HOUR);
  assert.equal((await mirror.read(BREMEN)).hours[0].at, '2026-03-18T08:00:00.000Z');

  const late = start();
  late.at = Date.parse('2026-03-18T22:50:00.000Z'); // 23:50 at the place
  assert.equal((await late.read(BREMEN)).days[0].day, '2026-03-18');
  late.wait(15 * MIN);
  assert.equal((await late.read(BREMEN)).days[0].day, '2026-03-19');
  assert.equal(late.asked().length, 1);
});

test('the days keep their dates when the clocks are changed', async () => {
  const answer = sample('weatherOpenMeteo');
  // Berlin, Saturday 28 March to Tuesday 31 March 2026. On Sunday the clocks go from +1 to +2.
  answer.daily.time = ['2026-03-27T23:00Z', '2026-03-28T23:00Z', '2026-03-29T22:00Z', '2026-03-30T22:00Z'].map((time) => Date.parse(time) / 1000);
  const mirror = start({ answer: () => answer });
  mirror.at = Date.parse('2026-03-28T09:00Z');
  assert.deepEqual((await mirror.read(BREMEN)).days.map(({ day }) => day), ['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31']);
});

test('while the service is silent the last answer stays, after an hour with a mark, and for half a day', async () => {
  const mirror = start();
  const { at } = await mirror.read(BREMEN);
  mirror.answer = () => trouble('network');
  mirror.wait(31 * MIN);
  assert.deepEqual([(await mirror.read(BREMEN)).at, (await mirror.read(BREMEN)).isOld], [at, false]);
  mirror.wait(30 * MIN);
  assert.deepEqual([(await mirror.read(BREMEN)).at, (await mirror.read(BREMEN)).isOld], [at, true]);
  mirror.wait(11 * HOUR);
  await assert.rejects(mirror.read(BREMEN), refuses('network', 503));
  mirror.answer = () => sample('weatherOpenMeteo');
  mirror.wait(5 * MIN);
  assert.equal((await mirror.read(BREMEN)).isOld, false);
});

test('a silent service is asked soon again and then every five minutes, also for several places', async () => {
  const mirror = start({ answer: () => trouble('network') });
  const times = [];
  for (let second = 0; second < 30 * 60; second += 5) {
    const before = mirror.asked().length;
    await Promise.all([BREMEN, LUEBECK].map((place) => assert.rejects(mirror.read(place), refuses('network', 503))));
    if (mirror.asked().length > before) times.push(second);
    mirror.wait(5 * 1000);
  }
  assert.deepEqual(times, [0, 15, 45, 105, 225, 465, 765, 1065, 1365, 1665]);

  mirror.answer = () => sample('weatherOpenMeteo');
  mirror.wait(5 * MIN);
  await mirror.read(BREMEN);
  mirror.answer = () => trouble('network');
  mirror.wait(HOUR);
  const before = mirror.asked().length;
  await mirror.read(BREMEN);
  mirror.wait(15 * 1000);
  await mirror.read(BREMEN);
  assert.equal(mirror.asked().length, before + 2, 'after an answer it begins with a short wait again');
});

test('in the morning the weather is there as soon as the Wi-Fi is', async () => {
  const mirror = start({ answer: () => (mirror.at - START < 25 * 1000 ? trouble('network') : sample('weatherOpenMeteo')) });
  // The wall asks again after 15 seconds, then after 30, and then every minute.
  await assert.rejects(mirror.read(BREMEN), refuses('network', 503));
  mirror.wait(15 * 1000);
  await assert.rejects(mirror.read(BREMEN), refuses('network', 503));
  mirror.wait(30 * 1000);
  assert.equal((await mirror.read(BREMEN)).now.temp, 5.9);
});

test('somebody who tries many places while the service is silent does not take the weather off the wall', async () => {
  const mirror = start();
  await mirror.read(BREMEN);
  mirror.answer = () => trouble('network');
  mirror.wait(40 * MIN);
  for (let lat = 20; lat < 45; lat += 1) {
    await assert.rejects(mirror.read({ lat, lon: 8 }), refuses('network', 503));
    assert.equal((await mirror.read(BREMEN)).now.temp, 5.9);
  }
});

test('a service that says when to come back is left alone until then', async () => {
  const mirror = start({ answer: () => trouble('limit', { retryAfterMs: 3 * HOUR }) });
  await assert.rejects(mirror.read(BREMEN), refuses('limit', 503));
  mirror.wait(2 * HOUR);
  await assert.rejects(mirror.read(BREMEN), refuses('limit', 503));
  assert.equal(mirror.asked().length, 1);
});

test('a place that is only a text is looked up once and kept', async () => {
  const answer = (url, { params }) => {
    if (url === FORECAST) return sample('weatherOpenMeteo');
    return params.name === 'Lübeck, Deutschland' ? { results: [{ name: 'Lübeck', latitude: 53.86893, longitude: 10.68729, timezone: 'Europe/Berlin' }] } : {};
  };
  const mirror = start({ answer });
  await mirror.read({ text: 'Lübeck, 23552, Deutschland' }); // the service knows no town together with its postal code
  assert.deepEqual(mirror.asked(TOWNS).map(({ params }) => params.name), ['Lübeck, 23552, Deutschland', 'Lübeck, Deutschland']);
  assert.deepEqual([mirror.asked()[0].params.latitude, mirror.asked()[0].params.longitude], ['53.87', '10.69']);

  const restarted = start({ answer, store: mirror.store });
  await restarted.read({ text: 'Lübeck, 23552, Deutschland' });
  assert.deepEqual([restarted.asked(TOWNS).length, restarted.asked().length], [0, 1]);
});

test('a place that nobody knows is asked for once a day and is no trouble of the service', async () => {
  const mirror = start({ answer: (url) => (url === FORECAST ? sample('weatherOpenMeteo') : {}) });
  await assert.rejects(mirror.read({ text: 'Nirgendheim' }), refuses('not_found', 404));
  assert.equal((await mirror.state()).state, 'works');
  assert.equal((await mirror.read(BREMEN)).now.temp, 5.9);
  mirror.wait(23 * HOUR);
  await assert.rejects(mirror.read({ text: 'Nirgendheim' }), refuses('not_found', 404));
  assert.equal(mirror.asked(TOWNS).length, 1);
  mirror.wait(HOUR);
  await assert.rejects(mirror.read({ text: 'Nirgendheim' }), refuses('not_found', 404));
  assert.equal(mirror.asked(TOWNS).length, 2);
});

test('a file of places that is broken is an empty one', async () => {
  const answer = (url) => (url === FORECAST ? sample('weatherOpenMeteo') : { results: [{ name: 'Lübeck', latitude: 53.87, longitude: 10.69 }] });
  const mirror = start({ answer, store: fakeStore({ Lübeck: { lat: 'north' }, Kiel: 7 }) });
  assert.equal((await mirror.read({ text: 'Lübeck' })).now.temp, 5.9);
  assert.equal(mirror.asked(TOWNS).length, 1);
});

const CHOSEN = { id: 'openweathermap', key: 'geheim-wetter' };
const showers = { dt: START / 1000, main: { temp: 4.2, feels_like: 1 }, weather: [{ id: 521, main: 'Rain', icon: '09d' }], timezone: 3600 };
// The next five days in steps of three hours, as OpenWeather gives them. It is always 5 degrees, and what `at` says for the hour of a step.
const steps = (at = () => ({}), first = Date.parse('2026-03-18T09:00:00.000Z')) => Array.from({ length: 40 }, (_, index) => {
  const time = first + index * 3 * HOUR;
  const { temp = 5, id = 800, pop = 0, night = false } = at(new Date(time).toISOString().slice(0, 13));
  return { dt: time / 1000, main: { temp, temp_min: temp - 1, temp_max: temp + 1 }, weather: [{ id, icon: night ? '01n' : '01d' }], pop };
});
const openWeather = (present = showers, list = steps()) => (url) => (url === OPEN_WEATHER_NEXT ? { list } : present);

test('OpenWeather is asked with the key, by the coordinates or by the name as today', async () => {
  const mirror = start({ answer: openWeather(), service: CHOSEN });
  assert.deepEqual((await mirror.read(BREMEN)).now, { temp: 4.2, feelsLike: 1, kind: 'rain_showers', isNight: false });
  await mirror.read({ text: 'Lübeck, 23552, DE' });
  for (const url of [OPEN_WEATHER, OPEN_WEATHER_NEXT]) {
    assert.deepEqual(mirror.asked(url).map(({ params }) => params), [
      { lat: '53.08', lon: '8.81', appid: 'geheim-wetter', units: 'metric' },
      { q: 'Lübeck, 23552, DE', appid: 'geheim-wetter', units: 'metric' },
    ]);
  }
  mirror.answer = () => trouble('format', { status: 404 });
  await assert.rejects(mirror.read({ text: 'Nirgendheim' }), refuses('not_found', 404));
});

test('OpenWeather gives steps of three hours, and the hours lie on the line between them', async () => {
  const list = steps((at) => ({ '2026-03-18T09': { temp: 8, id: 500, pop: 0.6 }, '2026-03-18T12': { temp: 11, id: 803, pop: 0.2 }, '2026-03-18T18': { night: true } })[at] ?? {});
  const { hours } = await start({ answer: openWeather({ ...showers, dt: Date.parse('2026-03-18T06:00:00.000Z') / 1000 }, list), service: CHOSEN }).read(BREMEN);
  assert.equal(hours.length, 24);
  assert.deepEqual(hours.slice(0, 7).map(({ at, temp, kind, rain }) => [at.slice(11, 16), temp, kind, rain]), [
    ['06:00', 4.2, 'rain_showers', 60], ['07:00', 5.5, 'rain_showers', 60], ['08:00', 6.7, 'rain', 60],
    ['09:00', 8, 'rain', 20], ['10:00', 9, 'rain', 20], ['11:00', 10, 'cloudy', 20], ['12:00', 11, 'cloudy', 0],
  ]);
  assert.deepEqual(hours.filter(({ isNight }) => isNight).map(({ at }) => at.slice(11, 16)), ['17:00', '18:00', '19:00']);
});

test('the first hour is the one that has begun, also where the clocks stand at half', async () => {
  const { hours } = await start({ answer: openWeather({ ...showers, timezone: 5.5 * 3600 }), service: CHOSEN }).read(BREMEN);
  assert.equal(hours[0].at, '2026-03-18T05:30:00.000Z');
});

test('the days of OpenWeather are put together from their steps, by the clock of the place', async () => {
  const list = steps((at) => ({
    '2026-03-18T21': { temp: 1 }, '2026-03-19T00': { temp: -3 }, '2026-03-19T12': { temp: 12, id: 801 }, // 22:00 on the 18th, 01:00 and 13:00 on the 19th
    '2026-03-20T00': { id: 601 }, '2026-03-20T15': { id: 211 }, '2026-03-20T12': { id: 500 },
  })[at] ?? {});
  const { days } = await start({ answer: openWeather(showers, list), service: CHOSEN }).read(BREMEN);
  assert.deepEqual(days, [
    { day: '2026-03-18', min: 0, max: 6, kind: 'rain_showers' }, // it is raining now
    { day: '2026-03-19', min: -4, max: 13, kind: 'partly_cloudy' },
    { day: '2026-03-20', min: 4, max: 6, kind: 'storm' }, // snow at one in the night is not what the day is like
    { day: '2026-03-21', min: 4, max: 6, kind: 'clear' },
    { day: '2026-03-22', min: 4, max: 6, kind: 'clear' },
  ], 'the 23rd ends in the morning');
});

test('without its next days the last whole answer of OpenWeather stays', async () => {
  const mirror = start({ answer: openWeather(), service: CHOSEN });
  await mirror.read(BREMEN);
  mirror.wait(31 * MIN);
  mirror.answer = (url) => (url === OPEN_WEATHER ? { ...showers, main: { temp: 9 } } : trouble('network'));
  const { now, days } = await mirror.read(BREMEN);
  assert.deepEqual([now.temp, days.length], [4.2, 5]);
  assert.equal((await mirror.state()).code, 'network');
});

test('without a key OpenWeather is not asked, and a new key counts at once', async () => {
  const mirror = start({ answer: () => trouble('auth'), service: { ...CHOSEN, key: null } });
  await assert.rejects(mirror.read(BREMEN), refuses('key_missing', 503));
  assert.deepEqual([(await mirror.state()).state, mirror.asked(OPEN_WEATHER).length], ['no_key', 0]);

  mirror.service = { ...CHOSEN, key: 'geheim-falsch' };
  await assert.rejects(mirror.read(BREMEN), refuses('auth', 503));
  await assert.rejects(mirror.read(BREMEN), refuses('auth', 503));
  assert.deepEqual(await mirror.state(), { state: 'problem', code: 'auth', lastAnswerAt: null });
  assert.equal(mirror.asked(OPEN_WEATHER).length, 1);

  mirror.service = CHOSEN;
  mirror.answer = openWeather();
  assert.equal((await mirror.state()).state, 'not_asked');
  assert.equal((await mirror.read(BREMEN)).now.temp, 4.2);
  assert.doesNotMatch(mirror.log.join('\n'), /geheim/);
});

test('the state of the service: not asked, works, a problem with the time of the last answer', async () => {
  const mirror = start();
  assert.deepEqual(await mirror.state(), { state: 'not_asked', code: null, lastAnswerAt: null });
  await mirror.read(BREMEN);
  assert.deepEqual(await mirror.state(), { state: 'works', code: null, lastAnswerAt: '2026-03-18T06:02:00.000Z' });
  mirror.answer = () => trouble('network');
  mirror.wait(HOUR);
  await mirror.read(BREMEN);
  assert.deepEqual(await mirror.state(), { state: 'problem', code: 'network', lastAnswerAt: '2026-03-18T06:02:00.000Z' });
});

test('a test asks at once, and an answer ends the wait of the wall', async () => {
  const mirror = start({ answer: () => trouble('limit') });
  await assert.rejects(mirror.read(BREMEN), refuses('limit', 503));
  assert.equal((await mirror.test()).code, 'limit');
  mirror.answer = () => sample('weatherOpenMeteo');
  assert.equal((await mirror.test()).state, 'works');
  assert.equal((await mirror.read(BREMEN)).now.temp, 5.9);
});

test('an answer that nobody can read is a problem and no weather', async () => {
  for (const answer of [{}, { current: null }, { ...sample('weatherOpenMeteo'), current: { temperature_2m: null } }]) {
    await assert.rejects(start({ answer: () => answer }).read(BREMEN), refuses('format', 503));
  }
  const gaps = sample('weatherOpenMeteo');
  gaps.daily.temperature_2m_max[6] = null;
  gaps.hourly.temperature_2m[11] = null;
  gaps.hourly.precipitation_probability[5] = null;
  gaps.current.weather_code = null;
  const { now, hours, days } = await start({ answer: () => gaps }).read(BREMEN);
  assert.deepEqual([now.kind, hours.length, days.length], ['cloudy', 23, 6], 'a missing number is no sunshine');
  assert.deepEqual(hours.slice(3, 6).map(({ rain }) => rain), [80, null, 55], 'nor a dry hour');
});
