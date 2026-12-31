// Pollen, UV and the quality of the air. A place is asked for only while somebody looks at it, and at most every two hours: the
// forecast behind it is made once or twice a day.
//
//   createAir({ http, now, locate, log })
//     locate   (place) -> Promise of { lat, lon }, for a place that is only a text
//
//   Place = { lat, lon } or { text }, as for the weather
//   read(place)   -> what GET /api/display/air answers, see test/fixtures/contract/README.md. A PublicError when there is nothing

const { ProviderError } = require('../live/errors');
const { PublicError } = require('../security/errors');
const { addDaysToKey, getLocalDateKey, zonedWallTimeToMs } = require('../time/zone');
const { createMemory } = require('../travel/memory');
const { readDay } = require('./levels');
const { fetch } = require('./openMeteo');

const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const FRESH = 2 * HOUR;
const OLD = 6 * HOUR; // from then on the mirror says from when it is
const WORTHLESS = 24 * HOUR;
const TIMEOUT_MS = 8 * SECOND; // the display waits 10 seconds
const MOST_PLACES = 20;

// After a failure. A mirror that was just switched on has no Wi-Fi yet, so without a network it is asked again soon.
const WAIT = { network: 2 * MIN, format: HOUR, limit: 2 * HOUR, auth: 2 * HOUR, not_found: 24 * HOUR };

const nameOf = ({ text, lat, lon }) => text ?? `${lat.toFixed(2)},${lon.toFixed(2)}`;
const isoOf = (time) => new Date(time).toISOString();

const createAir = ({ http, now, locate, log = console.error }) => {
  const remember = createMemory(now);
  const lastGood = new Map(); // name of the place -> Answer

  //   Answer = { zone, hours, at }, or { code } when there is none
  const ask = async (place) => {
    try {
      return { ...await fetch(await locate(place), { http, signal: AbortSignal.timeout(TIMEOUT_MS) }), at: now() };
    } catch (error) {
      // The sentence of any other error could quote the answer, and that says where the place is.
      const { kind: code, message, retryAfterMs } = error instanceof ProviderError ? error : { kind: 'format', message: error.name, retryAfterMs: 0 };
      log(`[air] ${code}, ${message}`);
      return { code, wait: Math.max(WAIT[code], retryAfterMs) };
    }
  };

  const keep = (name, answer) => {
    lastGood.delete(name); // to the end: the place that nobody has asked for the longest goes first
    lastGood.set(name, answer);
    if (lastGood.size > MOST_PLACES) lastGood.delete(lastGood.keys().next().value);
  };

  const read = async (place) => {
    const name = nameOf(place);
    const answer = await remember(name, () => ask(place), ({ code, wait }) => (code ? wait : FRESH));
    if (!answer.code) keep(name, answer);
    const { zone, hours, at } = lastGood.get(name) ?? { at: -Infinity };
    const age = now() - at;
    if (age >= WORTHLESS) throw new PublicError('Nobody says right now what is in the air.', answer.code === 'not_found' ? 404 : 503, answer.code);
    const [year, month, day] = addDaysToKey(getLocalDateKey(now(), zone), 1).split('-').map(Number);
    const { hasPollen, raised } = readDay(hours, { now: now(), zone });
    return {
      at: isoOf(at),
      isOld: age >= OLD,
      until: isoOf(zonedWallTimeToMs({ year, month, day }, zone)),
      hasPollen,
      raised: raised.map(({ at: hour, ...each }) => ({ ...each, ...(hour && { at: isoOf(hour), isNow: hour <= now() }) })),
    };
  };

  return { read };
};

module.exports = { createAir };
