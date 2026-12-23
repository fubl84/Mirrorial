// What this device can do, and the commands for the mirror as a whole.

const { exec } = require('child_process');
const fs = require('fs-extra');
const {
  createRateLimiter, rateLimitMiddleware, safeDetails, statusFor,
} = require('../security');

const detectSystemCapabilities = async () => {
  const platform = process.platform;
  const isLinux = platform === 'linux';
  const isMac = platform === 'darwin';
  const systemctlAvailable = isLinux
    ? (await fs.pathExists('/bin/systemctl') || await fs.pathExists('/usr/bin/systemctl'))
    : false;
  const isPi = isLinux && await fs.pathExists('/sys/firmware/devicetree/base/model')
    ? /raspberry pi/i.test((await fs.readFile('/sys/firmware/devicetree/base/model', 'utf8')).replace(/\0/g, ''))
    : false;

  return {
    platform,
    isLinux,
    isMac,
    isPi,
    systemctlAvailable,
    canRestartDisplay: Boolean(isLinux && systemctlAvailable),
    canReboot: Boolean(isLinux && systemctlAvailable && isPi),
    commandBackend: isLinux && systemctlAvailable ? 'systemd' : 'unsupported',
  };
};

const registerSystemRoutes = (app) => {
  const systemCommandLimiter = createRateLimiter({ windowMs: 60000, max: 5 });
  const limitSystemCommands = rateLimitMiddleware(systemCommandLimiter);

  app.get('/api/system/capabilities', async (req, res) => {
    try {
      res.json(await detectSystemCapabilities());
    } catch (error) {
      res.status(statusFor(error)).json({ error: 'Failed to detect system capabilities', details: safeDetails(error) });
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
        return res.status(statusFor(error)).json({ error: 'Command execution failed', details: safeDetails(error) });
      }
      return res.json({ success: true, message: `Command ${command} triggered` });
    });
  });
};

module.exports = { registerSystemRoutes };
