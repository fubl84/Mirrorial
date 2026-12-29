// The weather from OpenWeather, for people who have a key. It knows a place by its name too. It knows the next five days in steps
// of three hours, and the hours between two steps are read off the line between them.

const { ProviderError } = require('../live/errors');
const { kindOfOpenWeather } = require('./kinds');

const ENDPOINT = 'https://api.openweathermap.org/data/2.5';
const HOUR = 60 * 60 * 1000;
const HOURS = 24; // as in openMeteo.js
const SEVERE = ['storm', 'snow', 'snow_showers', 'rain', 'rain_showers']; // the worst first

//   Step = { t, temp, min, max, kind, isNight, rain }   rain = how likely in the three hours before, in percent
const readStep = ({ dt, main, weather, pop }) => ({
  t: dt * 1000,
  temp: main.temp,
  min: main.temp_min ?? main.temp,
  max: main.temp_max ?? main.temp,
  kind: kindOfOpenWeather(weather[0].id),
  isNight: /n$/.test(weather[0].icon),
  rain: Number.isFinite(pop) ? Math.round(pop * 100) : null,
});

// `steps` begins with the present.
const hoursOf = (steps, offset) => {
  const first = Math.floor((steps[0].t + offset) / HOUR) * HOUR - offset;
  return Array.from({ length: HOURS }, (_, index) => first + index * HOUR).flatMap((t) => {
    const next = steps.findIndex((step) => step.t > t && step !== steps[0]);
    if (next < 0) return [];
    const [before, after] = [steps[next - 1], steps[next]];
    const share = Math.max(0, (t - before.t) / (after.t - before.t));
    const { kind, isNight } = share < 0.5 ? before : after;
    return [{ t, temp: Math.round((before.temp + (after.temp - before.temp) * share) * 10) / 10, kind, isNight, rain: after.rain }];
  });
};

// Of today only the rest is known. The last day often ends in the morning, and then it would promise a cold day.
const daysOf = (steps, offset) => {
  const days = {};
  for (const step of steps) {
    const local = new Date(step.t + offset);
    (days[local.toISOString().slice(0, 10)] ??= []).push({ ...step, local });
  }
  return Object.entries(days).filter(([, all], index) => index === 0 || all.at(-1).local.getUTCHours() >= 15).map(([day, all]) => {
    const byDay = all.filter(({ local }) => local.getUTCHours() >= 6 && local.getUTCHours() < 21);
    const seen = byDay.length ? byDay : all;
    const fromNoon = ({ local }) => Math.abs(local.getUTCHours() - 13);
    return {
      day,
      min: Math.min(...all.map(({ min }) => min)),
      max: Math.max(...all.map(({ max }) => max)),
      kind: SEVERE.find((kind) => seen.some((step) => step.kind === kind)) ?? seen.reduce((best, step) => (fromNoon(step) < fromNoon(best) ? step : best)).kind,
    };
  });
};

const fetch = async ({ lat, lon, text }, { http, key, signal }) => {
  const ask = (path) => http.getJson(`${ENDPOINT}/${path}`, {
    signal,
    params: { ...(text ? { q: text } : { lat: lat.toFixed(2), lon: lon.toFixed(2) }), appid: key, units: 'metric' },
  }).catch((error) => {
    throw error.status === 404 ? new ProviderError('not_found', 'no such place') : error;
  });
  // When one of them fails, the last whole answer stays on the wall.
  const [present, { list }] = await Promise.all([ask('weather'), ask('forecast')]);
  if (!Number.isFinite(present.main.temp)) throw new ProviderError('format', 'no temperature');
  const now = readStep(present);
  const steps = [now, ...list.map(readStep).filter(({ t, temp }) => t > now.t && Number.isFinite(temp))];
  const offset = present.timezone * 1000;
  return {
    offset: present.timezone,
    now: { temp: now.temp, feelsLike: present.main.feels_like ?? null, kind: now.kind, isNight: now.isNight },
    hours: hoursOf(steps, offset),
    days: daysOf(steps, offset),
  };
};

module.exports = { fetch, needsKey: true, knowsNames: true };
