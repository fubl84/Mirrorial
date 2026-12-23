const { ProviderError } = require('./errors');
const { distanceKm } = require('./places');

// Ways from Google Routes, for people who have a key and switched it on: by car with traffic, and by bus and train.

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const SLOW_CAR_KM_PER_H = 40;

const waypoint = ({ lat, lon }) => ({ location: { latLng: { latitude: lat, longitude: lon } } });
const seconds = (duration) => Number(duration.replace('s', ''));

const compute = async ({ params: { from, to } }, { http, key, signal }, fields, body) => {
  const { routes } = await http.postJson(ENDPOINT, { origin: waypoint(from), destination: waypoint(to), ...body }, {
    signal,
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fields },
  }).catch((error) => {
    throw error.status === 400 && /API_KEY_INVALID|API key not valid/.test(error.sample)
      ? new ProviderError('auth', 'HTTP 400, the key is not valid')
      : error;
  });
  if (!routes?.length) {
    throw new ProviderError('not_found', 'no way');
  }
  return routes[0];
};

// Google takes no arrival time for a car, so the departure is guessed from the distance. Leaving it out means now, and a
// departure in the past is refused.
const byCar = async (lookup, context) => {
  const { from, to, arriveBy } = lookup.params;
  const departAt = arriveBy - (distanceKm(from, to) / SLOW_CAR_KM_PER_H) * HOUR;
  const { duration } = await compute(lookup, context, 'routes.duration', {
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
    ...(departAt > context.now + MIN ? { departureTime: new Date(departAt).toISOString() } : {}),
  });
  return {
    // The traffic of a drive that starts much later is a forecast.
    status: departAt - context.now <= HOUR ? 'live' : 'scheduled',
    value: { mode: 'car', minutes: Math.ceil(seconds(duration) / 60) },
  };
};

// Google does not say whether the times are live. `minutes` counts from leaving home until arriveBy, so it starts with
// the walk to the first stop.
const byRide = async (lookup, context) => {
  const { arriveBy } = lookup.params;
  const { duration, legs } = await compute(lookup, context, 'routes.duration,routes.legs.steps.staticDuration,routes.legs.steps.transitDetails', {
    travelMode: 'TRANSIT',
    arrivalTime: new Date(arriveBy).toISOString(),
  });
  const { steps } = legs[0];
  const firstRide = steps.findIndex((step) => step.transitDetails);
  if (firstRide < 0) {
    return { status: 'scheduled', value: { mode: 'walk', minutes: Math.ceil(seconds(duration) / 60) } };
  }
  const walk = steps.slice(0, firstRide).reduce((sum, step) => sum + seconds(step.staticDuration ?? '0s'), 0);
  const leaveAt = Date.parse(steps[firstRide].transitDetails.stopDetails.departureTime) - walk * 1000;
  return { status: 'scheduled', value: { mode: 'public_transport', minutes: Math.ceil((arriveBy - leaveAt) / MIN) } };
};

module.exports = {
  id: 'googleRoutes',
  kinds: ['route'],
  secret: {
    isStored: (secrets) => Boolean(secrets.routing?.googleRoutesApiKey),
    read: (secrets, { routing }) => (routing?.googleRoutesEnabled && secrets.routing?.googleRoutesApiKey) || null,
  },
  // Google's terms do not allow to keep a result, so it does not stay as the plan once it is out of date.
  keepsPlan: false,
  dailyCap: 100,
  attribution: { text: 'Google Maps', url: 'https://www.google.com/maps' },
  covers: ({ kind, params }) => kind === 'route' && ['car', 'public_transport'].includes(params.mode) && Boolean(params.from && params.to),
  example: (now) => ({
    key: 'example',
    kind: 'route',
    eventAt: now + HOUR,
    params: { from: { lat: 52.5251, lon: 13.3694 }, to: { lat: 52.5163, lon: 13.3777 }, arriveBy: now + HOUR, mode: 'car' },
  }),
  fetch: (lookup, context) => (lookup.params.mode === 'car' ? byCar : byRide)(lookup, context),
};
