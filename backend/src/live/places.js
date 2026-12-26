const { recordsIn } = require('../runtime/jsonStore');
const { ProviderError } = require('./errors');

// Finds the spot a text stands for, or says that nobody knows. The first hit of a geocoder is never enough: "Lena" is
// also a town in Norway. A text is accepted only as
//   1. the name or address of a place the family saved
//   2. an address with street and house number, when a hit has the same street, number and postcode or town. Without a
//      town it is one in the town of the home
//   3. a station next to a train number, when a hit is a railway station of the same name
// Only the address or the station name leaves the house, never the rest of the text.
//
//   createPlaces({ http, store, now }) -> { find(text, options) -> Promise<Known<Place>>, known(text, options) }
//     known         what find() would say without asking anybody: Known<Place>, or null when it has to ask
//     options       { saved, home, evidence, privacyMode }
//     Place         { label, lat, lon, zone, town, state }, the last two only for an address
//     saved, home   as in household.json: { label, address, location: { name, latitude, longitude, timezone } }
//     evidence      'user' typed by the user, 'number' next to a train number, anything else: from an entry

const GEOCODER = 'https://api.transitous.org/api/v1/geocode';
const TIMEOUT_MS = 10 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const KEEP_FOUND = 180 * DAY;
const KEEP_MISSING = 7 * DAY;

const UNKNOWN = { value: null, evidence: 'unknown' };

// What may be asked in which privacy mode.
const MAY_ASK = {
  user: ['full', 'cloud-redacted', 'off'],
  number: ['full', 'cloud-redacted'],
  entry: ['full'],
};

const TRAINS = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL'];

