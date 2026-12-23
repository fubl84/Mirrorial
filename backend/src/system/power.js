// Switches the mirror off at the time of the settings.

const { exec } = require('child_process');

const startPowerManager = ({ readConfig }) => {
  setInterval(async () => {
    try {
      const config = await readConfig();
      const power = config.system.power;

      if (!power?.autoShutdownEnabled || !power.autoShutdownTime) {
        return;
      }

      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (currentTime === power.autoShutdownTime) {
        exec('sudo shutdown -h now');
      }
    } catch (error) {
      console.error('Power manager error:', error.message);
    }
  }, 60000);
};

module.exports = { startPowerManager };
