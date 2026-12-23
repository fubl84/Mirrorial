// Switches the mirror off at the time of the settings. Only a Pi: the same program also runs on the computer of a developer.

const { exec } = require('child_process');
const { detectSystemCapabilities } = require('./device');

const MINUTE = 60000;

const startPowerManager = ({ readConfig }, { detect = detectSystemCapabilities, run = exec } = {}) => {
  setInterval(async () => {
    try {
      const { system: { power } } = await readConfig();
      if (!power?.autoShutdownEnabled || !power.autoShutdownTime) return;
      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (currentTime === power.autoShutdownTime && (await detect()).isPi) run('sudo shutdown -h now');
    } catch (error) {
      console.error('Power manager error:', error.message);
    }
  }, MINUTE);
};

module.exports = { startPowerManager };
