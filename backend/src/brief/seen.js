// What was said before: which entries have moved, when the working days of last week ended, and what a live source knew
// about a journey.

const { KEEP_JOURNEYS } = require('./entries');
const { seriesIdOf } = require('./entryRules');
const { lookupKeyOf, minutesLate } = require('./journeyState');

const KEEP = 14 * 24 * 3600000;

// An entry of a feed gets a new id when it moves. Its series and the day find it again, if the series has only one
// entry that day.
const keysOf = (event, events) => {
  const day = event.start.slice(0, 10);
  const isSameDay = (other) => other.isRecurring && seriesIdOf(other) === seriesIdOf(event) && other.start.slice(0, 10) === day;
  return [
    `id:${event.id}`,
    ...(event.isRecurring && events.filter(isSameDay).length === 1 ? [`day:${seriesIdOf(event)}|${day}`] : []),
  ];
};

// One read may be cut short or wrong. A new start counts when the next read says the same.
//   { start, from, next, at }: the start that counts, the one before it, a new one that was read once, the last read
const updateStart = (known, start, now) => {
  if (!known) return { start, from: null, next: null, at: now };
  if (known.start === start) return { ...known, next: null, at: now };
  return known.next === start ? { start, from: known.start, next: null, at: now } : { ...known, next: start, at: now };
};

//   seen      { starts, workDayEnds } as returned before, {} at the beginning
//   workDays  from workDays()
// -> { seen, moved: Map: event id -> { from } }. An entry that vanished says nothing.
const updateSeen = (seen, events, workDays, now) => {
  const starts = new Map(Object.entries(seen.starts || {}).filter(([, { at }]) => now - at < KEEP));
  const moved = new Map();
  const timed = events.filter((event) => !event.isAllDay && event.status !== 'cancelled');
  timed.forEach((event) => {
    const start = Date.parse(event.start);
    keysOf(event, timed).forEach((key) => {
      const known = updateStart(starts.get(key), start, now);
      starts.set(key, known);
      if (known.start === start && known.from !== null) moved.set(event.id, { from: known.from });
    });
  });
  // The end of a day that is over stays. What is still to come may change with every read.
  const over = Object.entries(seen.workDayEnds || {}).filter(([, end]) => end <= now && now - end < KEEP);
  const planned = workDays.map(({ person, day, end }) => [`${person.id}|${day}`, end]);
  return { seen: { starts: Object.fromEntries(starts), workDayEnds: Object.fromEntries([...over, ...planned]) }, moved };
};

// A live answer counts for an hour at most, a trip lasts for days. So a cancellation and the last known delay are kept until
// nobody can be on that trip any more.
//   journeys  { [entry id]: { cancelled, late, until } } as returned before, late: minutes behind the plan at the end
const updateJourneys = (journeys, entries, live, now) => {
  const kept = Object.entries(journeys).filter(([, { until }]) => until > now);
  const told = entries.filter((entry) => entry.journey?.number && live[lookupKeyOf(entry)]).flatMap((entry) => {
    const answer = live[lookupKeyOf(entry)];
    const late = minutesLate(answer, true);
    return entry.ids.map((id) => [id, {
      cancelled: Boolean(journeys[id]?.cancelled || answer.value.cancelled),
      late: late ?? journeys[id]?.late ?? 0,
      until: entry.end + KEEP_JOURNEYS,
    }]);
  });
  return Object.fromEntries([...kept, ...told]);
};

module.exports = { updateJourneys, updateSeen };
