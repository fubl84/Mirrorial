// The login over HTTP: whether somebody is in, and what a device keeps for it.

const { answerWithError } = require('./errors');

const registerSecurityRoutes = (app, { checkAccessCode, getDeviceKey }) => {
  // Anybody may ask this, and the key is only in the answer to somebody who has sent the access code or the key itself. So a
  // device can ask again when an answer got lost, and two tabs get the same key.
  app.get('/api/security/status', (req, res) => {
    const { authenticated, method } = req.auth;
    res.json({
      authenticated,
      method,
      authRequired: !authenticated,
      ...(['token', 'device'].includes(method) ? { deviceKey: getDeviceKey() } : {}),
    });
  });

  // For a new phone. Whoever has found a device that is logged in does not have the code.
  app.post('/api/security/device-key', (req, res) => {
    try {
      checkAccessCode(req.body?.code);
      res.json({ deviceKey: getDeviceKey() });
    } catch (error) {
      answerWithError(res, 'No other device was added', error);
    }
  });
};

module.exports = { registerSecurityRoutes };
