// How long a way takes: from Google Routes, OpenRouteService or, without both, an estimate.

const axios = require('axios');
const { normalizeAddressKey } = require('./geocode');

const normalizeTravelMode = (value = '') => {
  switch (`${value}`.trim().toLowerCase()) {
    case 'car':
      return 'car';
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

const hasResolvedLocation = (place) => place?.location?.latitude !== undefined && place?.location?.longitude !== undefined;

const degreesToRadians = (value) => value * (Math.PI / 180);

const calculateDistanceKm = (origin, destination) => {
  if (!origin || !destination) {
    return null;
  }

  const earthRadiusKm = 6371;
  const latDelta = degreesToRadians(destination.latitude - origin.latitude);
  const lonDelta = degreesToRadians(destination.longitude - origin.longitude);
  const lat1 = degreesToRadians(origin.latitude);
  const lat2 = degreesToRadians(destination.latitude);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(lonDelta / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c);
};

const buildRoutingCacheKey = ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  provider,
  profile,
  mode,
}) => {
  const originToken = origin
    ? `${origin.latitude}:${origin.longitude}`
    : `addr:${normalizeAddressKey(originPlace?.address || '')}`;
  const destinationToken = destination
    ? `${destination.latitude}:${destination.longitude}`
    : `addr:${normalizeAddressKey(destinationPlace?.address || '')}`;

  return [
    provider || 'estimated',
    profile || 'driving-car',
    mode || 'car',
    originToken,
    destinationToken,
  ].join(':');
};

const inferRoutingProfile = (mode = 'auto') => {
  if (mode === 'bike') {
    return 'cycling-regular';
  }
  if (mode === 'walk') {
    return 'foot-walking';
  }
  return 'driving-car';
};

const estimateRouteFallback = (origin, destination, mode = 'auto') => {
  const distanceKm = calculateDistanceKm(origin, destination);
  if (distanceKm === null) {
    return null;
  }

  const averageSpeedKmH = mode === 'walk'
    ? 5
    : mode === 'bike'
      ? 16
      : mode === 'train'
        ? 55
        : 38;
  const durationMinutes = Math.max(5, Math.round((distanceKm / averageSpeedKmH) * 60));

  return {
    source: 'estimated',
    profile: inferRoutingProfile(mode),
    distanceKm,
    durationMinutes,
    summary: `About ${durationMinutes} min from home`,
  };
};

const fetchOpenRouteServiceEstimate = async (origin, destination, routingConfig, routingSecrets) => {
  const baseUrl = (routingConfig.baseUrl || 'https://api.openrouteservice.org').replace(/\/$/, '');
  const profile = routingConfig.profile || 'driving-car';
  const response = await axios.post(`${baseUrl}/v2/directions/${encodeURIComponent(profile)}/geojson`, {
    coordinates: [
      [origin.longitude, origin.latitude],
      [destination.longitude, destination.latitude],
    ],
  }, {
    headers: {
      Authorization: routingSecrets.apiKey,
      'content-type': 'application/json',
    },
    timeout: 15000,
  });

  const segment = response.data?.features?.[0]?.properties?.segments?.[0];
  const summary = response.data?.features?.[0]?.properties?.summary;
  const durationSeconds = segment?.duration || summary?.duration;
  const distanceMeters = segment?.distance || summary?.distance;
  if (!durationSeconds || !distanceMeters) {
    return null;
  }

  const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const distanceKm = Math.round(distanceMeters / 1000);
  return {
    source: 'openrouteservice',
    profile,
    distanceKm,
    durationMinutes,
    summary: `About ${durationMinutes} min from home`,
    trafficSeverity: 'neutral',
    trafficDelayMinutes: null,
  };
};

const parseGoogleDurationSeconds = (value) => {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const match = value.match(/^(-?\d+(?:\.\d+)?)s$/);
  if (!match) {
    return null;
  }
  return Number(match[1]);
};

