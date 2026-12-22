const HOUR = 3600000;

const isSnow = (hour) => hour.snow > 0.2; // cm
const isWet = (hour) => (hour.mm >= 0.3 && hour.prob >= 60) || isSnow(hour);

// The wet hours in a row that touch the time from `from` to `to`, or null: a shower at 03:00 says nothing about 16:00.
//   hours: [{ t, mm, prob, snow }], one per hour, t = start of the hour
const wetBlock = (hours, from, to) => {
  const touches = hours.findIndex((hour) => isWet(hour) && hour.t < to && hour.t + HOUR > from);
  if (touches < 0) return null;
  let first = touches;
  let last = touches;
  while (first > 0 && isWet(hours[first - 1])) first -= 1;
  while (last + 1 < hours.length && isWet(hours[last + 1])) last += 1;
  return {
    start: hours[first].t,
    end: hours[last].t + HOUR,
    kind: hours.slice(first, last + 1).some(isSnow) ? 'snow' : 'rain',
  };
};

module.exports = { wetBlock };
