// The things of Home Assistant, for the choice of the tiles.

const axios = require('axios');
const {
  PublicError, answerWithError, assertSafeOutboundUrl, sameUrlOrigin,
} = require('../security');
const { extractHomeAssistantToken } = require('../security/haToken');
const { getAllModules, normalizeHomeAssistantModuleConfig, sanitizeHomeAssistantUrl } = require('../settings/version1');

const codeOfStates = (status) => {
  if (status === 401 || status === 403) return 'auth';
  return !status || status >= 500 ? 'network' : 'format';
};

const whyNoStates = (status) => {
  if (!status) return 'Home Assistant does not answer. Check the address, and that Home Assistant is running.';
  if (status === 401 || status === 403) return 'Home Assistant refuses the token. Create a new one in your Home Assistant profile and enter it here.';
  if (status >= 500) return 'Home Assistant is not ready. It may be starting, try again in a minute.';
  return 'Something else than Home Assistant answers at this address. Check the address and the port.';
};

const fetchHomeAssistantEntities = async ({ url, token }) => {
  const normalizedUrl = sanitizeHomeAssistantUrl(url);
  const normalizedToken = typeof token === 'string' ? token.trim() : '';

  if (!normalizedUrl || !normalizedToken) {
    throw new Error('HA URL and token must be provided.');
  }

  try {
    assertSafeOutboundUrl(normalizedUrl, 'Home Assistant URL');
  } catch (error) {
    throw new PublicError(error.message, 400, 'address');
  }

  let states;
  try {
    ({ data: states } = await axios.get(`${normalizedUrl}/api/states`, {
      headers: { Authorization: `Bearer ${normalizedToken}` },
      timeout: 10000,
      maxRedirects: 0,
    }));
  } catch (error) {
    console.error('[home assistant]', error.message);
    throw new PublicError(whyNoStates(error.response?.status), 503, codeOfStates(error.response?.status));
  }
  if (!Array.isArray(states)) {
    throw new PublicError(whyNoStates(200), 503, codeOfStates(200));
  }

  return states
    .map((entity) => {
      const entityId = typeof entity.entity_id === 'string' ? entity.entity_id : '';
      const attributes = entity.attributes && typeof entity.attributes === 'object' ? entity.attributes : {};
      return {
        id: entityId,
        name: attributes.friendly_name || entityId,
        state: entity.state,
        domain: entityId.includes('.') ? entityId.split('.')[0] : 'other',
        unit: attributes.unit_of_measurement || null,
        deviceClass: attributes.device_class || null,
        icon: attributes.icon || null,
      };
    })
    .filter((entity) => entity.id)
    .sort((left, right) => left.name.localeCompare(right.name));
};

const registerHomeAssistantRoutes = (app, { limitExpensive, readConfig }) => {
  app.get('/api/ha/entities', async (req, res) => {
    try {
      const config = await readConfig();
      const ha = normalizeHomeAssistantModuleConfig(
        config.moduleSettings?.home_assistant
          || getAllModules(config).find((module) => module.type === 'home_assistant')?.config,
      );

      if (!ha?.url || !ha?.token) {
        return res.status(400).json({ error: 'HA URL and token must be saved first.' });
      }

      const entities = await fetchHomeAssistantEntities(ha);
      return res.json({ entities });
    } catch (error) {
      return answerWithError(res, 'Failed to fetch entities', error);
    }
  });

  app.post('/api/ha/entities/discover', limitExpensive, async (req, res) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url : '';
      let token = typeof req.body?.token === 'string' ? req.body.token : '';

      if (!token.trim() && url.trim()) {
        // The token is never sent to the browser. Re-use the stored one, but only for the URL it was saved with.
        const stored = extractHomeAssistantToken(await readConfig());
        if (stored.token && sameUrlOrigin(stored.url, url)) {
          token = stored.token;
        }
      }

      if (!url.trim() || !token.trim()) {
        return res.status(400).json({ error: 'Home Assistant URL and token are required.' });
      }

      const entities = await fetchHomeAssistantEntities({ url, token });
      return res.json({ entities });
    } catch (error) {
      return answerWithError(res, 'Failed to fetch entities', error);
    }
  });
};

module.exports = { registerHomeAssistantRoutes };
