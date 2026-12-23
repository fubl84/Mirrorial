// Asks a service whether it takes a key, before the key is stored. The old one stays until the new one has answered.

const axios = require('axios');
const { fetchCalDavEvents, fetchIcsEvents } = require('../calendar/fetchers');
const { explainFetchError } = require('../calendar/subscription');
const { windowFor } = require('../calendar/window');
const { createHttp, createProviders } = require('../live');
const { ProviderError, fromHttpError } = require('../live/errors');
const { getLlmProviderInfo } = require('../llm/models');
const { testConnection } = require('../llm/diagnostics');
const { PublicError } = require('../security/errors');
const { calendarOf } = require('./secrets');

const TIMEOUT_MS = 15 * 1000;
const LONGEST_AI_TEST_MS = 30 * 1000;

const SENTENCES = {
  auth: (service) => `${service} refuses the key.`,
  limit: (service) => `${service} was asked too often, or the account is used up. Try again later.`,
  network: (service) => `${service} does not answer.`,
  format: (service) => `${service} gave an answer that the mirror cannot read.`,
};

const refuse = (service, code, sentence = SENTENCES[code](service)) => { throw new PublicError(sentence, 422, code); };

// The live sources know how to ask their service for a public place. Their settings are here as if they were switched on.
const LIVE = { 'routes.google': 'googleRoutes', 'routes.openrouteservice': 'openRouteService', 'flights.aviationstack': 'aviationStack' };
const askLiveSource = async (name, { value, address }) => {
  const provider = createProviders({
    http: createHttp(),
    secrets: () => ({ routing: { apiKey: value, googleRoutesApiKey: value }, transport: { apiKey: value } }),
    services: () => ({
      routing: { enabled: true, provider: 'openrouteservice', baseUrl: address, googleRoutesEnabled: true }, transport: { enabled: true, provider: 'aviationstack' },
    }),
  }).find(({ id }) => id === LIVE[name]);
  const now = Date.now();
  await provider.fetch(provider.example(now), { now, signal: AbortSignal.timeout(TIMEOUT_MS), onRequest: () => {} });
};

const get = (url, options) => axios.get(url, { timeout: TIMEOUT_MS, maxRedirects: 0, ...options }).catch((error) => { throw fromHttpError(error); });

const askOpenWeather = async (name, { value }) => {
  await get('https://api.openweathermap.org/data/2.5/weather', { params: { lat: 52.52, lon: 13.41, appid: value } });
};

const askHomeAssistant = async (name, { value, address }) => {
  const { data } = await get(`${address}/api/`, { headers: { Authorization: `Bearer ${value}` } });
  if (typeof data?.message !== 'string') throw new ProviderError('format', 'no Home Assistant');
};

const SERVICES = {
  homeAssistant: { title: 'Home Assistant', ask: askHomeAssistant },
  'weather.openweathermap': { title: 'OpenWeather', ask: askOpenWeather },
  'routes.google': { title: 'Google Routes', ask: askLiveSource },
  'routes.openrouteservice': { title: 'OpenRouteService', ask: askLiveSource },
  'flights.aviationstack': { title: 'Aviationstack', ask: askLiveSource },
};

const testService = async (name, secret) => {
  const { title, ask } = SERVICES[name];
  try {
    await ask(name, secret);
  } catch (error) {
    const code = error instanceof ProviderError ? error.kind : 'format';
    if (code !== 'not_found') refuse(title, code); // the service works, it only has no flight or way for the example
  }
};

// The model that is chosen, or the first one that is suggested for a service that is not in use yet.
const testAi = async (provider, { value, address }, { llm }) => {
  const { label, models } = getLlmProviderInfo()[provider];
  const { ok, message, code } = await testConnection({
    provider, apiKey: value, baseUrl: address, model: llm.provider === provider ? llm.model : models[0]?.id ?? '', timeoutMs: Math.min(LONGEST_AI_TEST_MS, llm.timeoutSeconds * 1000),
  });
  if (!ok) refuse(label, code, message);
};

const DAYS_READ = { tripLookaheadDays: 14 };

// -> { name, calendars }: how the calendar calls itself, and the numbers of all that are behind the link
const testCalendar = async (source, { value, address, user }) => {
  const asked = { source: { color: '', ...source, url: address, username: user }, password: value, ...windowFor(DAYS_READ) };
  try {
    const { feedName, calendars } = await (source.type === 'caldav' ? fetchCalDavEvents : fetchIcsEvents)(asked);
    return { name: feedName || calendars[0]?.summary || '', calendars: calendars.map(({ id }) => id) };
  } catch (error) {
    const { code, message } = explainFetchError(error);
    return refuse('The calendar', code, message);
  }
};

// Resolves when the service takes the secret. Otherwise a PublicError says why not.
//   values   the settings, for the chosen model and the kind of a calendar
const testSecret = async (name, secret, values) => {
  const id = calendarOf(name);
  if (id) await testCalendar(values.calendars.sources.find((source) => source.id === id), secret);
  else if (name.startsWith('ai.')) await testAi(name.slice('ai.'.length), secret, values.connections.services);
  else if (SERVICES[name]) await testService(name, secret);
  // Only the sign-in shows whether Google takes the client secret.
};

module.exports = { testCalendar, testSecret };
