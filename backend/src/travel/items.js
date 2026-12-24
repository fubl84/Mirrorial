// The ways of the travel module, each with its time, or with the reason why there is none.
//
//   { id, label, originLabel, destinationLabel, mode, status, code, service, durationMinutes, distanceKm, fetchedAt, severity,
//     trafficSeverity, trafficDelayMinutes, lineDetails, lineDetailsDetailed }
//     service  who was asked: google_routes, openrouteservice or ''
//     status   live | estimated | missing_location | unsupported_provider. The display reads it
//     code     '' or what is wrong:
//                no_from, no_to             nobody has entered the place yet
//                unknown_from, unknown_to   nobody finds it on the map
//                search_off                 it would have to be looked up, and nothing may leave the house
//                no_transit                 bus and train need Google Routes
//                auth, limit, network, format, not_found   what the service said. If there are minutes, they are an estimate.
//                                           Without a service `network` is about the map

const { createHttp } = require('../live');
const { ProviderError } = require('../live/errors');
const { searchPlaces } = require('../live/placeSearch');
const { createMemory } = require('./memory');
const {
  estimateRouteFallback, findWithOpenRouteService, normalizeTravelMode, serviceFor,
} = require('./routes');

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
const SHORTEST_REFRESH = 5 * MIN; // as in the display
const AFTER_SILENCE = 5 * MIN; // nobody has paid for it, and the network is often back soon

const NEAR_US = {
  home_airport: 'homeAirport', closest_train_station: 'closestTrainStation', closest_bus_station: 'closestBusStation', closest_tube_station: 'closestTubeStation',
};

// What nobody has named is stored with the English word (config/household.js). The wall says it in the language of the mirror.
const NAMELESS = { Home: 'Zuhause', Work: 'Arbeit', School: 'Schule' };
const inLanguage = (label, locale) => (locale.startsWith('de') && NAMELESS[label]) || label;

// -> { label, address, location }, the last one only for a place of the household
const placeOf = ({ type, id, label, address }, { household, travel, locale }) => {
  if (NEAR_US[type]) return { address: travel[NEAR_US[type]] };
  if (type === 'custom') return { label, address };
  const saved = household.savedPlaces.find((one) => one.id === id);
  if (type === 'saved_place') return saved ? { ...saved, label: saved.name } : {};
  const places = household.members.find((one) => one.id === id)?.places;
  const place = { home: household.home, member_work: places?.work, member_school: places?.school }[type];
  return place ? { ...place, label: inLanguage(place.label, locale) } : {};
};

const endsOf = (item) => ({
  from: { type: item.originType || 'home', id: item.originReferenceId, label: item.originLabel, address: item.originAddress },
  to: { type: item.destinationType || 'custom', id: item.destinationReferenceId, label: item.destinationLabel, address: item.destinationAddress },
});

const storedSpot = ({ address, location }) => (location && (location.address ?? address) === address ? location : null);
const nameOf = ({ label, address, location }) => label || location?.label || address || '';

const severityOf = (minutes, mode) => {
  const [green, orange] = mode === 'walk' ? [20, 40] : [30, 60];
  if (minutes === null) return 'orange';
  if (minutes <= green) return 'green';
  return minutes <= orange ? 'orange' : 'red';
};

const WITHOUT_ROUTE = {
  service: '', durationMinutes: null, distanceKm: null, trafficSeverity: 'neutral', trafficDelayMinutes: null, lineDetails: [], lineDetailsDetailed: [],
};

const kindOf = (error) => (error instanceof ProviderError ? error.kind : 'format');

