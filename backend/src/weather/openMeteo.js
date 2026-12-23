// The weather from Open-Meteo, without a key. The place is rounded to about a kilometre: more precision helps nobody here.

const { ProviderError } = require('../live/errors');
const { kindOfWmo } = require('./kinds');

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

const fetch = async ({ lat, lon }, { http, signal }) => {
  const { utc_offset_seconds: offset, current, hourly, daily } = await http.getJson(ENDPOINT, {
    signal,
    params: {
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      timezone: 'auto',
      timeformat: 'unixtime',
      current: 'temperature_2m,apparent_temperature,weather_code',
      hourly: 'temperature_2m,weather_code',
      forecast_hours: 12,
      daily: 'weather_code,temperature_2m_max,temperature_2m_min',
      forecast_days: 7,
    },
  });
  if (!Number.isFinite(current.temperature_2m)) throw new ProviderError('format', 'no temperature');
  return {
    offset,
    now: { temp: current.temperature_2m, feelsLike: current.apparent_temperature ?? null, kind: kindOfWmo(current.weather_code) },
    hours: hourly.time.map((time, index) => ({ t: time * 1000, temp: hourly.temperature_2m[index], kind: kindOfWmo(hourly.weather_code[index]) }))
      .filter(({ temp }) => Number.isFinite(temp)),
    // A day starts at midnight of the place. Its noon is on the same date, also when the clocks are changed in between.
    days: daily.time.map((time, index) => ({
      day: new Date((time + offset + 12 * 3600) * 1000).toISOString().slice(0, 10),
      min: daily.temperature_2m_min[index],
      max: daily.temperature_2m_max[index],
      kind: kindOfWmo(daily.weather_code[index]),
    })).filter(({ min, max }) => Number.isFinite(min) && Number.isFinite(max)),
  };
};

module.exports = { fetch };
