// Switches the mirror off at the time of the settings. Only a Pi: the same program also runs on the computer of a developer.

const { exec } = require('child_process');
const { formatLocalTime, resolveTimeZone } = require('../time/zone');
const { detectSystemCapabilities } = require('./device');

const MINUTE = 60000;

const startPowerManager = ({ readConfig }, { detect = detectSystemCapabilities, run = exec } = {}) => {
  setInterval(async () => {
    try {
      const { system: { power, timezone } } = await readConfig();
      if (!power?.autoShutdownEnabled || !power.autoShutdownTime) return;
      // By the clock on the wall. The device itself can stand in another zone.
      const time = formatLocalTime(Date.now(), resolveTimeZone(timezone));
      if (time === power.autoShutdownTime && (await detect()).isPi) run('sudo shutdown -h now');
    } catch (error) {
      console.error('Power manager error:', error.message);
    }
  }, MINUTE);
};

module.exports = { startPowerManager };
