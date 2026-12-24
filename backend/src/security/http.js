// The login over HTTP: whether somebody is in, what a device keeps for it, and the PIN of the family.

const { answerWithError } = require('./errors');

const registerSecurityRoutes = (app, { checkCode, getDeviceKey, pin }) => {
  // Anybody may ask this, and the key is only in the answer to somebody who has sent the access code or the key itself. So a
  // device can ask again when an answer got lost, and two tabs get the same key.
  app.get('/api/security/status', async (req, res) => {
    const { authenticated, method } = req.auth;
    res.json({
      authenticated,
      method,
      authRequired: !authenticated,
      hasPin: await pin.isSet(),
      ...(['token', 'device'].includes(method) ? { deviceKey: getDeviceKey() } : {}),
    });
  });

  const afterCode = (path, failure, answer) => app.post(path, async (req, res) => {
    try {
      await checkCode(req);
      res.json(await answer(req));
    } catch (error) {
      answerWithError(res, failure, error);
    }
  });

  // For a new device. Anybody may try.
  afterCode('/api/security/login', 'Nobody was logged in', () => ({ deviceKey: getDeviceKey() }));

  // For the code that a new phone scans, asked by a device that is in.
  afterCode('/api/security/device-key', 'No other device was added', () => ({ deviceKey: getDeviceKey() }));

  // The first PIN, or another one.
  afterCode('/api/security/pin', 'The PIN was not saved', async (req) => {
    await pin.set(req.body.pin);
    return { hasPin: true };
  });
};

module.exports = { registerSecurityRoutes };
