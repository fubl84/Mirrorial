// The signs of life of the display, in memory only: after a restart nobody has seen it yet.

//   note   the display has asked for its card. `shown` names what is on the wall
//   last   -> { lastSeenAt, shown }, both null before the first question. lastSeenAt is an ISO text
const createSigns = ({ now = () => Date.now() } = {}) => {
  let last = { lastSeenAt: null, shown: null };
  return {
    note: ({ shown }) => { last = { lastSeenAt: new Date(now()).toISOString(), shown }; },
    last: () => last,
  };
};

// When the backend started, as an ISO text. A Pi has no clock of its own and gets the time from the network some moments after
// the start, so it is counted back from now.
const startedAt = () => new Date(Math.round((Date.now() - process.uptime() * 1000) / 1000) * 1000).toISOString();

module.exports = { createSigns, startedAt };
