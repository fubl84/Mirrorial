// The times of day, in the order in which they begin.
export const TIMES = ['morning', 'day', 'night'];
export const LIGHTS = [70, 50, 30]; // percent, as in backend/src/settings/sections.js

const minutesOf = (time) => time.split(':').reduce((hours, minutes) => hours * 60 + Number(minutes), 0);

// Whether the mirror has already switched itself off when the night begins. A day begins with the morning, so both can be after
// midnight.
export const isOffBefore = ({ morning, night }, off) => {
  const sinceMorning = (time) => (minutesOf(time) - minutesOf(morning) + 24 * 60) % (24 * 60);
  return sinceMorning(off) <= sinceMorning(night);
};