const mapGoogleTravelMode = (mode = 'car') => {
  switch (normalizeTravelMode(mode)) {
    case 'bike':
      return 'BICYCLE';
    case 'walk':
      return 'WALK';
    case 'public_transport':
      return 'TRANSIT';
    default:
      return 'DRIVE';
  }
};

const buildTrafficSeverity = (delayMinutes, durationMinutes) => {
  if (!Number.isFinite(delayMinutes) || delayMinutes <= 1) {
    return 'green';
  }
  if (delayMinutes <= 6 || delayMinutes <= Math.max(3, Math.round((durationMinutes || 0) * 0.15))) {
    return 'orange';
  }
  return 'red';
};

const buildGoogleTransitLineDetail = (transit = {}) => {
  const line = transit.transitLine || {};
  const rawLabel = [line.nameShort, line.name, transit.headsign, line.agencies?.[0]?.name]
    .map((value) => value?.toString().trim())
    .find(Boolean);
  const vehicleType = line.vehicle?.type?.toString().trim() || '';

  if (!rawLabel && !vehicleType) {
    return null;
  }

  return {
    vehicleType,
    label: rawLabel || '',
  };
};

const extractGoogleTransitLineDetails = (route) => {
  const steps = route?.legs?.[0]?.steps;
  if (!Array.isArray(steps)) {
    return [];
  }

  const details = steps
    .map((step) => {
      const transit = step?.transitDetails;
      if (!transit) {
        return null;
      }
      return buildGoogleTransitLineDetail(transit);
    })
    .filter(Boolean);

  const seen = new Set();
  const unique = [];
  for (const detail of details) {
    const key = `${detail.vehicleType}:${detail.label}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(detail);
    if (unique.length >= 3) {
      break;
    }
  }
  return unique;
};

const buildGoogleWaypoint = (location, place) => {
  if (location?.latitude !== undefined && location?.longitude !== undefined) {
    return {
      location: {
        latLng: {
          latitude: location.latitude,
          longitude: location.longitude,
        },
      },
    };
  }

  if (place?.address) {
    return {
      address: place.address,
    };
  }

  return null;
};

const fetchGoogleRoutesEstimate = async ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  routingSecrets,
  mode = 'car',
}) => {
  const travelMode = mapGoogleTravelMode(mode);
  const originWaypoint = buildGoogleWaypoint(origin, originPlace);
  const destinationWaypoint = buildGoogleWaypoint(destination, destinationPlace);
  if (!originWaypoint || !destinationWaypoint) {
    return null;
  }
  const body = {
    origin: originWaypoint,
    destination: destinationWaypoint,
    travelMode,
    units: 'METRIC',
    languageCode: 'en-GB',
    regionCode: 'de',
    departureTime: new Date().toISOString(),
  };

  if (travelMode === 'DRIVE') {
    body.routingPreference = 'TRAFFIC_AWARE_OPTIMAL';
  }

  const response = await axios.post('https://routes.googleapis.com/directions/v2:computeRoutes', body, {
    headers: {
      'X-Goog-Api-Key': routingSecrets.googleRoutesApiKey,
      'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.legs.steps.transitDetails',
      'content-type': 'application/json',
    },
    timeout: 15000,
  });

  const route = response.data?.routes?.[0];
  if (!route) {
    return null;
  }

  const durationSeconds = parseGoogleDurationSeconds(route.duration);
  const staticDurationSeconds = parseGoogleDurationSeconds(route.staticDuration);
  const distanceMeters = route.distanceMeters;
  if (!durationSeconds || !distanceMeters) {
    return null;
  }

  const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const distanceKm = Math.round(distanceMeters / 1000);
  const staticMinutes = Number.isFinite(staticDurationSeconds) ? Math.max(1, Math.round(staticDurationSeconds / 60)) : null;
  const delayMinutes = staticMinutes !== null ? Math.max(0, durationMinutes - staticMinutes) : null;
  const trafficSeverity = travelMode === 'DRIVE'
    ? buildTrafficSeverity(delayMinutes, durationMinutes)
    : 'neutral';

  const summary = travelMode === 'TRANSIT'
    ? `About ${durationMinutes} min by public transport`
    : (travelMode === 'DRIVE'
      ? (delayMinutes && delayMinutes > 0
        ? `About ${durationMinutes} min with traffic`
        : `About ${durationMinutes} min`)
      : `About ${durationMinutes} min`);

  return {
    source: 'google_routes',
    profile: travelMode,
    distanceKm,
    durationMinutes,
    staticDurationMinutes: staticMinutes,
    trafficDelayMinutes: delayMinutes,
    trafficSeverity,
    summary,
    lineDetails: travelMode === 'TRANSIT'
      ? extractGoogleTransitLineDetails(route)
          .map((detail) => detail.label)
          .filter(Boolean)
      : [],
    lineDetailsDetailed: travelMode === 'TRANSIT' ? extractGoogleTransitLineDetails(route) : [],
  };
};

const resolveRoutingProviderForMode = (routingConfig, routingSecrets, mode = 'car') => {
  const normalizedMode = normalizeTravelMode(mode);
  const googleEnabled = routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey);

  if (googleEnabled && (normalizedMode === 'car' || normalizedMode === 'public_transport' || routingConfig.googleRoutesForAllModes === true)) {
    return 'google_routes';
  }

  if (routingConfig.enabled && routingConfig.provider === 'openrouteservice' && normalizedMode !== 'public_transport' && Boolean(routingSecrets.apiKey)) {
    return 'openrouteservice';
  }

  return 'estimated';
};

const getRouteEstimate = async ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  routingConfig,
  routingSecrets,
  routingCache,
  mode = 'auto',
}) => {
  if ((!origin && !originPlace?.address) || (!destination && !destinationPlace?.address)) {
    return null;
  }

  const effectiveProvider = resolveRoutingProviderForMode(routingConfig, routingSecrets, mode);
  const profile = effectiveProvider === 'google_routes'
    ? mapGoogleTravelMode(mode)
    : (routingConfig.enabled ? (routingConfig.profile || inferRoutingProfile(mode)) : inferRoutingProfile(mode));
  const cacheKey = buildRoutingCacheKey({
    origin,
    destination,
    originPlace,
    destinationPlace,
    provider: effectiveProvider,
    profile,
    mode: normalizeTravelMode(mode),
  });
  const refreshMinutes = Number(routingConfig.refreshMinutes) || 30;
  const cachedEntry = routingCache.entries?.[cacheKey];
  const isFresh = cachedEntry?.fetchedAt
    && (Date.now() - new Date(cachedEntry.fetchedAt).getTime()) < (refreshMinutes * 60000);

  if (isFresh && cachedEntry?.route) {
    return {
      ...cachedEntry.route,
      fetchedAt: cachedEntry.route?.fetchedAt || cachedEntry.fetchedAt,
    };
  }

  let route = null;
  try {
    if (effectiveProvider === 'google_routes') {
      route = await fetchGoogleRoutesEstimate({
        origin,
        destination,
        originPlace,
        destinationPlace,
        routingSecrets,
        mode,
      });
    } else if (effectiveProvider === 'openrouteservice') {
      route = await fetchOpenRouteServiceEstimate(origin, destination, routingConfig, routingSecrets);
    }
  } catch (error) {
    route = null;
  }

  if (!route && normalizeTravelMode(mode) !== 'public_transport') {
    route = estimateRouteFallback(origin, destination, mode);
  }

  if (route) {
    const fetchedAt = new Date().toISOString();
    const routeWithMeta = {
      ...route,
      fetchedAt,
    };
    routingCache.entries[cacheKey] = {
      fetchedAt,
      route: routeWithMeta,
    };
    return routeWithMeta;
  }

  return route;
};

module.exports = { estimateRouteFallback, getRouteEstimate, hasResolvedLocation, normalizeTravelMode, resolveRoutingProviderForMode };
