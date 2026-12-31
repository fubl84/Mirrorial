// The weather for everybody who shows it: one answer for each place, and a service is asked again after half an hour.
//
//   createWeather({ http, store, now, readService, log })
//     store         where the places that were only a text are kept, see runtime/jsonStore.js
//     readService   () -> Promise<{ id: 'open-meteo' | 'openweathermap', key }>, as it is chosen in the settings right now
//
//   Place = { lat, lon } or { text }
//   read(place)   -> what GET /api/display/weather answers, see test/fixtures/contract/README.md. A PublicError when there is nothing
//   locate(place) -> { lat, lon }, also of a place that is only a text
//   test()        asks for a public place now -> state()
//   state()       -> { state, code, lastAnswerAt } of the chosen service, as in GET /api/state

const { ProviderError } = require('../live/errors');
const { searchPlaces } = require('../live/placeSearch');
const { recordsIn } = require('../runtime/jsonStore');
const { PublicError } = require('../security/errors');

const SERVICES = { 'open-meteo': require('./openMeteo'), openweathermap: require('./openWeather') };

const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const FRESH = 30 * MIN;
const OLD = HOUR; // from then on the wall says from when it is
const WORTHLESS = 12 * HOUR;
const TIMEOUT_MS = 8 * SECOND; // the display waits 10 seconds

// After a failure the service is left alone for this long. Without a network it is asked again soon, and then less and less
// often: a mirror that was just switched on has no Wi-Fi yet.
const WAIT = { format: 30 * MIN, limit: HOUR, auth: HOUR, not_found: 24 * HOUR };
const waitForNetwork = (tries) => Math.min(15 * SECOND * 2 ** tries, 5 * MIN);
const MOST_PLACES = 20;

const SENTENCES = {
  key_missing: 'The weather service needs a key.',
  auth: 'The weather service refuses the key.',
  limit: 'The weather service was asked too often.',
  network: 'The weather service does not answer.',
  format: 'The weather service gave an answer that the mirror cannot read.',
  not_found: 'The weather service does not know this place.',
};
const refusal = (code) => new PublicError(SENTENCES[code], code === 'not_found' ? 404 : 503, code);

const PUBLIC_PLACE = { lat: 52.52, lon: 13.41 };

const nameOf = ({ text, lat, lon }) => text ?? `${lat.toFixed(2)},${lon.toFixed(2)}`;

// A town is not found together with its postal code.
const withoutNumbers = (text) => text.replace(/\d[\d-]*/g, '').split(',').map((part) => part.trim()).filter(Boolean).join(', ');

const isoOf = (time) => new Date(time).toISOString();

const createWeather = ({ http, store, now, readService, log = console.error }) => {
  //   Failure = { code, until, key, tries }
  const services = {}; // id -> { lastAnswerAt, failure }
  const answers = new Map(); // `${id} ${place}` -> { at, value, failure, asking }
  const spots = new Map(Object.entries(recordsIn(store.read())).filter(([, { lat, lon }]) => Number.isFinite(lat) && Number.isFinite(lon)));

  const findSpot = async (text) => {
    if (!spots.has(text)) {
      const search = async (words) => (await searchPlaces(words, { http, locale: 'de', onlyTowns: true }))[0];
      const words = withoutNumbers(text);
      const town = await search(text) ?? (words && words !== text ? await search(words) : null);
      if (!town) throw new ProviderError('not_found', 'no such place');
      spots.set(text, { lat: town.latitude, lon: town.longitude });
      await store.write(Object.fromEntries(spots)).catch((error) => log(`[weather] could not keep a place: ${error.message}`));
    }
    return spots.get(text);
  };

  const locate = async (place) => (place.text ? findSpot(place.text) : place);

  const askService = async ({ id, key }, place) => {
    const service = SERVICES[id];
    const spot = service.knowsNames ? place : await locate(place);
    return service.fetch(spot, { http, key, signal: AbortSignal.timeout(TIMEOUT_MS) });
  };

  // It never throws: what came of it is in `entry` and in `services`.
  const ask = async ({ id, key }, place, entry) => {
    try {
      const value = await askService({ id, key }, place);
      Object.assign(entry, { at: now(), value, failure: null });
      services[id] = { lastAnswerAt: isoOf(now()), failure: null };
    } catch (error) {
      const code = error instanceof ProviderError ? error.kind : 'format';
      const before = services[id]?.failure;
      // Several places that fail in the same moment are one try.
      const tries = before?.code === code ? before.tries + (now() >= before.until ? 1 : 0) : 0;
      const failure = { code, until: now() + Math.max(WAIT[code] ?? waitForNetwork(tries), error.retryAfterMs ?? 0), key, tries };
      entry.failure = failure;
      // A place that nobody knows is no trouble of the service.
      services[id] = code === 'not_found' ? { lastAnswerAt: isoOf(now()), failure: null } : { lastAnswerAt: services[id]?.lastAnswerAt ?? null, failure };
      log(`[weather] ${id}: ${code}, ${error.message}`);
    }
  };

  const entryOf = (name) => {
    const entry = answers.get(name) ?? { at: -Infinity, value: null, failure: null, asking: null };
    answers.delete(name); // to the end: the place that nobody has asked for the longest goes first
    answers.set(name, entry);
    if (answers.size > MOST_PLACES) answers.delete(answers.keys().next().value);
    return entry;
  };

  // Another key is a new chance.
  const isWaiting = (failure, { key }) => failure?.key === key && now() < failure.until;
  const isDue = (entry, chosen) => now() >= entry.at + FRESH
    && !isWaiting(services[chosen.id]?.failure, chosen) && !(entry.failure?.code === 'not_found' && isWaiting(entry.failure, chosen));

  // An answer that was kept does not begin with hours and days that are over.
  const stillAhead = ({ offset, now: present, hours, days }) => ({
    now: present,
    hours: hours.filter(({ t }) => t + HOUR > now()).map(({ t, ...hour }) => ({ at: isoOf(t), ...hour })),
    days: days.filter(({ day }) => day >= isoOf(now() + offset * 1000).slice(0, 10)),
  });

  const chosenService = async () => {
    const { id, key } = await readService();
    return { id, key, isReady: Boolean(key) || !SERVICES[id].needsKey };
  };

  const read = async (place) => {
    const chosen = await chosenService();
    if (!chosen.isReady) throw refusal('key_missing');
    const entry = entryOf(`${chosen.id} ${nameOf(place)}`);
    if (entry.asking || isDue(entry, chosen)) {
      entry.asking ??= ask(chosen, place, entry).finally(() => { entry.asking = null; });
      await entry.asking;
    }
    const age = now() - entry.at;
    if (age >= WORTHLESS) throw refusal((services[chosen.id].failure ?? entry.failure).code);
    return { at: isoOf(entry.at), isOld: age >= OLD, ...stillAhead(entry.value) };
  };

  const state = async () => {
    const { id, key, isReady } = await chosenService();
    const { lastAnswerAt = null, failure = null } = services[id] ?? {};
    if (!isReady) return { state: 'no_key', code: null, lastAnswerAt };
    if (failure?.key === key) return { state: 'problem', code: failure.code, lastAnswerAt };
    return { state: lastAnswerAt ? 'works' : 'not_asked', code: null, lastAnswerAt };
  };

  const test = async () => {
    const chosen = await chosenService();
    if (chosen.isReady) await ask(chosen, PUBLIC_PLACE, {});
    return state();
  };

  return { locate, read, state, test };
};

module.exports = { createWeather };
