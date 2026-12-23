const { areasOf, isAddress } = require('./places');

// Places for a text that the user typed into the admin. The user picks one of them, so other than in places.js the hits do
// not have to be beyond doubt. A town comes from Open-Meteo, an address from Transitous.
//
//   -> [{ label, address, name, admin1, country, latitude, longitude, timezone, picked }], the `location` of a place in
//      household.json. `picked`: the user chose this very door, so it needs no second look. A town has no door.

const TOWNS = 'https://geocoding-api.open-meteo.com/v1/search';
const ADDRESSES = 'https://api.transitous.org/api/v1/geocode';
const TIMEOUT_MS = 10 * 1000;
const MOST = 5;

const joined = (...parts) => [...new Set(parts.filter(Boolean))].join(', ');
const hasOwnLabel = ({ label }, index, all) => all.findIndex((other) => other.label === label) === index;

const readTown = ({ name, admin1, country, latitude, longitude, timezone }) => ({
  label: joined(name, admin1, country), name, admin1: admin1 ?? '', country: country ?? '', latitude, longitude, timezone,
});

const readAddress = (locale) => (hit) => {
  const { name, zip, country, lat, lon, tz } = hit;
  const { town = '', state = '' } = areasOf(hit);
  return {
    label: joined(name, [zip, town].filter(Boolean).join(' ')),
    name: town,
    admin1: state,
    country: country ? new Intl.DisplayNames([locale], { type: 'region' }).of(country) : '',
    latitude: lat,
    longitude: lon,
    timezone: tz,
    picked: true,
  };
};

//   onlyTowns  finds nothing for an address, and asks nobody
const searchPlaces = async (text, { http, locale, onlyTowns = false }) => {
  const get = (url, params) => http.getJson(url, { params: { ...params, language: locale }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (onlyTowns && isAddress(text)) return [];
  const hits = isAddress(text)
    ? (await get(ADDRESSES, { text, type: 'ADDRESS' })).map(readAddress(locale))
    : ((await get(TOWNS, { name: text, count: MOST, format: 'json' })).results ?? []).map(readTown);
  return hits.filter(hasOwnLabel).slice(0, MOST).map((hit) => ({ ...hit, address: hit.label }));
};

module.exports = { searchPlaces };
