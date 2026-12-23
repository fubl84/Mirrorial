const axios = require('axios');
const { version } = require('../../package.json');
const { ProviderError, fromHttpError, textOf } = require('./errors');

// Live data from outside: trains, flights, ways, weather, warnings, holidays.
//
//   Provider = {
//     id, kinds, dailyCap, attribution: { text, url }
//     secret        null = works without a key, else { read(secrets, services) -> key or null, isStored(secrets) }
//                   read gives no key while the source is switched off in the settings
//     covers(lookup) -> boolean
//     example(now)  -> a lookup for a public place, for "Test now"
//     keepsPlan     false = a way must be forgotten when it is out of date
//     fetch(lookup, { http, key, now, signal }) -> { status: 'live' | 'scheduled' | 'unknown', approximate, value }
//   }
//
// A provider translates one answer. It does not retry, wait, count or remember: poller.js does that for all of them.
// If it cannot tell live from planned data it says 'scheduled'. If it cannot read an answer it may simply throw.
// Another source is one more file, added to the list below at the place where it is to be asked.

const PROVIDERS = [
  require('./googleRoutes'),
  require('./openRouteService'),
  require('./aviationStack'),
  require('./transitous'),
  require('./openMeteo'),
  require('./brightSky'),
  require('./openHolidays'),
];

// Transitous asks for the name of the app and a way of contact: the address of the project, nothing that leads to a user.
const USER_AGENT = `Mirrorial/${version} (+https://github.com/fubl84/Mirrorial)`;

const MAX_ANSWER_BYTES = 600 * 1024;

const createHttp = () => {
  const request = async (config) => {
    const { data } = await axios.request({
      responseType: 'json',
      maxContentLength: MAX_ANSWER_BYTES,
      ...config,
      headers: { ...config.headers, 'User-Agent': USER_AGENT },
    }).catch((error) => {
      throw fromHttpError(error);
    });
    if (data === null || typeof data !== 'object') {
      throw new ProviderError('format', 'the answer is not JSON', { sample: textOf(data) });
    }
    return data;
  };
  return {
    getJson: (url, options) => request({ method: 'GET', url, ...options }),
    postJson: (url, body, options) => request({ method: 'POST', url, data: body, ...options }),
  };
};

const SAMPLE_LENGTH = 200;

// First without the key and then cut: the other way round, half a key could stay at the end.
const sampleForLog = (text, key) => Object.values(typeof key === 'string' ? { key } : key ?? {})
  .reduce((rest, secret) => rest.replaceAll(secret, '***'), text)
  .slice(0, SAMPLE_LENGTH);

// Gives a provider its key and counts its requests. What it cannot read becomes a ProviderError with the beginning of
// the answer in it, without the key.
const connect = (provider, { http, secrets, services }) => {
  const key = () => provider.secret?.read(secrets(), services()) ?? null;
  const isStored = () => provider.secret?.isStored(secrets()) ?? false;
  const fetch = async (lookup, { now, signal, onRequest }) => {
    let lastAnswer = '';
    const counted = (method) => async (...args) => {
      onRequest();
      lastAnswer = await http[method](...args);
      return lastAnswer;
    };
    const usedKey = key();
    try {
      return await provider.fetch(lookup, {
        http: { getJson: counted('getJson'), postJson: counted('postJson') }, key: usedKey, now, signal,
      });
    } catch (error) {
      const known = error instanceof ProviderError ? error : new ProviderError('format', error.message, { sample: textOf(lastAnswer) });
      known.sample = sampleForLog(known.sample, usedKey);
      throw known;
    }
  };
  return { ...provider, key, isStored, fetch };
};

// All providers in the order in which they are asked: with a key first. `secrets` and `services` (of the config) are
// functions, so a key that was just saved counts at once.
const createProviders = ({ http, secrets, services }) => PROVIDERS.map((provider) => connect(provider, { http, secrets, services }));

module.exports = { createHttp, createProviders };
