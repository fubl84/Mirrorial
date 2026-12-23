// config.json and household.json over HTTP, and "Show it now" of the festive days.

const { answerWithError } = require('../security');
const { withStoredTileChoices } = require('../settings/version1');
const { LOOKS, TRY_OUT_MODES, withTryOut } = require('./festive');
const { sanitizeConfigForClient } = require('./secrets');

// What a settings page does not know stays as it is: the rules of the brief, which have their own routes and can change while
// the page is open, and the festive days, when the page is still open from before the update.
const withStoredParts = (config, { festive, services: { context: { eventHintRules, rules } } }) => ({
  festive, ...config, services: { ...config?.services, context: { ...config?.services?.context, eventHintRules, rules } },
});

const registerConfigRoutes = (app, {
  briefService, limitExpensive, readConfig, readHousehold, readSecrets, saveConfig, saveHousehold, settings,
}) => {
  app.get('/api/config', async (req, res) => {
    try {
      const [config, secrets] = await Promise.all([readConfig(), readSecrets()]);
      res.json(sanitizeConfigForClient(config, secrets));
    } catch (error) {
      answerWithError(res, 'Failed to read config', error);
    }
  });

  app.post('/api/config', async (req, res) => {
    try {
      const publicConfig = await saveConfig((stored) => withStoredTileChoices(withStoredParts(req.body, stored), stored));
      await briefService.build('settings');
      res.json({ success: true, config: publicConfig });
    } catch (error) {
      answerWithError(res, 'Failed to save config', error);
    }
  });

  // Shows a festive mode on the mirror at once, for two minutes, on any day. The display sees that the file changed.
  app.post('/api/festive/try-out', limitExpensive, async (req, res) => {
    const { mode, look } = req.body ?? {};
    if (!TRY_OUT_MODES.includes(mode)) {
      return res.status(400).json({ error: `mode must be one of: ${TRY_OUT_MODES.join(', ')}.`, code: 'not_a_choice' });
    }
    if (look !== undefined && !LOOKS.includes(look)) {
      return res.status(400).json({ error: `look must be one of: ${LOOKS.join(', ')}.`, code: 'not_a_choice' });
    }
    try {
      const { tryOut: { until } } = await settings.showNow((mirror) => withTryOut(mirror, { mode, look }, Date.now()));
      return res.json({ success: true, until });
    } catch (error) {
      return answerWithError(res, 'Failed to show it on the mirror', error);
    }
  });

  app.get('/api/household', async (req, res) => {
    try {
      const household = await readHousehold();
      res.json(household);
    } catch (error) {
      answerWithError(res, 'Failed to read household settings', error);
    }
  });

  app.post('/api/household', async (req, res) => {
    try {
      const household = await saveHousehold(req.body);
      await briefService.build('household');
      res.json({ success: true, household });
    } catch (error) {
      answerWithError(res, 'Failed to save household settings', error);
    }
  });
};

module.exports = { registerConfigRoutes };
