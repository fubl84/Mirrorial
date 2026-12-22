// What a live source says about the trains and flights of the calendar.

const MIN = 60000;

// The name of the question about a journey, and of its answer. An answer belongs to a number on a day and not to an entry:
// when a train is cancelled, the family writes the next one into the same entry.
const lookupKeyOf = ({ journey, day }) => `${journey.mode}:${journey.number}:${day}`;

// Minutes behind the plan, at the start or at the end. null = no live answer says so.
const minutesLate = (answer, isArrival) => {
  if (answer?.status !== 'live') return null;
  const { delayMinutes, arriveDelayMinutes } = answer.value;
  return (isArrival ? arriveDelayMinutes ?? delayMinutes : delayMinutes) ?? null;
};

// Everything known about the journeys at this moment.
//   live      only answers that still count
//   journeys  { [lookup key]: { cancelled, late } }, what the last live answer said: whether the journey was cancelled, and
//             the minutes behind the plan at its end. An answer is too old long before the trip is over
const journeyStates = ({ live, journeys }) => ({
  isCancelled: (entry) => {
    const key = lookupKeyOf(entry);
    const said = live[key]?.status === 'live' ? live[key].value : journeys[key];
    return entry.cancelled || Boolean(said?.cancelled);
  },
  arrivalOf: (entry) => {
    const key = lookupKeyOf(entry);
    return entry.end + Math.max(0, minutesLate(live[key], true) ?? journeys[key]?.late ?? 0) * MIN;
  },
});

module.exports = { journeyStates, lookupKeyOf, minutesLate };
