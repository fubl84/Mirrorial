const { isDeepStrictEqual } = require('node:util');
const { ProviderError } = require('./errors');

// Trains and ways from Transitous, a free service run by volunteers (https://transitous.org/api/): no key, and
// they want to be told about more than 720 ways a day. A day with a train there and one back takes about 120 requests. The
// live data misses about half of the large delays of long-distance trains, so an answer about a train is always
// `approximate`. The ids of stops change with every timetable, so a station is asked for by its coordinates.

const API = 'https://api.transitous.org/api/v5';
const MIN = 60 * 1000;

const point = ({ lat, lon }) => `${lat},${lon}`;
const iso = (ms) => new Date(ms).toISOString();
const minutesBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / MIN);

// ---- trains ----

const TRAINS = 'HIGHSPEED_RAIL,LONG_DISTANCE,NIGHT_RAIL,REGIONAL_RAIL,REGIONAL_FAST_RAIL';
const STATION_RADIUS_M = 300;
const WINDOW = 30 * MIN;
const SAME_TRAIN = 3 * MIN;

const compact = (text) => `${text ?? ''}`.replace(/\s/g, '').toUpperCase();

// "ICE 1030", or "RE8 (11434)": the line, and the number of this one train.
const namesOf = ({ displayName, tripShortName }) => {
  const [, product, line, number] = compact(displayName).match(/^([A-Z]+)(\d+)\((\d+)\)$/) ?? [];
  return product ? [product + line, product + number] : [compact(displayName), compact(tripShortName)];
};

// "011434", "RE8 (11434)" and "ICE 1030" -> the number that belongs to one train only, if the row has one.
const ownNumber = ({ displayName, tripShortName }) => {
  const [digits] = displayName?.match(/(?<=\()\d+(?=\)$)/) ?? tripShortName?.match(/\d+/) ?? displayName?.match(/\d+/) ?? [];
  return Number(digits);
};

const plannedAt = ({ place }) => Date.parse(place.scheduledDeparture);

// The same train comes from several feeds, sometimes a minute apart. A line such as RE8 also runs several times within
// the window, and then only the exact minute says which train is meant.
const rowsOfTrain = (rows, { params, eventAt }) => {
  const named = rows.filter((row) => namesOf(row).includes(compact(params.number))
    && Math.abs(plannedAt(row) - eventAt) <= WINDOW);
  const times = named.map(plannedAt);
  const isOneTrain = new Set(named.map(ownNumber)).size <= 1 && Math.max(...times) - Math.min(...times) <= SAME_TRAIN;
  return isOneTrain ? named : named.filter((row) => plannedAt(row) === eventAt);
};

const stateOf = (row) => (row.cancelled || row.tripCancelled || row.place.cancelled
  ? { cancelled: true }
  : { delayMinutes: minutesBetween(row.place.scheduledDeparture, row.place.departure) });

// What the rows of one train say together. The live ones count, and they have to agree.
const readTrain = (rows) => {
  const live = rows.filter((row) => row.realTime);
  const counted = live.length ? live : rows;
  const platforms = new Set(counted.map(({ place }) => place.track || place.scheduledTrack).filter(Boolean));
  const planned = platforms.size === 1 ? { platform: [...platforms][0] } : {};
  if (!live.length) {
    return { status: 'scheduled', approximate: true, value: planned };
  }
  const state = stateOf(live[0]);
  return live.every((row) => isDeepStrictEqual(stateOf(row), state))
    ? { status: 'live', approximate: true, value: { ...planned, ...state } }
    : { status: 'unknown', approximate: true, value: {} };
};

const wordsIn = (name) => ` ${(name.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !['am', 'an', 'der'].includes(word)).join(' ')} `;

// The title says "nach Frankfurt am Main" and the station is called "Frankfurt (Main) Hbf". A train may stop twice in one
// town, and then the time in the calendar says which stop is meant.
const stopIn = (stops, { to, arriveBy }) => stops
  .filter((stop) => !stop.cancelled && stop.scheduledArrival && wordsIn(stop.name).includes(wordsIn(to)))
  .sort((a, b) => Math.abs(Date.parse(a.scheduledArrival) - arriveBy) - Math.abs(Date.parse(b.scheduledArrival) - arriveBy))[0];

// Once the train is on its way, what counts is when it gets here. That costs a second call.
const arrivalDelay = async ({ params }, row, { http, signal }) => {
  const { legs: [train] } = await http.getJson(`${API}/trip`, { signal, params: { tripId: row.tripId, detailedLegs: false } });
  const stop = stopIn([...train.intermediateStops, train.to], params);
  return stop ? { arriveDelayMinutes: minutesBetween(stop.scheduledArrival, stop.arrival) } : {};
};

