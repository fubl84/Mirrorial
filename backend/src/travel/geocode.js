// From an address to a spot on the map, for the household and the ways of the travel module.

const axios = require('axios');
const { readRuntimeJsonIfExists } = require('../runtime/files');

const normalizeAddressKey = (value) => value.toString().trim().toLowerCase();

const geocodeWithOpenMeteo = async (trimmedAddress) => {
  const response = await axios.get('https://geocoding-api.open-meteo.com/v1/search', {
    params: {
      name: trimmedAddress,
      count: 1,
      language: 'en',
      format: 'json',
    },
    timeout: 8000,
  });

  const place = response.data?.results?.[0];
  if (!place) {
    return { provider: 'open-meteo', location: null, error: 'no_result' };
  }

  return {
    provider: 'open-meteo',
    location: {
      label: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone || 'UTC',
      country: place.country || '',
      name: place.name || '',
      admin1: place.admin1 || '',
      resolvedAt: new Date().toISOString(),
    },
    error: null,
  };
};

const geocodeWithOpenRouteService = async (trimmedAddress, routingConfig = {}, routingSecrets = {}) => {
  if (routingConfig.provider !== 'openrouteservice' || !routingSecrets.apiKey) {
    return { provider: 'openrouteservice', location: null, error: 'not_configured' };
  }

  const baseUrl = (routingConfig.baseUrl || 'https://api.openrouteservice.org').replace(/\/$/, '');
  const response = await axios.get(`${baseUrl}/geocode/search`, {
    params: {
      text: trimmedAddress,
      size: 1,
    },
    headers: {
      Authorization: routingSecrets.apiKey,
    },
    timeout: 15000,
  });

  const feature = response.data?.features?.[0];
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return { provider: 'openrouteservice', location: null, error: 'no_result' };
  }

  const properties = feature.properties || {};
  return {
    provider: 'openrouteservice',
    location: {
      label: properties.label || properties.name || trimmedAddress,
      latitude: Number(coordinates[1]),
      longitude: Number(coordinates[0]),
      timezone: properties.timezone || 'UTC',
      country: properties.country || '',
      name: properties.name || '',
      admin1: properties.region || properties.localadmin || '',
      resolvedAt: new Date().toISOString(),
    },
    error: null,
  };
};

const geocodeAddressDetailed = async (address, geocodeCache, options = {}) => {
  const trimmedAddress = address.trim();
  if (!trimmedAddress) {
    return {
      location: null,
      provider: 'none',
      error: 'empty_address',
      fromCache: false,
      attempts: [],
    };
  }

  const cacheKey = normalizeAddressKey(trimmedAddress);
  if (geocodeCache.entries[cacheKey]) {
    return {
      location: geocodeCache.entries[cacheKey],
      provider: 'cache',
      error: null,
      fromCache: true,
      attempts: [],
    };
  }

  const attempts = [];

  try {
    if (options.preferRoutingGeocoder) {
      try {
        const orsResult = await geocodeWithOpenRouteService(trimmedAddress, options.routingConfig, options.routingSecrets);
        attempts.push({ provider: orsResult.provider, error: orsResult.error });
        if (orsResult.location) {
          geocodeCache.entries[cacheKey] = orsResult.location;
          return {
            location: orsResult.location,
            provider: orsResult.provider,
            error: null,
            fromCache: false,
            attempts,
          };
        }
      } catch (error) {
        attempts.push({ provider: 'openrouteservice', error: error.response?.data?.error?.message || error.message || 'request_failed' });
      }
    }

    try {
      const openMeteoResult = await geocodeWithOpenMeteo(trimmedAddress);
      attempts.push({ provider: openMeteoResult.provider, error: openMeteoResult.error });
      if (openMeteoResult.location) {
        geocodeCache.entries[cacheKey] = openMeteoResult.location;
        return {
          location: openMeteoResult.location,
          provider: openMeteoResult.provider,
          error: null,
          fromCache: false,
          attempts,
        };
      }
    } catch (error) {
      attempts.push({ provider: 'open-meteo', error: error.response?.data?.reason || error.message || 'request_failed' });
    }

    geocodeCache.entries[cacheKey] = null;
    return {
      location: null,
      provider: attempts[0]?.provider || 'unknown',
      error: attempts.map((attempt) => `${attempt.provider}:${attempt.error}`).join(', ') || 'no_result',
      fromCache: false,
      attempts,
    };
  } catch (error) {
    return {
      location: null,
      provider: 'unknown',
      error: error.message || 'request_failed',
      fromCache: false,
      attempts,
    };
  }
};

const geocodeAddress = async (address, geocodeCache, options = {}) => {
  const result = await geocodeAddressDetailed(address, geocodeCache, options);
  return result.location;
};

const resolveStoredPlace = async (place, geocodeCache, options = {}) => {
  const nextPlace = {
    label: place?.label || '',
    address: place?.address || '',
    location: place?.location || null,
  };

  if (!nextPlace.address.trim()) {
    nextPlace.location = null;
    return nextPlace;
  }

  // The first hit is not better than the one that the user picked from a list.
  if (nextPlace.location?.picked && nextPlace.location.address === nextPlace.address) {
    return nextPlace;
  }

  const resolvedLocation = await geocodeAddress(nextPlace.address, geocodeCache, options);
  nextPlace.location = resolvedLocation
    ? {
      ...resolvedLocation,
      address: nextPlace.address,
    }
    : (nextPlace.location && nextPlace.location.address === nextPlace.address ? nextPlace.location : null);

  return nextPlace;
};

const createGeocodeCache = ({ paths, writeJsonAtomic }) => {
  const readGeocodeCache = async () => {
    const cache = await readRuntimeJsonIfExists(paths.geocodeCache, { entries: {} });
    return {
      entries: cache.entries && typeof cache.entries === 'object' ? cache.entries : {},
    };
  };

  const writeGeocodeCache = async (cache) => {
    await writeJsonAtomic(paths.geocodeCache, cache, { spaces: 2, mode: 0o600 });
  };

  return { readGeocodeCache, writeGeocodeCache };
};

module.exports = { createGeocodeCache, geocodeAddressDetailed, normalizeAddressKey, resolveStoredPlace };
