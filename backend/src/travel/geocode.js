// From an address to a spot on the map, for the household.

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
  return place ? {
    label: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: place.timezone || 'UTC',
    country: place.country || '',
    name: place.name || '',
    admin1: place.admin1 || '',
    resolvedAt: new Date().toISOString(),
  } : null;
};

const geocodeAddress = async (address, geocodeCache, mayLeave) => {
  const trimmedAddress = address.trim();
  const cacheKey = normalizeAddressKey(trimmedAddress);
  if (geocodeCache.entries[cacheKey]) {
    return geocodeCache.entries[cacheKey];
  }
  if (!mayLeave) return null;
  const location = await geocodeWithOpenMeteo(trimmedAddress).catch(() => null);
  geocodeCache.entries[cacheKey] = location;
  return location;
};

//   mayLeave  false: an address stays in the house, and only what is known already gives it a spot
const resolveStoredPlace = async (place, geocodeCache, { mayLeave }) => {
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

  const resolvedLocation = await geocodeAddress(nextPlace.address, geocodeCache, mayLeave);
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

module.exports = { createGeocodeCache, resolveStoredPlace };
