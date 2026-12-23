const { isDeepStrictEqual } = require('node:util');
const { zonedWallTimeToMs } = require('../time/zone');
const { ProviderError } = require('./errors');

// Flights from AviationStack, for people who have a key. It answers with the flights of these days, not with a
// timetable: the filter by date exists only for past flights and only in paid plans, so it is not used.

const ENDPOINT = 'https://api.aviationstack.com/v1/flights';
const MIN = 60 * 1000;
const SAME_FLIGHT = 90 * MIN;
const LISTED_BEFORE = 6 * 60 * MIN;

const compact = (number) => number.replace(/\s/g, '').toUpperCase();

// Times come as "+00:00" but may be the local time of the airport. Two flights of one number are a day apart, so
// either reading finds the right one, and a delay is the same in both.
const readings = (text, timeZone) => {
  const [year, month, day, hour, minute] = text.match(/\d+/g).map(Number);
  return [Date.parse(text), zonedWallTimeToMs({ year, month, day, hour, minute }, timeZone)];
};

const isFlight = (row, { params, eventAt }) => row.flight.iata === compact(params.number)
  && Boolean(row.departure.scheduled)
  && readings(row.departure.scheduled, row.departure.timezone).some((at) => at !== null && Math.abs(at - eventAt) <= SAME_FLIGHT);

const later = (scheduled, time) => Math.round((Date.parse(time) - Date.parse(scheduled)) / MIN);

// Minutes behind the plan, or null when nothing in the answer comes from the flight itself: an estimate that equals
// the timetable is only a copy of it.
const delayOf = ({ scheduled, estimated, actual, delay }) => {
  if (actual) {
    return later(scheduled, actual);
  }
  if (Number.isFinite(delay)) {
    return delay;
  }
  return estimated && estimated !== scheduled ? later(scheduled, estimated) : null;
};

const stateOf = (row) => {
  if (row.flight_status === 'cancelled') {
    return { cancelled: true };
  }
  const delayMinutes = delayOf(row.departure);
  const arriveDelayMinutes = row.arrival?.scheduled ? delayOf(row.arrival) : null;
  return {
    ...(delayMinutes === null ? {} : { delayMinutes }),
    ...(arriveDelayMinutes === null ? {} : { arriveDelayMinutes }),
  };
};

const fetch = async (lookup, { http, key, now, signal }) => {
  const { data } = await http.getJson(ENDPOINT, {
    signal,
    params: { access_key: key, flight_iata: compact(lookup.params.number), limit: 10 },
  });
  if (!data.length && lookup.eventAt - now <= LISTED_BEFORE) {
    throw new ProviderError('not_found', `${lookup.params.number} is not listed`);
  }
  const states = data.filter((row) => isFlight(row, lookup)).map(stateOf);
  if (!states.length || !states.every((state) => isDeepStrictEqual(state, states[0]))) {
    return { status: 'unknown', value: {} };
  }
  return { status: Object.keys(states[0]).length ? 'live' : 'scheduled', value: states[0] };
};

module.exports = {
  id: 'aviationStack',
  kinds: ['flight'],
  secret: {
    isStored: (secrets) => Boolean(secrets.transport?.apiKey),
    read: (secrets, { transport }) => (transport?.enabled && transport.provider === 'aviationstack' && secrets.transport?.apiKey) || null,
  },
  dailyCap: 30,
  attribution: { text: 'aviationstack', url: 'https://aviationstack.com/' },
  covers: ({ kind, params }) => kind === 'flight' && Boolean(params.number),
  example: (now) => ({ key: 'example', kind: 'flight', eventAt: now, params: { number: 'LH 400' } }),
  fetch,
};
