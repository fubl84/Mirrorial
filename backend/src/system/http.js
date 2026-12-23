// What this device can do, and the commands for the mirror as a whole.

const { exec } = require('child_process');
const {
  PublicError, answerWithError, createRateLimiter, rateLimitMiddleware,
} = require('../security');
const { getSystemTimeZone } = require('../time/zone');
const { detectSystemCapabilities } = require('./device');

//   needs  what the device has to be able to do for it
// A picture that hangs is only ended after a minute and a half. So the answer does not wait for it: the page would take that
// for a mirror that is silent.
const COMMANDS = {
  reboot: { needs: 'canReboot', run: 'sudo reboot' },
  shutdown: { needs: 'canReboot', run: 'sudo shutdown -h now' },
  'restart-display': { needs: 'canRestartDisplay', run: 'sudo systemctl restart --no-block mirror-display' },
};
const COMMANDS_A_MINUTE = 5;

const registerSystemRoutes = (app, { detect = detectSystemCapabilities, run = exec } = {}) => {
  // The zone that counts when the settings name none. A browser only knows its own.
  app.get('/api/system/capabilities', async (req, res) => {
    try {
      res.json({ ...await detect(), timeZone: getSystemTimeZone() });
    } catch (error) {
      answerWithError(res, 'Failed to detect system capabilities', error);
    }
  });

  const limit = rateLimitMiddleware(createRateLimiter({ windowMs: 60000, max: COMMANDS_A_MINUTE }));
  app.post('/api/system/:command', limit, async (req, res) => {
    const { command } = req.params;
    try {
      if (!Object.hasOwn(COMMANDS, command)) throw new PublicError('There is no such command.', 400, 'no_such_command');
      const { needs, run: line } = COMMANDS[command];
      if (!(await detect())[needs]) throw new PublicError('This device cannot do that.', 400, 'not_here');
      await new Promise((resolve, reject) => { run(line, (error) => (error ? reject(error) : resolve())); });
      res.json({ success: true, message: `Command ${command} triggered` });
    } catch (error) {
      answerWithError(res, 'The command was not carried out', error);
    }
  });
};

module.exports = { registerSystemRoutes };
