// config.json and household.json over HTTP.

const { answerWithError } = require('../security');
const { withStoredTileChoices } = require('../settings/version1');
const { sanitizeConfigForClient } = require('./secrets');

// The rules of the brief have their own routes. A settings page that was opened before an answer was given does not know it.
const withStoredRules = (config, { services: { context: { eventHintRules, rules } } }) => ({
  ...config, services: { ...config?.services, context: { ...config?.services?.context, eventHintRules, rules } },
});

const registerConfigRoutes = (app, { briefService, readConfig, readHousehold, readSecrets, saveConfig, saveHousehold }) => {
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
      const publicConfig = await saveConfig((stored) => withStoredTileChoices(withStoredRules(req.body, stored), stored));
      await briefService.build('settings');
      res.json({ success: true, config: publicConfig });
    } catch (error) {
      answerWithError(res, 'Failed to save config', error);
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
