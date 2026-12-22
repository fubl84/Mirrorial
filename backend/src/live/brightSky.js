const { ProviderError } = require('./errors');

// Official warnings of the German weather service (DWD), read through Bright Sky.

const ENDPOINT = 'https://api.brightsky.dev/alerts';

// A rough box. What lies in the box but outside Germany gets a 404 once and is not asked again.
const GERMANY = { south: 47.2, north: 55.1, west: 5.8, east: 15.1 };
const inBox = ({ lat, lon }) => lat >= GERMANY.south && lat <= GERMANY.north && lon >= GERMANY.west && lon <= GERMANY.east;

const fetch = async ({ params: { from } }, { http, signal }) => {
  const { alerts } = await http.getJson(ENDPOINT, { signal, params: { lat: from.lat.toFixed(2), lon: from.lon.toFixed(2) } })
    .catch((error) => {
      throw error.status === 404 ? new ProviderError('not_found', 'outside Germany') : error;
    });
  // A warning without a known kind, severity or end cannot be put into words, so it is left out. An all-clear
  // comes in the same list.
  const warnings = alerts
    .filter((alert) => alert.status === 'actual' && alert.response_type !== 'allclear' && alert.event_code && alert.severity && alert.expires)
    .map((alert) => ({
      code: alert.event_code,
      severity: alert.severity,
      onset: Date.parse(alert.onset),
      expires: Date.parse(alert.expires),
    }));
  return { status: 'live', value: { warnings } };
};

module.exports = {
  id: 'brightSky',
  kinds: ['alerts'],
  secret: null,
  dailyCap: 200,
  attribution: { text: 'Deutscher Wetterdienst, Bright Sky', url: 'https://brightsky.dev/' },
  covers: ({ kind, params }) => kind === 'alerts' && Boolean(params.from) && inBox(params.from),
  example: (now) => ({ key: 'example', kind: 'alerts', eventAt: now, params: { from: { lat: 52.52, lon: 13.37 } } }),
  fetch,
};