const fetchTrain = async (lookup, context) => {
  const { params: { from, to }, eventAt } = lookup;
  const { stopTimes } = await context.http.getJson(`${API}/stoptimes`, {
    signal: context.signal,
    params: {
      center: point(from),
      radius: STATION_RADIUS_M,
      time: iso(eventAt - WINDOW),
      window: (2 * WINDOW) / 1000,
      mode: TRAINS,
      // Sorted and cut by the timetable: otherwise a train that is an hour late falls out of the window.
      realtimeMode: 'REALTIME_ANNOTATION_ONLY',
      withAlerts: false,
    },
  });
  const rows = rowsOfTrain(stopTimes, lookup);
  if (!rows.length) {
    throw new ProviderError('not_found', `${lookup.params.number} is not on the board`);
  }
  // Two trains of one line may leave in the same minute, like the two halves of RE7. What is said has to hold for both.
  const numbers = [...new Set(rows.map(ownNumber))];
  const [answer, ...others] = numbers.map((number) => readTrain(rows.filter((row) => Object.is(ownNumber(row), number))));
  if (!others.every((other) => isDeepStrictEqual(other, answer))) {
    return { status: 'unknown', approximate: true, value: {} };
  }
  if (answer.status !== 'live' || answer.value.cancelled || !to || context.now < eventAt) {
    return answer;
  }
  const arrival = await arrivalDelay(lookup, rows.find((row) => row.realTime), context);
  return { ...answer, value: { ...answer.value, ...arrival } };
};

// ---- ways ----

const STREET_MODES = { car: 'CAR', bike: 'BIKE', walk: 'WALK' };
const LONGEST_STREET_S = 4 * 60 * 60;
const SHORT_WALK_S = 15 * 60;

const planWay = ({ params: { from, to, arriveBy } }, { http, signal }, params) => http.getJson(`${API}/plan`, {
  signal,
  params: { fromPlace: point(from), toPlace: point(to), time: iso(arriveBy), arriveBy: true, detailedLegs: false, ...params },
});

const onStreet = (mode, [way]) => ({
  status: 'scheduled',
  approximate: mode === 'car', // free roads, no traffic
  value: { mode, minutes: Math.ceil(way.duration / 60) },
});

const isRide = ({ mode }) => mode !== 'WALK';

// "4" on a bus says nothing by itself. "RE1 (73722)" says too much.
const lineName = ({ mode, displayName }) => {
  const name = displayName.replace(/\s*\(\d+\)$/, '');
  const kind = { BUS: 'Bus', TRAM: 'Tram' }[mode];
  return kind && !name.startsWith(kind) ? `${kind} ${name}` : name;
};

// `minutes` counts from leaving home until arriveBy, so the wait at the other end is part of it.
const byRide = (way, arriveBy) => {
  const rides = way.legs.filter(isRide);
  return {
    status: rides.every((leg) => leg.realTime) ? 'live' : 'scheduled',
    value: {
      mode: 'public_transport',
      minutes: Math.ceil((arriveBy - Date.parse(way.startTime)) / MIN),
      ...(rides[0].displayName ? { line: lineName(rides[0]), lineAt: Date.parse(rides[0].from.departure) } : {}),
    },
  };
};

const fetchWay = async (lookup, context) => {
  const { mode, arriveBy } = lookup.params;
  if (STREET_MODES[mode]) {
    const { direct } = await planWay(lookup, context, {
      transitModes: '', directModes: STREET_MODES[mode], maxDirectTime: LONGEST_STREET_S,
    });
    if (!direct.length) {
      throw new ProviderError('not_found', 'no way, or too far');
    }
    return onStreet(mode, direct);
  }

  // Every call plans anew with the same arrival, so a ride that was cancelled since is replaced by the next best one.
  const { itineraries, direct } = await planWay(lookup, context, { timetableView: false, maxDirectTime: SHORT_WALK_S });
  const [best] = itineraries
    .filter((way) => way.legs.some(isRide) && !way.legs.some((leg) => leg.cancelled) && Date.parse(way.endTime) <= arriveBy)
    .sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
  // Without a chosen mode a short way is walked.
  if (direct.length && (!mode || !best)) {
    return onStreet('walk', direct);
  }
  return best ? byRide(best, arriveBy) : { status: 'unknown', value: {} };
};

module.exports = {
  id: 'transitous',
  kinds: ['train', 'route'],
  secret: null,
  dailyCap: 200,
  attribution: { text: 'Transitous', url: 'https://transitous.org/sources/' },
  covers: ({ kind, params }) => (kind === 'train' && Boolean(params.number && params.from))
    || (kind === 'route' && Boolean(params.from && params.to)),
  example: (now) => ({
    key: 'example',
    kind: 'route',
    eventAt: now + 60 * MIN,
    params: {
      from: { lat: 52.5251, lon: 13.3694 }, to: { lat: 52.5163, lon: 13.3777 }, arriveBy: now + 60 * MIN, mode: 'public_transport',
    },
  }),
  fetch: (lookup, context) => (lookup.kind === 'train' ? fetchTrain : fetchWay)(lookup, context),
};
