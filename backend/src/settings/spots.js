// The spot on the map of an address that somebody typed. It is the one thing in a save that the backend adds by itself.

const { isDeepStrictEqual } = require('node:util');
const { resolveStoredPlace } = require('../travel/geocode');

const placesOf = ({ home, members, savedPlaces }) => [
  home, ...members.flatMap(({ places }) => [places.work, places.school]), ...savedPlaces,
];
const outline = ({ address, location }) => ({ address, location });

// The spots that are known stay, so a save changes nothing that nobody touched.
const hasItsSpot = ({ address, location }, known) => {
  if (!address.trim()) return location === null;
  return location !== null && (location.address === address || known.some((other) => isDeepStrictEqual(other, { address, location })));
};

//   stored       the household before the save
//   privacyMode  "Nothing leaves the house" is for addresses too, as in the search of the page
const withSpots = async (household, stored, { privacyMode, readGeocodeCache, writeGeocodeCache }) => {
  const known = placesOf(stored).map(outline);
  if (placesOf(household).every((place) => hasItsSpot(place, known))) return household;
  const cache = await readGeocodeCache();
  const mayLeave = privacyMode !== 'local-only';
  const complete = async (place) => (hasItsSpot(place, known) ? place : { ...place, location: (await resolveStoredPlace(place, cache, { mayLeave })).location });
  const next = {
    ...household,
    home: await complete(household.home),
    members: await Promise.all(household.members.map(async (member) => ({
      ...member, places: { work: await complete(member.places.work), school: await complete(member.places.school) },
    }))),
    savedPlaces: await Promise.all(household.savedPlaces.map(complete)),
  };
  await writeGeocodeCache(cache);
  return next;
};

module.exports = { withSpots };
