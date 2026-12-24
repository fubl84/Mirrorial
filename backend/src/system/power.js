// Switches the mirror off at the time of the settings. Only a Pi: the same program also runs on the computer of a developer.

const { exec } = require('child_process');
const os = require('os');
const { formatLocalTime, resolveTimeZone } = require('../time/zone');
const { detectSystemCapabilities } = require('./device');

// Every timer comes a little late, and one of a minute steps over a minute now and then.
const LOOKS_EVERY = 20000;
// A Pi has no clock of its own. It starts with the time at which it was switched off, until it has asked the internet.
const CLOCK_IS_RIGHT_AFTER = 5 * 60; // seconds

const startPowerManager = ({ readConfig }, { detect = detectSystemCapabilities, run = exec, uptime = os.uptime } = {}) => {
  let seen = ''; // the last minute that it looked at
  setInterval(async () => {
    try {
      const { system: { power, timezone } } = await readConfig();
      if (!power?.autoShutdownEnabled || !power.autoShutdownTime) return;
      // By the clock on the wall. The device itself can stand in another zone.
      const time = formatLocalTime(Date.now(), resolveTimeZone(timezone));
      if (time === seen) return;
      seen = time;
      if (time === power.autoShutdownTime && uptime() > CLOCK_IS_RIGHT_AFTER && (await detect()).isPi) run('sudo shutdown -h now');
    } catch (error) {
      console.error('Power manager error:', error.message);
    }
  }, LOOKS_EVERY);
};

module.exports = { startPowerManager };
