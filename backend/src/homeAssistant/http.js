// The things of Home Assistant, for the choice of the tiles.

const axios = require('axios');
const {
  PublicError, answerWithError, assertSafeOutboundUrl, sameUrlOrigin,
} = require('../security');
const { extractHomeAssistantToken } = require('../security/haToken');
const { sanitizeHomeAssistantUrl } = require('../settings/version1');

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

// A thing that is not there any more: Home Assistant says so itself. Any other 404 comes from something else at this address.
const isGone = ({ response }) => response?.status === 404 && /entity not found/i.test(response.data?.message);

const readEntity = ({ entity_id: id, state, attributes }) => {
  const { friendly_name: name, unit_of_measurement: unit, device_class: deviceClass, icon } = attributes ?? {};
  return {
    id, name: name || id, state, domain: id.includes('.') ? id.split('.')[0] : 'other', unit: unit || null, deviceClass: deviceClass || null, icon: icon || null,
  };
};

//   ids   only these, a thing that is gone is left out. Without: everything in the house
const fetchHomeAssistantEntities = async ({ url, token }, ids = null) => {
  const address = sanitizeHomeAssistantUrl(url);
  try {
    assertSafeOutboundUrl(address, 'Home Assistant URL');
  } catch (error) {
    throw new PublicError(error.message, 400, 'address');
  }

  const get = async (path) => (await axios.get(`${address}/api/states${path}`, {
    headers: { Authorization: `Bearer ${token.trim()}` },
    timeout: 10000,
    maxRedirects: 0,
  })).data;
  const getOne = (id) => get(`/${id}`).catch((error) => {
    if (isGone(error)) return null;
    throw error;
  });
  // The first one alone: Home Assistant counts every question with a refused token as an attempt to break in.
  const getThese = async ([first, ...others]) => (first ? [await getOne(first), ...await Promise.all(others.map(getOne))].filter(Boolean) : []);

  let states;
  try {
    states = ids ? await getThese(ids) : await get('');
  } catch (error) {
    console.error('[home assistant]', error.message);
    throw new PublicError(whyNoStates(error.response?.status), 503, codeOfStates(error.response?.status));
  }
  if (!Array.isArray(states) || (ids && states.some(({ entity_id: id }) => !ids.includes(id)))) {
    throw new PublicError(whyNoStates(200), 503, codeOfStates(200));
  }
  return states
    .filter(({ entity_id: id }) => typeof id === 'string' && id)
    .map(readEntity)
    .sort((left, right) => left.name.localeCompare(right.name));
};

const isId = (id) => /^\w+\.\w+$/.test(id);

const registerHomeAssistantRoutes = (app, { limitExpensive, readConfig, readSecret }) => {
  // ?ids=light.hall,sensor.bath   the tiles on the mirror and on a page ask every 30 seconds, so they ask only for themselves
  app.get('/api/ha/entities', async (req, res) => {
    try {
      const { address = '', value = '' } = await readSecret('homeAssistant') ?? {};
      if (!address || !value) throw new PublicError('Home Assistant is not connected yet.', 400, 'not_connected');
      const ids = typeof req.query.ids === 'string' ? [...new Set(req.query.ids.split(','))].filter(isId) : null;
      return res.json({ entities: await fetchHomeAssistantEntities({ url: address, token: value }, ids) });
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
        return res.status(400).json({ error: 'Home Assistant URL and token are required.', code: 'not_connected' });
      }

      const entities = await fetchHomeAssistantEntities({ url, token });
      return res.json({ entities });
    } catch (error) {
      return answerWithError(res, 'Failed to fetch entities', error);
    }
  });
};

module.exports = { registerHomeAssistantRoutes };
