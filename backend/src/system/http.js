// What this device can do, and the commands for the mirror as a whole.

const { exec } = require('child_process');
const { answerWithError, createRateLimiter, rateLimitMiddleware } = require('../security');
const { detectSystemCapabilities } = require('./device');

const registerSystemRoutes = (app) => {
  const systemCommandLimiter = createRateLimiter({ windowMs: 60000, max: 5 });
  const limitSystemCommands = rateLimitMiddleware(systemCommandLimiter);

  app.get('/api/system/capabilities', async (req, res) => {
    try {
      res.json(await detectSystemCapabilities());
    } catch (error) {
      answerWithError(res, 'Failed to detect system capabilities', error);
    }
  });

  app.post('/api/system/:command', limitSystemCommands, async (req, res) => {
    const { command } = req.params;
    const capabilities = await detectSystemCapabilities();
    let shellCmd = '';

    switch (command) {
      case 'reboot':
        if (!capabilities.canReboot) {
          return res.status(400).json({ error: 'Reboot is not supported on this device.', capabilities });
        }
        shellCmd = 'sudo reboot';
        break;
      case 'shutdown':
        if (!capabilities.canReboot) {
          return res.status(400).json({ error: 'Shutdown is not supported on this device.', capabilities });
        }
        shellCmd = 'sudo shutdown -h now';
        break;
      case 'restart-display':
        if (!capabilities.canRestartDisplay) {
          return res.status(400).json({ error: 'Display restart is not supported on this device.', capabilities });
        }
        shellCmd = 'sudo systemctl restart mirror-display';
        break;
      default:
        return res.status(400).json({ error: 'Invalid command' });
    }

    exec(shellCmd, (error) => {
      if (error) {
        return answerWithError(res, 'Command execution failed', error);
      }
      return res.json({ success: true, message: `Command ${command} triggered` });
    });
  });
};

module.exports = { registerSystemRoutes };
