// The language models that can be chosen, and the test of the connection to one.

const {
  createRateLimiter, getLlmEndpoint, rateLimitMiddleware, safeDetails, statusFor,
} = require('../security');
const { assertOptionalHttpUrl, resolveLlmTimeoutMs } = require('../settings/version1');
const { effectiveModel, getLlmProviderInfo, testConnection } = require('./index');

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
      res.status(statusFor(error)).json({ error: 'Failed to read the model notice', details: safeDetails(error) });
    }
  });

  // "Test connection": one tiny request with the settings currently shown in the UI (saved or not).
  // Always answers 200 with { ok, message } so the UI can show a friendly result.
  const testLlmLimiter = createRateLimiter({ windowMs: 60000, max: 10 });
  app.post('/api/llm/test', rateLimitMiddleware(testLlmLimiter), async (req, res) => {
    try {
      const incoming = req.body?.llm && typeof req.body.llm === 'object' ? req.body.llm : {};
      const provider = ['openai', 'anthropic', 'google', 'custom'].includes(incoming.provider) ? incoming.provider : 'openai';
      const model = typeof incoming.model === 'string' ? incoming.model.trim() : '';
      const baseUrl = typeof incoming.baseUrl === 'string' ? incoming.baseUrl.trim() : '';
      assertOptionalHttpUrl(baseUrl, 'LLM Base URL');

      const [storedConfig, storedSecrets] = await Promise.all([readConfig(), readSecrets()]);
      const typedKey = typeof incoming.apiKey === 'string' ? incoming.apiKey.trim() : '';
      // The saved key is only used for the endpoint it was saved for (same rule as when saving the config).
      const sameEndpoint = getLlmEndpoint(storedConfig.services.llm || {}) === getLlmEndpoint({ provider, baseUrl });
      const apiKey = typedKey || (sameEndpoint ? (storedSecrets.llm?.apiKey || '') : '');

      const result = await testConnection({
        provider,
        apiKey,
        model,
        baseUrl,
        timeoutMs: resolveLlmTimeoutMs({ timeoutSeconds: incoming.timeoutSeconds }),
      });
      res.json(result);
    } catch (error) {
      if (error?.expose === true) {
        return res.json({ ok: false, message: error.message });
      }
      console.error('[llm-test] failed:', error?.message || error);
      return res.json({ ok: false, message: 'The connection test failed. See the backend log for details.' });
    }
  });
};

module.exports = { registerLlmRoutes };