const createTravelTimes = ({ readConfig, readHousehold, readSecrets, now = Date.now }) => {
  const http = createHttp();
  const remember = createMemory(now);

  // An address that has no spot in the settings. What the page offers for the same text has the same label. OpenRouteService
  // gets the way anyway. Everybody else is only asked when an address may leave the house, as in the search of the page.
  const findSpot = (address, { routing, secrets, locale, mayLeave }) => {
    const key = routing.enabled && routing.provider === 'openrouteservice' ? secrets.apiKey : '';
    return remember(['spot', key, routing.baseUrl, mayLeave, address].join('\n'), async () => {
      try {
        const own = key ? await findWithOpenRouteService(address, { http, routing, key }).catch(() => null) : null;
        if (!own && !mayLeave) return { spot: null, code: 'search_off' };
        const hits = own ? [own] : await searchPlaces(address, { http, locale });
        return { spot: hits.find(({ label }) => label === address) ?? hits[0] ?? null };
      } catch (error) {
        return { spot: null, code: 'network' };
      }
    }, ({ code }) => (code ? AFTER_SILENCE : DAY));
  };

  const askFor = async (service, { from, to, mode }, { routing, refreshMs }) => {
    const spotOrText = ({ spot, address }) => (spot ? `${spot.latitude},${spot.longitude}` : address);
    return remember(['way', service.id, service.key, routing.baseUrl, mode, spotOrText(from), spotOrText(to)].join('\n'), async () => {
      try {
        const route = await service.ask({ from, to, mode }, { http, routing, key: service.key });
        return { route: { ...route, fetchedAt: new Date(now()).toISOString() }, code: '' };
      } catch (error) {
        console.error(`[ways] ${service.id}: ${kindOf(error)}, ${error.message}`);
        return { route: null, code: kindOf(error), retryAfterMs: error.retryAfterMs ?? 0 };
      }
    }, ({ code, retryAfterMs = 0 }) => (code === 'network' ? AFTER_SILENCE : Math.max(refreshMs, retryAfterMs)));
  };

  const workOut = async (item, mode, ends, context) => {
    const { routing, secrets } = context;
    if (!ends.from.address?.trim()) return { status: 'missing_location', code: 'no_from' };
    if (!ends.to.address?.trim()) return { status: 'missing_location', code: 'no_to' };
    const service = serviceFor(routing, secrets, mode);
    if (!service && mode === 'public_transport') return { status: 'unsupported_provider', code: 'no_transit' };

    const withSpot = async (end) => {
      const spot = storedSpot(end);
      return { ...end, ...(spot || service?.id === 'google_routes' ? { spot } : await findSpot(end.address, context)) };
    };
    const [from, to] = await Promise.all([withSpot(ends.from), withSpot(ends.to)]);
    if (service?.id !== 'google_routes') {
      if (!from.spot) return { status: 'missing_location', code: from.code ?? 'unknown_from' };
      if (!to.spot) return { status: 'missing_location', code: to.code ?? 'unknown_to' };
    }

    const { route, code } = service ? await askFor(service, { from, to, mode }, context) : { route: null, code: '' };
    const asked = { code, service: service?.id ?? '' };
    if (route) return { status: 'live', ...asked, ...route };
    const estimate = mode === 'public_transport' ? null : estimateRouteFallback(from.spot, to.spot, mode);
    // Without any time the display says "check the way".
    return estimate ? { status: 'estimated', ...asked, ...estimate } : { status: 'missing_location', ...asked };
  };

  let last = { updatedAt: null, items: [], config: {} };

  const computeTravelTimeItems = async ({ items = [] }) => {
    const [config, secrets, household] = await Promise.all([readConfig(), readSecrets(), readHousehold()]);
    const { llm, routing, travel } = config.services;
    const context = {
      household,
      travel,
      routing,
      secrets: secrets.routing ?? {},
      locale: config.system.displayLocale,
      mayLeave: llm.privacyMode !== 'local-only',
      refreshMs: Math.max(SHORTEST_REFRESH, routing.refreshMinutes * MIN),
    };
    const answers = await Promise.all(items.filter((item) => item && item.enabled !== false).map(async (item, index) => {
      const mode = normalizeTravelMode(item.mode);
      const { from, to } = endsOf(item);
      const ends = { from: placeOf(from, context), to: placeOf(to, context) };
      const { source, profile, ...answer } = { ...WITHOUT_ROUTE, ...await workOut(item, mode, ends, context) };
      return {
        id: item.id || `travel_item_${index + 1}`,
        label: item.label || nameOf(ends.to) || 'Route',
        originLabel: nameOf(ends.from),
        destinationLabel: nameOf(ends.to),
        mode,
        severity: severityOf(answer.durationMinutes, mode),
        ...answer,
      };
    }));
    const updatedAt = answers.map(({ fetchedAt }) => fetchedAt).filter(Boolean).sort().at(-1) ?? null;
    last = { ...last, updatedAt: new Date(now()).toISOString(), items: answers };
    return { updatedAt, items: answers };
  };

  // What the mirror showed last, for the state of the services (state/connections.js).
  const readTravelTimeDebug = async () => last;

  return { computeTravelTimeItems, readTravelTimeDebug };
};

module.exports = { createTravelTimes };
