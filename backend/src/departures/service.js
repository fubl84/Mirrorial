// What leaves at the stops of the mirror. The answers are of Transitous, which volunteers run: so each stop is asked for only
// while somebody looks at it, and at most every five minutes, however many tiles, displays and pages show it.
//
//   createDepartures({ http, now, readZone, log })
//     readZone   () -> Promise of the time zone of the mirror
//
//   Stop = { name, town, lat, lon }, as in the settings. The ids of stops change with every timetable, a name and a spot do not
//   read(stop, lines)   -> what POST /api/display/departures answers, see test/fixtures/contract/README.md
//   lines(stop)         -> [{ line, ways: [[to]] }], what can be chosen
//   Both throw a PublicError when there never was an answer.
//
// Where a stop is says where somebody lives. It is in no log and in no answer.

const { ProviderError } = require('../live/errors');
const { PublicError } = require('../security/errors');
const { addDaysToKey, getLocalDateKey, zonedWallTimeToMs } = require('../time/zone');
const { createMemory } = require('../travel/memory');
const { chosenOf, departuresAt, linesOf, readRows } = require('./board');

const API = 'https://api.transitous.org/api/v5/stoptimes';
const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const TIMEOUT_MS = 8 * SECOND; // the display waits 10 seconds

const RADIUS_M = 100; // around the spot. A station is found with all its platforms
const AHEAD = 2 * HOUR;
const FEWEST = 30; // rows. At night they reach further than two hours
const FURTHEST = 12 * HOUR; // so that a time is never one of tomorrow
const MOST_BYTES = 4 * 1024 * 1024; // Berlin Alexanderplatz has 900 KB in two hours

const FRESH = 5 * MIN;
const OLD = 15 * MIN; // from then on the mirror says from when it is
const WAIT = { limit: HOUR, auth: HOUR, format: 30 * MIN, not_found: HOUR };
// Without a network no question has reached anybody. A mirror that was just switched on has no Wi-Fi yet.
const NEVER_SENT = ['ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH'];
const NO_NETWORK = 30 * SECOND;

const MOST_STOPS = 20;
const MORNING = 7; // o'clock: what leaves then leaves on most days
const KEEP_MORNING = 12 * HOUR;

const spotOf = ({ lat, lon }) => `${lat},${lon}`;
const isoOf = (time) => new Date(time).toISOString();

const createDepartures = ({ http, now, readZone, log = console.error }) => {
  const remember = createMemory(now);
  const lastGood = new Map(); // "lat,lon" -> Answer
  let restUntil = -Infinity; // Transitous has had enough of this mirror

  // -> ms until the next question
  const waitAfter = (error) => {
    // The sentence of any other error could quote the answer, and that says where the stop is.
    const { kind, retryAfterMs, message } = error instanceof ProviderError ? error : { kind: 'format', retryAfterMs: 0, message: error.name };
    log(`[departures] ${kind}, ${message}`);
    const wait = Math.max(NEVER_SENT.includes(message) ? NO_NETWORK : WAIT[kind] ?? FRESH, retryAfterMs);
    if (['limit', 'auth'].includes(kind)) restUntil = now() + wait;
    return wait;
  };

  //   Answer = { rows, at, dueAt }, `rows` is null when nobody has answered
  const askTransitous = async (stop, { from, ahead, lasts }) => {
    if (now() < restUntil) return { rows: null, dueAt: restUntil };
    try {
      const { stopTimes } = await http.getJson(API, {
        params: {
          center: spotOf(stop), radius: RADIUS_M, time: isoOf(from), window: ahead / SECOND, n: FEWEST, withAlerts: false, language: 'de',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        maxContentLength: MOST_BYTES,
      });
      return { rows: readRows(stopTimes), at: now(), dueAt: now() + lasts };
    } catch (error) {
      return { rows: null, dueAt: now() + waitAfter(error) };
    }
  };
  const ask = (what, stop, question) => remember(`${what} ${spotOf(stop)}`, () => askTransitous(stop, question), ({ dueAt }) => dueAt - now());

  const keep = (spot, answer) => {
    lastGood.delete(spot); // to the end: the stop that nobody has asked for the longest goes first
    lastGood.set(spot, answer);
    if (lastGood.size > MOST_STOPS) lastGood.delete(lastGood.keys().next().value);
  };

  // The newest rows that there are, with the time of the next question.
  const newest = async (stop) => {
    const spot = spotOf(stop);
    const answer = await ask('now', stop, { from: now(), ahead: AHEAD, lasts: FRESH });
    if (answer.rows) keep(spot, answer);
    const nextIn = Math.max(Math.ceil((answer.dueAt - now()) / SECOND), 0);
    if (!lastGood.has(spot)) throw new PublicError('Nobody says right now what leaves there.', 503, 'network', { nextIn });
    return { ...lastGood.get(spot), nextIn };
  };

  const read = async (stop, lines) => {
    const { rows, at, nextIn } = await newest(stop);
    const isAhead = (departure) => departure.at >= now() - MIN && departure.at < now() + FURTHEST;
    return {
      at: isoOf(at),
      isOld: now() - at >= OLD,
      nextIn,
      departures: chosenOf(departuresAt(rows, stop), lines).filter(isAhead)
        .map(({ way, ...departure }) => ({ ...departure, at: isoOf(departure.at), planned: isoOf(departure.planned) })),
    };
  };

  const nextWorkday = async () => {
    const zone = await readZone();
    const isWeekend = (day) => [0, 6].includes(new Date(day).getUTCDay());
    let day = addDaysToKey(getLocalDateKey(now(), zone), 1);
    while (isWeekend(day)) day = addDaysToKey(day, 1);
    const [year, month, date] = day.split('-').map(Number);
    return zonedWallTimeToMs({ year, month, day: date, hour: MORNING }, zone);
  };

  // Who chooses lines in the evening has the morning in mind. Without that answer it is only what leaves now.
  const lines = async (stop) => {
    const { rows } = await newest(stop);
    const morning = await ask('morning', stop, { from: await nextWorkday(), ahead: HOUR, lasts: KEEP_MORNING });
    return linesOf(departuresAt([...rows, ...morning.rows ?? []], stop));
  };

  return { lines, read };
};

module.exports = { createDepartures };
