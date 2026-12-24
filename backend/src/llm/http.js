// The language models that can be chosen, and what becomes of the chosen one.

const { answerWithError } = require('../security');
const { effectiveModel, getLlmProviderInfo } = require('./index');

const registerLlmRoutes = (app, { readConfig, readSecrets }) => {
  app.get('/api/llm/providers', (req, res) => {
    res.json({ providers: getLlmProviderInfo() });
  });

  // Tells the UI when the saved model is switched off or about to be, and which one is used instead.
  app.get('/api/llm/notice', async (req, res) => {
    try {
      const [{ services }, secrets] = await Promise.all([readConfig(), readSecrets()]);
      const { asked, model, state, lastDay, replacement } = effectiveModel({ ...services.llm, apiKey: secrets.llm?.apiKey }, Date.now());
      res.json({ model: asked, used: model, state, lastDay, replacement });
    } catch (error) {
      answerWithError(res, 'Failed to read the model notice', error);
    }
  });
};

module.exports = { registerLlmRoutes };
