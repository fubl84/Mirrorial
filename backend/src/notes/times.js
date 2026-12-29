// How long a note stays on the mirror. The time counts from sending, by the clock on the wall of the mirror.

const { addDaysToKey, getLocalDateKey, zonedWallTimeToMs } = require('../time/zone');

const MINUTE = 60000;
const EVENING = 20; // o'clock, for `tomorrow`

const at = (key, hour, timeZone) => {
  const [year, month, day] = key.split('-').map(Number);
  return zonedWallTimeToMs({ year, month, day, hour }, timeZone);
};
const nextDay = (sent, timeZone) => addDaysToKey(getLocalDateKey(sent, timeZone), 1);

const ENDS = {
  half_hour: (sent) => sent + 30 * MINUTE,
  two_hours: (sent) => sent + 120 * MINUTE,
  today: (sent, timeZone) => at(nextDay(sent, timeZone), 0, timeZone),
  tomorrow: (sent, timeZone) => at(nextDay(sent, timeZone), EVENING, timeZone),
};
const LASTS = Object.keys(ENDS);

const endOf = (lasts, sent, timeZone) => ENDS[lasts](sent, timeZone);
// When a note would end that is sent now, for the page: { half_hour: ms, ... }
const endsFrom = (now, timeZone) => Object.fromEntries(LASTS.map((lasts) => [lasts, endOf(lasts, now, timeZone)]));

module.exports = { LASTS, endOf, endsFrom };
