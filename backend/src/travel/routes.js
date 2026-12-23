// How long a way takes: from Google Routes, OpenRouteService or, without both, an estimate. The way of travel decides which
// roads count.

const { ProviderError } = require('../live/errors');

const TIMEOUT_MS = 15 * 1000;
const GOOGLE = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const OPEN_ROUTE_SERVICE = 'https://api.openrouteservice.org';

const normalizeTravelMode = (value = '') => {
  switch (`${value}`.trim().toLowerCase()) {
    case 'bike':
    case 'cycling':
      return 'bike';
    case 'walk':
    case 'walking':
      return 'walk';
    case 'public_transport':
    case 'transit':
    case 'train':
      return 'public_transport';
    default:
      return 'car';
  }
};

//   profile   the roads of OpenRouteService
//   speed     km/h, for an estimate
const TRAVEL = {
  car: { google: 'DRIVE', profile: 'driving-car', speed: 38 },
  bike: { google: 'BICYCLE', profile: 'cycling-regular', speed: 16 },
  walk: { google: 'WALK', profile: 'foot-walking', speed: 5 },
  public_transport: { google: 'TRANSIT', profile: 'driving-car', speed: 38 },
};

const minutesOf = (seconds) => Math.max(1, Math.round(seconds / 60));

const degreesToRadians = (value) => value * (Math.PI / 180);
const distanceKmBetween = (from, to) => {
  const [latDelta, lonDelta] = [to.latitude - from.latitude, to.longitude - from.longitude].map(degreesToRadians);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(degreesToRadians(from.latitude)) * Math.cos(degreesToRadians(to.latitude)) * Math.sin(lonDelta / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

const estimateRouteFallback = (from, to, mode) => {
  if (!from || !to) return null;
  const { profile, speed } = TRAVEL[normalizeTravelMode(mode)];
  const distanceKm = distanceKmBetween(from, to);
  return { source: 'estimated', profile, distanceKm, durationMinutes: Math.max(5, Math.round((distanceKm / speed) * 60)) };
};

// ---- OpenRouteService ----

const baseUrlOf = ({ baseUrl }) => (baseUrl || OPEN_ROUTE_SERVICE).replace(/\/$/, '');
const timeout = () => AbortSignal.timeout(TIMEOUT_MS);

const noWay = () => new ProviderError('not_found', 'no way');
const orNoWay = (error) => { throw error.status === 404 ? noWay() : error; };

const askOpenRouteService = async ({ from, to, mode }, { http, routing, key }) => {
  const { profile } = TRAVEL[mode];
  const { features } = await http.postJson(`${baseUrlOf(routing)}/v2/directions/${profile}/geojson`, {
    coordinates: [from, to].map(({ spot }) => [spot.longitude, spot.latitude]),
    instructions: false,
  }, { signal: timeout(), headers: { Authorization: key } }).catch(orNoWay);
  const { duration, distance } = features?.[0]?.properties?.summary ?? {};
  if (!duration) throw noWay();
  return { source: 'openrouteservice', profile, distanceKm: Math.round((distance ?? 0) / 1000), durationMinutes: minutesOf(duration) };
};

// The spot of an address, or null.
const findWithOpenRouteService = async (text, { http, routing, key }) => {
  const { features } = await http.getJson(`${baseUrlOf(routing)}/geocode/search`, { params: { text, size: 1 }, signal: timeout(), headers: { Authorization: key } });
  const [longitude, latitude] = features?.[0]?.geometry?.coordinates ?? [];
  return latitude === undefined ? null : { latitude, longitude };
};

// ---- Google Routes ----

const secondsOf = (duration) => Number(/^(\d+(?:\.\d+)?)s$/.exec(duration ?? '')?.[1] ?? NaN);

const trafficOf = (delay, minutes) => {
  if (delay <= 1) return 'green';
  return delay <= Math.max(6, Math.round(minutes * 0.15)) ? 'orange' : 'red';
};

const MOST_LINES = 3;
const linesOf = ({ legs }) => {
  const lines = (legs?.[0]?.steps ?? []).filter(({ transitDetails }) => transitDetails).map(({ transitDetails: { transitLine: line = {}, headsign } }) => ({
    vehicleType: line.vehicle?.type ?? '',
    label: [line.nameShort, line.name, headsign, line.agencies?.[0]?.name].find((name) => name?.trim())?.trim() ?? '',
  }));
  return lines
    .filter(({ vehicleType, label }, index) => (vehicleType || label)
      && lines.findIndex((other) => other.vehicleType === vehicleType && other.label === label) === index)
    .slice(0, MOST_LINES);
};

// Google finds an address by itself.
const waypoint = ({ spot, address }) => (spot ? { location: { latLng: { latitude: spot.latitude, longitude: spot.longitude } } } : { address });

// The departure is left out, that means now. A time that is over when the question arrives is refused for a car.
const askGoogle = async ({ from, to, mode }, { http, key }) => {
  const travelMode = TRAVEL[mode].google;
  const { routes } = await http.postJson(GOOGLE, {
    origin: waypoint(from),
    destination: waypoint(to),
    travelMode,
    units: 'METRIC',
    languageCode: 'en-GB',
    regionCode: 'de',
    ...(mode === 'car' ? { routingPreference: 'TRAFFIC_AWARE_OPTIMAL' } : {}),
  }, {
    signal: timeout(),
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.legs.steps.transitDetails' },
  }).catch((error) => {
    const isKeyWrong = error.status === 400 && /API_KEY_INVALID|API key not valid/.test(error.sample);
    return isKeyWrong ? Promise.reject(new ProviderError('auth', 'HTTP 400, the key is not valid')) : orNoWay(error);
  });
  if (!routes?.length) throw noWay();
  const [route] = routes;
  const seconds = secondsOf(route.duration);
  if (Number.isNaN(seconds)) throw new ProviderError('format', 'no duration');

  const durationMinutes = minutesOf(seconds);
  const withoutTraffic = secondsOf(route.staticDuration);
  const trafficDelayMinutes = withoutTraffic ? Math.max(0, durationMinutes - minutesOf(withoutTraffic)) : null;
  const lineDetailsDetailed = mode === 'public_transport' ? linesOf(route) : [];
  return {
    source: 'google_routes',
    profile: travelMode,
    distanceKm: Math.round((route.distanceMeters ?? 0) / 1000),
    durationMinutes,
    trafficDelayMinutes,
    trafficSeverity: mode === 'car' ? trafficOf(trafficDelayMinutes ?? 0, durationMinutes) : 'neutral',
    lineDetails: lineDetailsDetailed.map(({ label }) => label).filter(Boolean),
    lineDetailsDetailed,
  };
};

// ---- which one ----

//   -> { id, key, ask }, or null when the way can only be estimated
const serviceFor = (routing, { apiKey, googleRoutesApiKey }, mode) => {
  if (routing.googleRoutesEnabled && googleRoutesApiKey && (['car', 'public_transport'].includes(mode) || routing.googleRoutesForAllModes)) {
    return { id: 'google_routes', key: googleRoutesApiKey, ask: askGoogle };
  }
  if (routing.enabled && routing.provider === 'openrouteservice' && apiKey && mode !== 'public_transport') {
    return { id: 'openrouteservice', key: apiKey, ask: askOpenRouteService };
  }
  return null;
};

module.exports = { estimateRouteFallback, findWithOpenRouteService, normalizeTravelMode, serviceFor };
