// What a live source says about the trains and flights of the calendar.

const MIN = 60000;

// The name of the question about a journey, and of its answer in `live`.
const lookupKeyOf = ({ journey, day }) => `${journey.mode}:${journey.number}:${day}`;

// Minutes behind the plan, at the start or at the end. null = no live answer says so.
const minutesLate = (answer, isArrival) => {
  if (answer?.status !== 'live') return null;
  const { delayMinutes, arriveDelayMinutes } = answer.value;
  return (isArrival ? arriveDelayMinutes ?? delayMinutes : delayMinutes) ?? null;
};

// Everything known about the journeys at this moment, for deciding where somebody is.
//   live          only answers that still count
//   cancelledIds  Set of the entries that a source called cancelled earlier. That answer is too old long before the trip
//                 is over, but nobody got there because of that.
const journeyStates = ({ live, cancelledIds }) => ({
  isCancelled: (entry) => entry.cancelled || entry.ids.some((id) => cancelledIds.has(id)) || Boolean(live[lookupKeyOf(entry)]?.value.cancelled),
  arrivalOf: (entry) => entry.end + Math.max(0, minutesLate(live[lookupKeyOf(entry)], true) ?? 0) * MIN,
});

module.exports = { journeyStates, lookupKeyOf, minutesLate };
