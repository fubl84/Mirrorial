// The ways of the travel module, each with its time or the reason why there is none.

const { readRuntimeJsonIfExists } = require('../runtime/files');
const { geocodeAddressDetailed, resolveStoredPlace } = require('./geocode');
const {
  getRouteEstimate, hasResolvedLocation, normalizeTravelMode, resolveRoutingProviderForMode,
} = require('./routes');

const resolveTravelAnchorPlace = async ({ referenceType, referenceId, label, address, household, config, geocodeCache, routingConfig, routingSecrets }) => {
  const resolveOptions = {
    preferRoutingGeocoder: true,
    routingConfig,
    routingSecrets,
  };

  const withDebug = async (place) => {
    const resolvedPlace = await resolveStoredPlace(place || {}, geocodeCache, resolveOptions);
    const geocodeDebug = await geocodeAddressDetailed(resolvedPlace.address || '', geocodeCache, resolveOptions);
    return {
      place: resolvedPlace,
      debug: {
        provider: geocodeDebug.provider,
        error: geocodeDebug.error,
        fromCache: geocodeDebug.fromCache,
        attempts: geocodeDebug.attempts,
      },
    };
  };

  if (referenceType === 'home' && household?.home) {
    return withDebug(household.home);
  }

  if (referenceType === 'member_work') {
    const member = (household?.members || []).find((entry) => entry.id === referenceId);
    return withDebug(member?.places?.work || null);
  }

  if (referenceType === 'member_school') {
    const member = (household?.members || []).find((entry) => entry.id === referenceId);
    return withDebug(member?.places?.school || null);
  }

  if (referenceType === 'saved_place') {
    return withDebug((household?.savedPlaces || []).find((entry) => entry.id === referenceId) || null);
  }

  if (referenceType === 'home_airport') {
    return withDebug({ label: config.services?.travel?.homeAirport || 'Home airport', address: config.services?.travel?.homeAirport || '' });
  }

  if (referenceType === 'closest_train_station') {
    return withDebug({ label: config.services?.travel?.closestTrainStation || 'Train station', address: config.services?.travel?.closestTrainStation || '' });
  }

  if (referenceType === 'closest_bus_station') {
    return withDebug({ label: config.services?.travel?.closestBusStation || 'Bus station', address: config.services?.travel?.closestBusStation || '' });
  }

  if (referenceType === 'closest_tube_station') {
    return withDebug({ label: config.services?.travel?.closestTubeStation || 'Tube station', address: config.services?.travel?.closestTubeStation || '' });
  }

  if (referenceType === 'custom') {
    return withDebug({ label: label || '', address: address || '' });
  }

  return { place: null, debug: null };
};

const buildTravelTimeSeverity = ({ minutes, mode }) => {
  const normalizedMode = normalizeTravelMode(mode);
  const greenMax = normalizedMode === 'walk' ? 20 : 30;
  const orangeMax = normalizedMode === 'walk' ? 40 : 60;
  if (minutes <= greenMax) return 'green';
  if (minutes <= orangeMax) return 'orange';
  return 'red';
};

const buildTravelLineDetails = (route, mode) => {
  if (normalizeTravelMode(mode) !== 'public_transport') {
    return [];
  }
  return Array.isArray(route?.lineDetails) ? route.lineDetails : [];
};

const buildTravelLineDetailsDetailed = (route, mode) => {
  if (normalizeTravelMode(mode) !== 'public_transport') {
    return [];
  }
  return Array.isArray(route?.lineDetailsDetailed)
    ? route.lineDetailsDetailed
        .map((entry) => ({
          vehicleType: entry?.vehicleType?.toString() || '',
          label: entry?.label?.toString() || '',
        }))
        .filter((entry) => entry.vehicleType || entry.label)
    : [];
};

const supportsTransitRouting = (routingConfig = {}, routingSecrets = {}) => (
  routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey)
);

const supportsTrafficAwareDriving = (routingConfig = {}, routingSecrets = {}) => (
  routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey)
);

const describeTravelAnchorRequirement = (referenceType, config) => {
  switch (referenceType) {
    case 'home':
      return 'Set a household home address with a resolved location.';
    case 'home_airport':
      return 'Fill Home Airport in the Travel integration.';
    case 'closest_train_station':
      return 'Fill Closest Train Station in the Travel integration.';
    case 'closest_bus_station':
      return 'Fill Closest Bus Station in the Travel integration.';
    case 'closest_tube_station':
      return 'Fill Closest Tube Station in the Travel integration.';
    case 'member_work':
      return 'Set the household member work place with a valid address.';
    case 'member_school':
      return 'Set the household member school place with a valid address.';
    case 'saved_place':
      return 'Choose a saved place that has a valid address.';
    case 'custom':
      return 'Enter a destination or origin address that can be geocoded.';
    default:
      return config === 'origin'
        ? 'Complete the route origin settings.'
        : 'Complete the route destination settings.';
  }
};

