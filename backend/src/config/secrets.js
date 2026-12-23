// What happens to secrets and calendar-source passwords between the browser, config.json and secrets.json:
//
//   sanitizeConfigForClient   config + secrets  -> what the browser may see (keys blanked, "...Configured" flags)
//   extractSecretsFromConfig  config + secrets  -> { config without any key, secrets with the typed keys }
//   normalizeCalendarSource, sanitizeCalendarSourcesForClient, attachCalendarSourceStatuses
//
// Pure functions: no file access (reading and writing the files is in config/store.js and calendar/sources.js). This is the code that keeps
// API keys out of config.json and out of every API answer, so its behaviour is pinned by
// test/secretsCharacterization.test.js, which also asserts the security properties directly.

const { parseOwnerEmails } = require('../calendar/icsMeta');
const { forEachConfigOf, stripHomeAssistantToken } = require('../security/haToken');
const { clone, normalizeConfig } = require('../settings/version1');

const sanitizeConfigForClient = (config, secrets) => {
  const safeConfig = clone(config);
  safeConfig.services.google.clientSecret = '';
  safeConfig.services.google.clientSecretConfigured = Boolean(secrets.google?.clientSecret);
  safeConfig.services.llm.apiKey = '';
  safeConfig.services.llm.apiKeyConfigured = Boolean(secrets.llm?.apiKey);
  safeConfig.services.transport.apiKey = '';
  safeConfig.services.transport.apiKeyConfigured = Boolean(secrets.transport?.apiKey);
  safeConfig.services.routing.apiKey = '';
  safeConfig.services.routing.apiKeyConfigured = Boolean(secrets.routing?.apiKey);
  safeConfig.services.travel.transportApiKey = '';
  safeConfig.services.travel.transportApiKeyConfigured = Boolean(secrets.transport?.apiKey);
  safeConfig.services.travel.routingApiKey = '';
  safeConfig.services.travel.routingApiKeyConfigured = Boolean(secrets.routing?.apiKey);
  safeConfig.services.travel.googleRoutesApiKey = '';
  safeConfig.services.travel.googleRoutesApiKeyConfigured = Boolean(secrets.routing?.googleRoutesApiKey);
  stripHomeAssistantToken(safeConfig);
  // The page can only write this one. Empty means that nobody typed a new one.
  forEachConfigOf(safeConfig, 'weather', (weather) => { if (weather.apiKey) weather.apiKey = ''; });
  return safeConfig;
};

const extractSecretsFromConfig = (config, currentSecrets) => {
  const nextConfig = clone(config);
  const nextSecrets = clone(currentSecrets);

  const incomingClientSecret = nextConfig.services?.google?.clientSecret;
  if (typeof incomingClientSecret === 'string') {
    if (incomingClientSecret.trim()) {
      nextSecrets.google.clientSecret = incomingClientSecret.trim();
    }
    delete nextConfig.services.google.clientSecret;
  }

  const incomingApiKey = nextConfig.services?.llm?.apiKey;
  if (typeof incomingApiKey === 'string') {
    if (incomingApiKey.trim()) {
      nextSecrets.llm.apiKey = incomingApiKey.trim();
    }
    delete nextConfig.services.llm.apiKey;
  }

  const incomingTransportApiKey = nextConfig.services?.transport?.apiKey;
  if (typeof incomingTransportApiKey === 'string') {
    if (incomingTransportApiKey.trim()) {
      nextSecrets.transport.apiKey = incomingTransportApiKey.trim();
    }
    delete nextConfig.services.transport.apiKey;
  }

  const incomingRoutingApiKey = nextConfig.services?.routing?.apiKey;
  if (typeof incomingRoutingApiKey === 'string') {
    if (incomingRoutingApiKey.trim()) {
      nextSecrets.routing.apiKey = incomingRoutingApiKey.trim();
    }
    delete nextConfig.services.routing.apiKey;
  }

  const incomingTravelTransportApiKey = nextConfig.services?.travel?.transportApiKey;
  if (typeof incomingTravelTransportApiKey === 'string') {
    if (incomingTravelTransportApiKey.trim()) {
      nextSecrets.transport.apiKey = incomingTravelTransportApiKey.trim();
    }
    delete nextConfig.services.travel.transportApiKey;
  }

  const incomingTravelRoutingApiKey = nextConfig.services?.travel?.routingApiKey;
  if (typeof incomingTravelRoutingApiKey === 'string') {
    if (incomingTravelRoutingApiKey.trim()) {
      nextSecrets.routing.apiKey = incomingTravelRoutingApiKey.trim();
    }
    delete nextConfig.services.travel.routingApiKey;
  }

  const incomingGoogleRoutesApiKey = nextConfig.services?.travel?.googleRoutesApiKey;
  if (typeof incomingGoogleRoutesApiKey === 'string') {
    if (incomingGoogleRoutesApiKey.trim()) {
      nextSecrets.routing.googleRoutesApiKey = incomingGoogleRoutesApiKey.trim();
    }
    delete nextConfig.services.travel.googleRoutesApiKey;
  }

  delete nextConfig.services?.google?.clientSecretConfigured;
  delete nextConfig.services?.llm?.apiKeyConfigured;
  delete nextConfig.services?.transport?.apiKeyConfigured;
  delete nextConfig.services?.routing?.apiKeyConfigured;
  delete nextConfig.services?.travel?.transportApiKeyConfigured;
  delete nextConfig.services?.travel?.routingApiKeyConfigured;
  delete nextConfig.services?.travel?.googleRoutesApiKeyConfigured;

  return {
    config: normalizeConfig(nextConfig),
    secrets: nextSecrets,
  };
};

const normalizeCalendarSource = (source = {}, index = 0) => {
  const type = source.type === 'caldav' ? 'caldav' : 'ics';
  return {
    id: source.id || `calendar_source_${index + 1}`,
    type,
    name: source.name || '',
    enabled: source.enabled !== false,
    url: typeof source.url === 'string' ? source.url.trim() : '',
    username: typeof source.username === 'string' ? source.username.trim() : '',
    color: typeof source.color === 'string' ? source.color : '',
    ownerEmails: parseOwnerEmails(source.ownerEmails),
  };
};

const sanitizeCalendarSourcesForClient = (sources, secrets) => ({
  sources: (sources?.sources || []).map((source) => ({
    ...source,
    password: '',
    passwordConfigured: Boolean(secrets?.calendarSources?.[source.id]?.password),
  })),
});

const attachCalendarSourceStatuses = (safeSources, calendarCache) => {
  const sourceStatusById = new Map((calendarCache?.sources || []).map((source) => [source.id, source]));
  return {
    ...safeSources,
    sources: (safeSources.sources || []).map((source) => {
      const status = sourceStatusById.get(source.id);
      return {
        ...source,
        syncStatus: status?.status || null,
        syncError: status?.error || '',
        syncEventCount: status?.eventCount ?? null,
        // true = the last sync failed and the events shown are the ones from the last successful sync
        syncStale: status?.stale === true,
        syncLastSuccessAt: status?.lastSuccessAt || null,
      };
    }),
  };
};

module.exports = {
  attachCalendarSourceStatuses,
  extractSecretsFromConfig,
  normalizeCalendarSource,
  sanitizeCalendarSourcesForClient,
  sanitizeConfigForClient,
};
