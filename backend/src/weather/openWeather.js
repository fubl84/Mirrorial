// The weather from OpenWeather, for people who have a key. It knows a place by its name too, and gives no days and hours.

const { ProviderError } = require('../live/errors');
const { kindOfOpenWeather } = require('./kinds');

const ENDPOINT = 'https://api.openweathermap.org/data/2.5/weather';

const fetch = async ({ lat, lon, text }, { http, key, signal }) => {
  const { main, weather, timezone } = await http.getJson(ENDPOINT, {
    signal,
    params: { ...(text ? { q: text } : { lat: lat.toFixed(2), lon: lon.toFixed(2) }), appid: key, units: 'metric' },
  }).catch((error) => {
    throw error.status === 404 ? new ProviderError('not_found', 'no such place') : error;
  });
  if (!Number.isFinite(main.temp)) throw new ProviderError('format', 'no temperature');
  return {
    offset: timezone,
    now: { temp: main.temp, feelsLike: main.feels_like ?? null, kind: kindOfOpenWeather(weather[0].id), isNight: /n$/.test(weather[0].icon) },
    hours: [],
    days: [],
  };
};

module.exports = { fetch, needsKey: true, knowsNames: true };
