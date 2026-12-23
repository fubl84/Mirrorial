const { ProviderError } = require('./errors');

// Drive times without traffic from OpenRouteService, for people who have a key or run their own server.

const DEFAULT_BASE_URL = 'https://api.openrouteservice.org';
const HOUR = 60 * 60 * 1000;

const fetch = async ({ params: { from, to } }, { http, key: { apiKey, baseUrl }, signal }) => {
  const { features } = await http.postJson(`${baseUrl}/v2/directions/driving-car/geojson`, {
    coordinates: [[from.lon, from.lat], [to.lon, to.lat]],
    instructions: false,
  }, { signal, headers: { Authorization: apiKey } }).catch((error) => {
    throw error.status === 404 ? new ProviderError('not_found', 'no way') : error;
  });
  return {
    status: 'scheduled',
    approximate: true, // free roads, no traffic
    value: { mode: 'car', minutes: Math.ceil(features[0].properties.summary.duration / 60) },
  };
};

module.exports = {
  id: 'openRouteService',
  kinds: ['route'],
  secret: {
    isStored: (secrets) => Boolean(secrets.routing?.apiKey),
    read: (secrets, { routing }) => (routing?.enabled && routing.provider === 'openrouteservice' && secrets.routing?.apiKey
      ? { apiKey: secrets.routing.apiKey, baseUrl: (routing.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '') }
      : null),
  },
  dailyCap: 100,
  attribution: { text: 'openrouteservice.org by HeiGIT', url: 'https://openrouteservice.org/' },
  covers: ({ kind, params }) => kind === 'route' && params.mode === 'car' && Boolean(params.from && params.to),
  example: (now) => ({
    key: 'example',
    kind: 'route',
    eventAt: now + HOUR,
    params: { from: { lat: 52.5251, lon: 13.3694 }, to: { lat: 52.5163, lon: 13.3777 }, arriveBy: now + HOUR, mode: 'car' },
  }),
  fetch,
};
