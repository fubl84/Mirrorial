const { getZoneOffsetMs } = require('../time/zone');

// How often a source is asked, how long an answer counts, and when to stop. Pure: the clock comes in as `now`.
//
//   Lookup = { key, entryId, eventAt, kind, params }
//     kind      'train' | 'flight' | 'route' belong to an event and get more frequent the closer it is.
//               'hours' (weather), 'alerts' and 'holidays' have a fixed interval.
//     eventAt   when the train leaves, the flight departs or the appointment starts (epoch ms)
//     params    train     number, from (the station), to (the name of the town it goes to), arriveBy (planned arrival)
//               flight    number, arriveBy (planned arrival)
//               route     from, to, arriveBy (when to be there), mode: car | bike | walk | public_transport, or
//                         none when nobody chose
//               hours, alerts   from
//               holidays  region, like DE-HH
//               from and to are { lat, lon }, apart from the town of a train

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const STANDING = { hours: HOUR, alerts: 15 * MIN, holidays: 24 * HOUR };
const isStanding = ({ kind }) => kind in STANDING;

// Asked once from the evening before on: again only when there is no value that counts.
const ONCE = 'once';
const EVENING_HOUR = 17;

// [up to this long before the event, ask every ...]. The first row that fits counts, before the last row nobody asks.
const PACE = {
  train: [[30 * MIN, 3 * MIN], [2 * HOUR, 10 * MIN], [6 * HOUR, 30 * MIN], [24 * HOUR, 2 * HOUR]],
  flight: [[2 * HOUR, 20 * MIN], [6 * HOUR, HOUR], [24 * HOUR, 3 * HOUR], [48 * HOUR, 12 * HOUR]],
  public_transport: [[HOUR, 5 * MIN], [3 * HOUR, 20 * MIN], [24 * HOUR, 3 * HOUR]],
  car: [[90 * MIN, 10 * MIN], [3 * HOUR, 30 * MIN], [24 * HOUR, ONCE]],
  bike: [[24 * HOUR, ONCE]],
  walk: [[24 * HOUR, ONCE]],
};
const UNDER_WAY = { train: 10 * MIN, flight: HOUR };
const TRAIN_STILL_THERE = 15 * MIN;

const NIGHT_ENDS = 5;
const NIGHT_EXCEPTION = 4 * HOUR;

const NEAR = 2 * HOUR;
const SAVING_FROM = 0.8;

const MIN_VALID = 6 * MIN;
const MAX_VALID = 70 * MIN; // a plane is asked for once an hour, and the last answer has to last until the next one
const STANDING_VALID = { hours: 3 * HOUR, alerts: 30 * MIN, holidays: 48 * HOUR };

// The clock on the wall as a number. Asked for every lookup every minute, so it must be cheap.
const wallClock = (ms, timeZone) => ms + getZoneOffsetMs(ms, timeZone);
const hourOf = (ms, timeZone) => Math.floor((wallClock(ms, timeZone) % DAY) / HOUR);
const dayOf = (ms, timeZone) => Math.floor(wallClock(ms, timeZone) / DAY);

const stepAt = (lookup, now, delay = 0) => {
  const { kind, eventAt, params } = lookup;
  if (isStanding(lookup)) {
    return STANDING[kind];
  }
  const before = eventAt - now;
  if (before >= 0) {
    const rows = PACE[kind === 'route' ? params.mode ?? 'public_transport' : kind];
    return rows.find(([from]) => before <= from)?.[1] ?? null;
  }
  if (kind === 'train' && -before <= TRAIN_STILL_THERE) {
    return PACE.train[0][1];
  }
  return UNDER_WAY[kind] && now < params.arriveBy + delay ? UNDER_WAY[kind] : null;
};

const delayOf = ({ arriveDelayMinutes, delayMinutes } = {}) => (arriveDelayMinutes ?? delayMinutes ?? 0) * MIN;

// `seen` is what is known about this lookup so far: { triedAt, answeredAt, value }. null = not to be asked at this stage.
const nextPoll = (lookup, seen, now, timeZone) => {
  const step = stepAt(lookup, now, delayOf(seen?.value?.value));
  if (step === ONCE) {
    const eveningBefore = hourOf(now, timeZone) >= EVENING_HOUR || dayOf(now, timeZone) === dayOf(lookup.eventAt, timeZone);
    return eveningBefore && !seen?.value ? now : null;
  }
  return step && (seen?.answeredAt ? seen.answeredAt + step : now);
};

// What is due now. The one that waited longest comes first, so a lookup that always fails cannot block the others.
const planPolls = ({ lookups, state, now, timeZone }) => {
  const startsSoon = (lookup) => !isStanding(lookup) && lookup.eventAt >= now && lookup.eventAt - now <= NIGHT_EXCEPTION;
  if (hourOf(now, timeZone) < NIGHT_ENDS && !lookups.some(startsSoon)) {
    return [];
  }
  const triedAt = ({ key }) => state[key]?.triedAt ?? 0;
  return lookups
    .filter((lookup) => {
      const at = nextPoll(lookup, state[lookup.key], now, timeZone);
      return at !== null && at <= now;
    })
    .sort((a, b) => triedAt(a) - triedAt(b));
};

// Until when an answer may be shown as the state of things: two intervals, so one missed poll does no harm. Once a train or a
// plane has left, the intervals get longer. An answer from just before that has to last until the next one, too.
const validUntil = (lookup, observedAt) => {
  const standing = STANDING_VALID[lookup.kind];
  if (standing) return observedAt + standing;
  const stepFrom = (at) => stepAt(lookup, at) ?? UNDER_WAY[lookup.kind] ?? 0;
  const step = stepFrom(observedAt);
  const longest = step === ONCE ? MAX_VALID : Math.max(step, stepFrom(observedAt + (2 * step)));
  return observedAt + Math.min(MAX_VALID, Math.max(MIN_VALID, 2 * longest));
};

// The daily limit of a source. The last fifth is kept for what happens within two hours.
const withinBudget = ({ calls, cap, eventAt, now }) => calls < cap * SAVING_FROM || (calls < cap && eventAt - now <= NEAR);

module.exports = { isStanding, nextPoll, planPolls, validUntil, withinBudget };
