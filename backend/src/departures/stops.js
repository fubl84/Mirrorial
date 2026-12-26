// The stop of a tile: by its name, or one of those around the home.
//
//   createStops({ http, now, readHome })
//     readHome   () -> Promise<{ lat, lon, town, zone, privacyMode }>, without a spot when nobody has said where the home is
//   find(text)   -> [{ name, town, lat, lon }]
//   near()       -> [{ name, town, lat, lon, meters }], the nearest first
//
// Transitous gets a text, and of the home no more than a spot within a kilometre. In the mode in which nothing leaves the house it
// gets nothing of the home. A stop can still be searched by its name: Transitous is asked for it by the tile anyway.

const { ProviderError } = require('../live/errors');
const { distanceKm } = require('../live/places');
const { PublicError } = require('../security/errors');
const { createMemory } = require('../travel/memory');
const { stopKey, stopName } = require('./names');

const API = 'https://api.transitous.org/api';
const TIMEOUT_MS = 10 * 1000;
const DAY = 24 * 3600 * 1000;
const MOST = 8;
const NEIGHBOURHOOD_KM = 30; // "Hauptbahnhof" is in every large town
const AROUND = { lat: 0.02, lon: 0.03 }; // degrees, about two kilometres
const FARTHEST_KM = 1.5;

const rounded = (degrees, digits) => Number(degrees.toFixed(digits));

const once = (stops) => {
  const keys = stops.map(({ name, town, zone }) => `${stopKey(name, { town, zone })} ${town}`);
  return stops.filter((stop, index) => keys.indexOf(keys[index]) === index).slice(0, MOST);
};
const readStop = ({ name, lat, lon, tz }, town) => ({ name: stopName(name, { town, zone: tz }), town, lat, lon, zone: tz });
const withoutZone = ({ zone, ...stop }) => stop;

const createStops = ({ http, now, readHome }) => {
  const remember = createMemory(now);

  const get = async (path, params) => {
    try {
      return await http.getJson(`${API}/${path}`, { params: { ...params, language: 'de' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      throw new PublicError('Transitous does not answer.', 503, error.kind);
    }
  };

  const mayTellHome = ({ lat, privacyMode }) => Number.isFinite(lat) && privacyMode !== 'local-only';

  const find = async (text) => {
    const home = await readHome();
    const params = { text, type: 'STOP', ...(mayTellHome(home) ? { place: `${rounded(home.lat, 1)},${rounded(home.lon, 1)}` } : {}) };
    const hits = (await get('v1/geocode', params)).map((hit) => readStop(hit, hit.areas.find((area) => area.default)?.name ?? ''));
    const isNear = (stop) => Number.isFinite(home.lat) && distanceKm(home, stop) < NEIGHBOURHOOD_KM;
    return once([...hits.filter(isNear), ...hits.filter((stop) => !isNear(stop))]).map(withoutZone);
  };

  const around = async ({ lat, lon }) => {
    const corner = (side) => `${rounded(lat + side * AROUND.lat, 2)},${rounded(lon + side * AROUND.lon, 2)}`;
    return get('v6/map/stops', { min: corner(-1), max: corner(1), grouped: true });
  };

  const near = async () => {
    const home = await readHome();
    if (!mayTellHome(home)) return [];
    const spot = { lat: rounded(home.lat, 2), lon: rounded(home.lon, 2) };
    const answer = await remember(`${spot.lat},${spot.lon}`, () => around(spot).then((stops) => ({ stops }), (error) => ({ error })), ({ error }) => (error ? 0 : DAY));
    if (answer.error) throw answer.error;
    const stops = answer.stops.map((stop) => ({ ...readStop(stop, home.town), km: distanceKm(home, stop) }));
    return once(stops.filter(({ km }) => km <= FARTHEST_KM).sort((a, b) => a.km - b.km))
      .map(({ km, ...stop }) => ({ ...withoutZone(stop), meters: Math.round(km * 100) * 10 }));
  };

  return { find, near };
};

module.exports = { createStops };
