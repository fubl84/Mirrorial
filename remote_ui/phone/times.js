import { now } from './clock.js';

// When a note ends that is sent now, by the clock on the phone. The same four times as at home (backend/src/notes/times.js). Another
// country has another midnight: what counts is the one that the phone shows.

const MINUTE = 60_000;
const at = (time, days, hour) => {
  const day = new Date(time);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days, hour).getTime();
};
const ENDS = {
  half_hour: (time) => time + 30 * MINUTE,
  two_hours: (time) => time + 120 * MINUTE,
  today: (time) => at(time, 1, 0),
  tomorrow: (time) => at(time, 1, 20),
};
export const LASTS = Object.keys(ENDS);
export const endOf = (lasts, time = now()) => ENDS[lasts](time);