const buildTravelLocationIssueSummary = ({ item, origin, destination, config }) => {
  const missingParts = [];

  if (!hasResolvedLocation(origin)) {
    missingParts.push(`Origin missing. ${describeTravelAnchorRequirement(item.originType || 'home', config)}`);
  }

  if (!hasResolvedLocation(destination)) {
    missingParts.push(`Destination missing. ${describeTravelAnchorRequirement(item.destinationType || 'custom', config)}`);
  }

  return missingParts.join(' ');
};

const summarizePlaceForDebug = (place) => ({
  label: place?.label || '',
  address: place?.address || '',
  hasLocation: hasResolvedLocation(place),
  location: hasResolvedLocation(place)
    ? {
      latitude: place.location.latitude,
      longitude: place.location.longitude,
      timezone: place.location.timezone || '',
      resolvedLabel: place.location.label || '',
    }
    : null,
});

const createTravelTimes = ({ paths, writeJsonAtomic, readConfig, readHousehold, readSecrets, readGeocodeCache, writeGeocodeCache }) => {
  const readRoutingCache = async () => {
    const cache = await readRuntimeJsonIfExists(paths.routingCache, { entries: {} });
    return {
      entries: cache.entries && typeof cache.entries === 'object' ? cache.entries : {},
    };
  };

  const writeRoutingCache = async (cache) => {
    await writeJsonAtomic(paths.routingCache, cache, { spaces: 2 });
  };

  const readTravelTimeDebug = async () => readRuntimeJsonIfExists(paths.travelTimeDebug, {
    updatedAt: null,
    items: [],
    config: {},
  });

  const writeTravelTimeDebug = async (payload) => {
    await writeJsonAtomic(paths.travelTimeDebug, payload, { spaces: 2 });
  };

  const computeTravelTimeItems = async ({ items = [] }) => {
    const [config, secrets, household, geocodeCache, routingCache] = await Promise.all([
      readConfig(),
      readSecrets(),
      readHousehold(),
      readGeocodeCache(),
      readRoutingCache(),
    ]);
    const routingConfig = config.services.routing || {};
    const routingSecrets = secrets.routing || {};

    const results = [];
    const debugItems = [];
    let latestRouteFetchedAt = null;
    for (const item of items) {
      if (!item || item.enabled === false) {
        continue;
      }

      const debugItem = {
        id: item.id || `travel_item_${results.length + 1}`,
        label: item.label || item.destinationLabel || 'Route',
        input: {
          originType: item.originType || 'home',
          originReferenceId: item.originReferenceId || '',
          originLabel: item.originLabel || '',
          originAddress: item.originAddress || '',
          destinationType: item.destinationType || 'custom',
          destinationReferenceId: item.destinationReferenceId || '',
          destinationLabel: item.destinationLabel || '',
          destinationAddress: item.destinationAddress || '',
          mode: normalizeTravelMode(item.mode),
        },
        origin: null,
        destination: null,
        status: 'pending',
        summary: '',
        route: null,
      };

      const origin = await resolveTravelAnchorPlace({
        referenceType: item.originType || 'home',
        referenceId: item.originReferenceId || '',
        label: item.originLabel || '',
        address: item.originAddress || '',
        household,
        config,
        geocodeCache,
        routingConfig,
        routingSecrets,
      });
      const resolvedOrigin = origin?.place || null;
      debugItem.origin = {
        ...summarizePlaceForDebug(resolvedOrigin),
        geocode: origin?.debug || null,
      };
      const destination = await resolveTravelAnchorPlace({
        referenceType: item.destinationType || 'custom',
        referenceId: item.destinationReferenceId || '',
        label: item.destinationLabel || '',
        address: item.destinationAddress || '',
        household,
        config,
        geocodeCache,
        routingConfig,
        routingSecrets,
      });
      const resolvedDestination = destination?.place || null;
      debugItem.destination = {
        ...summarizePlaceForDebug(resolvedDestination),
        geocode: destination?.debug || null,
      };

      const mode = normalizeTravelMode(item.mode);
      const effectiveProvider = resolveRoutingProviderForMode(routingConfig, routingSecrets, mode);
      const providerCanRouteFromAddress = effectiveProvider === 'google_routes';
      const hasUsableOrigin = hasResolvedLocation(resolvedOrigin) || (providerCanRouteFromAddress && Boolean(resolvedOrigin?.address));
      const hasUsableDestination = hasResolvedLocation(resolvedDestination) || (providerCanRouteFromAddress && Boolean(resolvedDestination?.address));

      if (!hasUsableOrigin || !hasUsableDestination) {
        const summary = buildTravelLocationIssueSummary({ item, origin: resolvedOrigin, destination: resolvedDestination, config });
        results.push({
          id: item.id || `travel_item_${results.length + 1}`,
          label: item.label || item.destinationLabel || 'Route',
          mode: normalizeTravelMode(item.mode),
          status: 'missing_location',
          summary,
          severity: 'orange',
          trafficSeverity: 'neutral',
          trafficDelayMinutes: null,
          lineDetails: [],
          lineDetailsDetailed: [],
        });
        debugItems.push({
          ...debugItem,
          status: 'missing_location',
          summary,
        });
        continue;
      }

      if (mode === 'public_transport' && !supportsTransitRouting(routingConfig, routingSecrets)) {
        const summary = 'Public transport routing is not supported with the current provider. Use a transit-capable provider such as Google Routes.';
        results.push({
          id: item.id || `travel_item_${results.length + 1}`,
          label: item.label || resolvedDestination.label || resolvedDestination.location?.label || 'Route',
          originLabel: resolvedOrigin.label || resolvedOrigin.location?.label || 'Origin',
          destinationLabel: resolvedDestination.label || resolvedDestination.location?.label || 'Destination',
          mode,
          status: 'unsupported_provider',
          summary,
          durationMinutes: null,
          distanceKm: null,
          severity: 'orange',
          trafficSeverity: 'neutral',
          trafficDelayMinutes: null,
          lineDetails: [],
          lineDetailsDetailed: [],
        });
        debugItems.push({
          ...debugItem,
          status: 'unsupported_provider',
          summary,
          route: null,
        });
        continue;
      }

      const route = await getRouteEstimate({
        origin: hasResolvedLocation(resolvedOrigin) ? resolvedOrigin.location : null,
        destination: hasResolvedLocation(resolvedDestination) ? resolvedDestination.location : null,
        originPlace: resolvedOrigin,
        destinationPlace: resolvedDestination,
        routingConfig,
        routingSecrets,
        routingCache,
        mode,
      });
      const minutes = Number(route?.durationMinutes) || 0;
      const summary = route?.summary || 'No travel estimate available.';
      if (route?.fetchedAt && (!latestRouteFetchedAt || new Date(route.fetchedAt).getTime() > new Date(latestRouteFetchedAt).getTime())) {
        latestRouteFetchedAt = route.fetchedAt;
      }
      results.push({
        id: item.id || `travel_item_${results.length + 1}`,
        label: item.label || resolvedDestination.label || resolvedDestination.location?.label || 'Route',
        originLabel: resolvedOrigin.label || resolvedOrigin.location?.label || 'Origin',
        destinationLabel: resolvedDestination.label || resolvedDestination.location?.label || 'Destination',
        mode,
        status: route?.source === 'estimated' ? 'estimated' : 'live',
        summary,
        durationMinutes: minutes,
        distanceKm: route?.distanceKm || null,
        severity: buildTravelTimeSeverity({ minutes, mode }),
        trafficSeverity: route?.trafficSeverity || 'neutral',
        trafficDelayMinutes: route?.trafficDelayMinutes ?? null,
        lineDetails: buildTravelLineDetails(route, mode),
        lineDetailsDetailed: buildTravelLineDetailsDetailed(route, mode),
        fetchedAt: route?.fetchedAt || null,
      });
      debugItems.push({
        ...debugItem,
        status: route?.source === 'estimated' ? 'estimated' : 'live',
        summary,
          route: route
            ? {
              source: route.source || '',
              profile: route.profile || '',
              durationMinutes: route.durationMinutes || null,
              distanceKm: route.distanceKm || null,
              trafficSeverity: route.trafficSeverity || 'neutral',
              trafficDelayMinutes: route.trafficDelayMinutes ?? null,
              lineDetails: Array.isArray(route.lineDetails) ? route.lineDetails : [],
              lineDetailsDetailed: Array.isArray(route.lineDetailsDetailed) ? route.lineDetailsDetailed : [],
              fetchedAt: route.fetchedAt || null,
            }
            : null,
      });
    }

    await writeGeocodeCache(geocodeCache);
    await writeRoutingCache(routingCache);
    await writeTravelTimeDebug({
      updatedAt: new Date().toISOString(),
      config: {
        travelEnabled: config.services?.travel?.enabled !== false,
        routingProvider: routingConfig.provider || 'none',
        routingBaseUrl: routingConfig.baseUrl || 'https://api.openrouteservice.org',
        routingProfile: routingConfig.profile || 'driving-car',
        routingApiKeyConfigured: Boolean(routingSecrets.apiKey),
        googleRoutesEnabled: routingConfig.googleRoutesEnabled === true,
        googleRoutesForAllModes: routingConfig.googleRoutesForAllModes === true,
        googleRoutesApiKeyConfigured: Boolean(routingSecrets.googleRoutesApiKey),
        supportsTransitRouting: supportsTransitRouting(routingConfig, routingSecrets),
        supportsTrafficAwareDriving: supportsTrafficAwareDriving(routingConfig, routingSecrets),
      },
      items: debugItems,
    });
    return {
      updatedAt: latestRouteFetchedAt,
      items: results,
    };
  };

  return { computeTravelTimeItems, readTravelTimeDebug };
};

module.exports = { createTravelTimes };
