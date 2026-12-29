const test = require('node:test');
const assert = require('node:assert/strict');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { sample } = require('./helpers/live');

// GET /api/display/weather through the real routes. What the service behind it does is in weather.test.js.

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const forecasts = (mirror) => mirror.network.requests.filter(({ url }) => url === FORECAST);

test('the examples of the contract, which the display reads too', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T06:02:00.000Z') });
  for (const { name, request, status, answer } of contract('weather')) {
    const mirror = await startFamilyMirror();
    mirror.network.answer = (url, params) => (url === FORECAST ? params.latitude === '53.08' && sample('weatherOpenMeteo') : {});
    const got = await mirror.ask(request.method, request.path);
    await mirror.close();
    assert.deepEqual([got.status, got.json], [status, answer], name);
  }
});

test('each weather part of the family has its own place, and no other setting asks the service again', async (t) => {
  const mirror = await startFamilyMirror();
  t.after(mirror.close);
  mirror.network.answer = () => sample('weatherOpenMeteo');
  const ask = async () => {
    const { mirror: { value } } = (await mirror.readSettings()).sections;
    const places = Object.values(value.modules).filter(({ type }) => type === 'weather').map(({ config: { lat, lon } }) => `lat=${lat}&lon=${lon}`);
    return Promise.all(places.map(async (place) => (await mirror.ask('GET', `/api/display/weather?${place}`)).status));
  };
  assert.deepEqual(await ask(), [200, 200]);
  assert.deepEqual(forecasts(mirror).map(({ params }) => params.latitude).sort(), ['53.08', '53.87']);
  await mirror.save('mirror', (value) => {
    Object.values(value.modules).find(({ type }) => type === 'calendar').config.maxItems = 3;
  });
  await ask();
  assert.equal(forecasts(mirror).length, 2);
});

test('the key of OpenWeather goes to OpenWeather and to nobody else', async (t) => {
  const mirror = await startFamilyMirror((files) => {
    files.config.services.weather.provider = 'openweathermap';
    files.secrets.secrets['weather.openweathermap'] = { value: 'geheim-wetter', address: '', user: '' };
    return files;
  });
  t.after(mirror.close);
  const present = { dt: Date.parse('2026-03-18T06:00:00Z') / 1000, main: { temp: 4 }, weather: [{ id: 800 }], timezone: 3600 };
  mirror.network.answer = (url) => (url.endsWith('/forecast') ? { list: [] } : present);
  const { status, text } = await mirror.ask('GET', '/api/display/weather?q=Bremen');
  assert.deepEqual([status, text.includes('geheim')], [200, false]);
  assert.deepEqual(mirror.network.requests.map(({ url, params }) => [url, params.appid]), ['weather', 'forecast'].map((path) => [`https://api.openweathermap.org/data/2.5/${path}`, 'geheim-wetter']));
});

test('without a place nobody is asked', async (t) => {
  const mirror = await startFamilyMirror();
  t.after(mirror.close);
  for (const query of ['', '?lat=&lon=', '?lat=53', '?lat=91&lon=8', '?lat=1&lat=2&lon=3', '?q=%20', `?q=${'x'.repeat(201)}`]) {
    const { status, json } = await mirror.ask('GET', `/api/display/weather${query}`);
    assert.deepEqual([status, json.code], [400, 'unreadable'], query);
  }
  assert.equal(mirror.network.requests.length, 0);
  assert.equal((await mirror.request('GET', '/api/display/weather?q=Bremen')).status, 401, 'nor without the access token');
});
