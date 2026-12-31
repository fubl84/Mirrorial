// Pollen, UV and the quality of the air by the hour, from Open-Meteo, without a key. The place is rounded as for the weather.
//
// The numbers come from the European model of Copernicus (CAMS), which both ask to be named, see the README. Outside Europe there is
// no pollen, and the rest comes from its model of the whole world.

const { ProviderError } = require('../live/errors');
const { POLLEN } = require('./levels');

const ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const DAYS = 2; // from midnight on, so an answer that is a day old still knows today

const FIELDS = { uv: 'uv_index', air: 'european_aqi', ...Object.fromEntries(POLLEN.map((kind) => [kind, `${kind}_pollen`])) };

// -> { zone, hours: [{ t, uv, air, alder, birch, ... }] }, null where nobody knows a value
const fetch = async ({ lat, lon }, { http, signal }) => {
  const { timezone: zone, hourly } = await http.getJson(ENDPOINT, {
    signal,
    params: { latitude: lat.toFixed(2), longitude: lon.toFixed(2), timezone: 'auto', timeformat: 'unixtime', forecast_days: DAYS, hourly: Object.values(FIELDS).join() },
  });
  const hours = hourly.time.map((time, index) => ({ t: time * 1000, ...Object.fromEntries(Object.entries(FIELDS).map(([what, field]) => [what, hourly[field]?.[index] ?? null])) }));
  if (!hours.some(({ uv, air }) => Number.isFinite(uv) || Number.isFinite(air))) throw new ProviderError('format', 'no values');
  return { zone, hours };
};

module.exports = { fetch };