const toRadians = (degrees) => degrees * (Math.PI / 180);
const distanceKm = (a, b) => {
  const h = Math.sin(toRadians(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(toRadians(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

// Only letters and digits, so that "Karl-Marx-Straße" and "karl marx strasse" are the same. Two numbers stay apart:
// "1/2" is not "12".
const fold = (text) => `${text ?? ''}`.normalize('NFC').toLowerCase()
  .replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
  .normalize('NFD')
  .replace(/(?<=\p{N})[^\p{L}\p{N}]+(?=\p{N})/gu, '-')
  .replace(/[^\p{L}\p{N}-]|(?<!\p{N})-|-(?!\p{N})/gu, '');
const foldStreet = (street) => fold(street).replace(/strasse$/, 'str');
const foldStation = (name) => fold(name.replace(/hbf\b/i, 'Hauptbahnhof'));

const NUMBER = '\\d{1,4}\\s?[a-z]?(?:\\s?[-/]\\s?\\d{1,4}\\s?[a-z]?)?';
const STREET_THEN_NUMBER = new RegExp(`^(\\p{L}[\\p{L}\\d .'-]*?)\\s+(${NUMBER})(?:\\s+(\\d{4,5}\\s.+))?$`, 'iu');
const NUMBER_THEN_STREET = new RegExp(`^(${NUMBER})\\s+(\\p{L}[\\p{L} .'-]*)$`, 'iu');
const NOT_A_STREET = /^(raum|zimmer|haus|halle|saal|etage|stock|room|floor|hall|suite|gate)$/i;
const TOWN = /^(?:[A-Z]{1,2}-)?(?:(\d{4,5})\s+)?(\p{L}[\p{L} .'()/-]*)$/u;

// "Praxis Sommer, Osterstraße 20, 20259 Hamburg" -> { street: 'Osterstraße', number: '20', postcode: '20259',
// towns: ['Hamburg'], others: ['Praxis Sommer'] }. `others` may hold a town as well: "Kiel, Osterstraße 20".
const parseAddress = (address) => {
  const parts = address.normalize('NFC').split(/[,;\n]+/).map((part) => part.trim()).filter(Boolean);
  for (const [index, part] of parts.entries()) {
    const [, street, number, tail] = part.match(STREET_THEN_NUMBER) ?? [];
    const [, numberFirst, streetSecond] = part.match(NUMBER_THEN_STREET) ?? [];
    const name = street ?? streetSecond;
    if (name && !NOT_A_STREET.test(name)) {
      const after = [tail, ...parts.slice(index + 1)].filter(Boolean);
      const rest = after.map((text) => text.match(TOWN)).filter(Boolean);
      const [, postcode = '', townOfPostcode] = rest.find(([, digits]) => digits) ?? [];
      return {
        street: name,
        number: number ?? numberFirst,
        postcode,
        towns: postcode ? [townOfPostcode] : rest.map(([, , town]) => town),
        others: [...parts.slice(0, index), ...after.filter((text) => !TOWN.test(text))],
      };
    }
  }
  return null;
};

// What says in which town the street is. Words that nobody can place are taken for a town: "Kiel, Hauptstraße 5" must
// not become the Hauptstraße near home.
const placeWords = ({ towns, others }) => (towns.length ? towns : others);

const COUNTRY_NAMES = ['de', 'en'].map((language) => new Intl.DisplayNames([language], { type: 'region' }));
const isCountry = (text, { country }) => Boolean(country) && COUNTRY_NAMES.some((names) => fold(names.of(country)) === fold(text));

// The levels are those of OpenStreetMap: 4 is a state, 6 a county, 8 a town, and below that are the parts of a town. A town
// that is its own county or state, like Hamburg, stands only on that level.
const STATE_LEVEL = 4;
const LOWEST_TOWN_LEVEL = 8;
const townsOf = ({ areas }) => {
  const levels = areas.map(({ adminLevel }) => adminLevel).filter((level) => level > 2 && level <= LOWEST_TOWN_LEVEL);
  return areas.filter(({ adminLevel }) => adminLevel === Math.max(...levels)).map(({ name }) => name);
};

const isSameAddress = (hit, address, homeTown) => {
  const { street, number, postcode } = address;
  if (foldStreet(hit.street) !== foldStreet(street) || fold(hit.houseNumber) !== fold(number)) {
    return false;
  }
  if (postcode) {
    return hit.zip === postcode;
  }
  const words = placeWords(address);
  if (words.length) {
    // All of them: "Altstadt, Kiel" is not the Altstadt of Hamburg. The country alone does not say which of the many
    // streets of that name is meant.
    const towns = words.filter((word) => !isCountry(word, hit));
    return towns.length > 0 && towns.every((town) => hit.areas.some(({ name, adminLevel }) => adminLevel > 2 && fold(name) === fold(town)));
  }
  return Boolean(homeTown) && townsOf(hit).some((town) => fold(town) === fold(homeTown));
};

// Several hits are fine when they are the same spot, like a building with five doors. Otherwise nobody knows which one
// is meant.
const onlySpot = (hits, withinKm) => (
  hits.length > 0 && hits.every((hit) => distanceKm(hit, hits[0]) <= withinKm) ? hits[0] : null
);

const toLatLon = (location) => (location ? { lat: location.latitude, lon: location.longitude } : null);
const nearText = ({ lat, lon }) => `${lat.toFixed(1)},${lon.toFixed(1)}`;

// A question to the geocoder: what is sent, and which hit counts.
const addressQuestion = (address, homeLocation) => {
  const { street, number, postcode, towns } = address;
  const town = [postcode, towns.join(', ')].filter(Boolean).join(' ');
  const home = toLatLon(homeLocation);
  return {
    cacheKey: `address:${foldStreet(street)}:${fold(number)}:${postcode || fold(placeWords(address).join(', ')) || `home ${fold(homeLocation?.name)}`}`,
    params: {
      type: 'ADDRESS',
      text: [`${street} ${number}`, town].filter(Boolean).join(', '),
      ...(town || !home ? {} : { place: nearText(home) }),
    },
    pick: (hits) => onlySpot(hits.filter((hit) => isSameAddress(hit, address, homeLocation?.name)), 0.3),
  };
};

const stationQuestion = (name) => ({
  cacheKey: `station:${foldStation(name)}`,
  params: { type: 'STOP', text: name },
  pick: (hits) => onlySpot(hits.filter((hit) => foldStation(hit.name) === foldStation(name)
    && hit.modes?.some((mode) => TRAINS.includes(mode))), 1),
});

const areasOf = (hit) => (hit.type === 'ADDRESS'
  ? { town: townsOf(hit)[0], state: hit.areas.find(({ adminLevel }) => adminLevel === STATE_LEVEL)?.name }
  : {});

const createPlaces = ({ http, store, now }) => {
  const cache = new Map(Object.entries(recordsIn(store.read())));
  let quietUntil = 0;

  const isFresh = ({ at, place }) => now() - at < (place ? KEEP_FOUND : KEEP_MISSING);

  const remember = async (key, place) => {
    cache.set(key, { at: now(), place });
    await store.write(Object.fromEntries([...cache].filter(([, entry]) => isFresh(entry))));
  };

  const ask = async ({ cacheKey, params, pick }) => {
    if (now() < quietUntil) {
      return null;
    }
    let hit;
    try {
      hit = pick(await http.getJson(GEOCODER, { params: { ...params, language: 'de' }, signal: AbortSignal.timeout(TIMEOUT_MS) }));
    } catch (error) {
      // No answer says nothing about the place, so it is not remembered. The geocoder is left alone for an hour.
      quietUntil = now() + Math.max(HOUR, error instanceof ProviderError ? error.retryAfterMs : 0);
      return null;
    }
    const place = hit && { label: hit.name, lat: hit.lat, lon: hit.lon, zone: hit.tz, ...areasOf(hit) };
    await remember(cacheKey, place);
    return place;
  };

  const questionFor = (text, { home, evidence, privacyMode }) => {
    const source = MAY_ASK[evidence] ? evidence : 'entry';
    if (!MAY_ASK[source].includes(privacyMode)) {
      return null;
    }
    if (source === 'number') {
      return stationQuestion(text);
    }
    const address = parseAddress(text);
    return address && addressQuestion(address, home?.location);
  };

  const answered = (place) => (place ? { value: place, evidence: 'provider' } : UNKNOWN);

  const known = (rawText, { saved = [], home = null, evidence, privacyMode }) => {
    const text = rawText.trim();
    const own = [home, ...saved].find((place) => place?.location && fold(text)
      && [place.label, place.address].some((name) => fold(name) === fold(text)));
    if (own) {
      return { value: { label: own.label, ...toLatLon(own.location), zone: own.location.timezone }, evidence: 'user' };
    }
    const question = questionFor(text, { home, evidence, privacyMode });
    if (!question) {
      return UNKNOWN;
    }
    const entry = cache.get(question.cacheKey);
    return entry && isFresh(entry) ? answered(entry.place) : null;
  };

  const search = async (text, options) => known(text, options) ?? answered(await ask(questionFor(text.trim(), options)));

  // One question at a time: the same address in five entries is asked once, and the geocoder is never flooded.
  let queue = Promise.resolve();
  const find = (text, options) => {
    const answer = queue.then(() => search(text, options));
    queue = answer.catch(() => {});
    return answer;
  };

  return { find, known };
};

module.exports = {
  areasOf, createPlaces, distanceKm, foldStation, isAddress: (text) => parseAddress(text) !== null,
};
