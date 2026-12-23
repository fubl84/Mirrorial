const { cases: configCases } = require('./configCases');

// Inputs for the secret-handling characterization test. Every secret is a recognisable sentinel so a leak is
// easy to see: "SECRET-<where>" must never appear in anything that is sent to the browser.

const fullSecrets = () => ({
  google: { clientSecret: 'SECRET-google-stored' },
  llm: { apiKey: 'SECRET-llm-stored' },
  transport: { apiKey: 'SECRET-transport-stored' },
  routing: { apiKey: 'SECRET-routing-stored', googleRoutesApiKey: 'SECRET-gr-stored' },
  calendarSources: { fam: { password: 'SECRET-cal-stored' } },
});
const emptySecrets = () => ({ google: {}, llm: {}, transport: {}, routing: {}, calendarSources: {} });

// A normalized config with the given service fields merged in (the shape saveConfig works on).
const withServices = (services) => ({ ...configCases.example, services: { ...configCases.example.services, ...services } });
const deep = (base, extra) => Object.fromEntries(Object.entries({ ...base, ...extra }).map(([key, value]) => [key, value]));

const typedKeys = {
  google: { ...configCases.example.services.google, clientSecret: '  SECRET-google-typed  ' },
  llm: { ...configCases.example.services.llm, apiKey: ' SECRET-llm-typed ' },
  transport: { ...(configCases.example.services.transport || {}), apiKey: 'SECRET-transport-typed' },
  routing: { ...(configCases.example.services.routing || {}), apiKey: 'SECRET-routing-typed' },
  travel: {
    ...configCases.example.services.travel,
    transportApiKey: 'SECRET-travel-transport-typed',
    routingApiKey: 'SECRET-travel-routing-typed',
    googleRoutesApiKey: 'SECRET-gr-typed',
  },
};

// extractSecretsFromConfig(config, currentSecrets): what a Save does with what the browser sent.
const extractCases = {
  noKeysNothingStored: { config: configCases.example, secrets: emptySecrets() },
  noKeysStoredStay: { config: configCases.example, secrets: fullSecrets() },
  allTyped: { config: withServices(typedKeys), secrets: emptySecrets() },
  allTypedOverwriteStored: { config: withServices(typedKeys), secrets: fullSecrets() },
  emptyStringsKeepStored: {
    config: withServices({
      google: { ...typedKeys.google, clientSecret: '' },
      llm: { ...typedKeys.llm, apiKey: '' },
      transport: { ...typedKeys.transport, apiKey: '' },
      routing: { ...typedKeys.routing, apiKey: '' },
      travel: { ...typedKeys.travel, transportApiKey: '', routingApiKey: '', googleRoutesApiKey: '' },
    }),
    secrets: fullSecrets(),
  },
  whitespaceOnlyKeepStored: {
    config: withServices({ llm: { ...typedKeys.llm, apiKey: '   \n ' }, google: { ...typedKeys.google, clientSecret: '\t' } }),
    secrets: fullSecrets(),
  },
  nonStringKeysIgnored: {
    config: withServices({ llm: { ...typedKeys.llm, apiKey: 12345 }, routing: { ...typedKeys.routing, apiKey: { nested: true } } }),
    secrets: fullSecrets(),
  },
  configuredFlagsAreDropped: {
    config: withServices({
      llm: { ...typedKeys.llm, apiKey: '', apiKeyConfigured: true },
      google: { ...typedKeys.google, clientSecret: '', clientSecretConfigured: true },
      travel: { ...typedKeys.travel, transportApiKey: '', routingApiKey: '', googleRoutesApiKey: '', transportApiKeyConfigured: true, routingApiKeyConfigured: true, googleRoutesApiKeyConfigured: true },
    }),
    secrets: emptySecrets(),
  },
  travelKeysShareTheTransportAndRoutingSlots: {
    config: withServices({ travel: { ...typedKeys.travel, transportApiKey: 'SECRET-shared-transport', routingApiKey: 'SECRET-shared-routing' } }),
    secrets: fullSecrets(),
  },
  secretsMissingSections: { config: withServices(typedKeys), secrets: {} },
  serviceSectionsMissing: { config: { ...configCases.example, services: { llm: { apiKey: 'SECRET-only-llm' } } }, secrets: emptySecrets() },
  // Not normalized on purpose: pins what happens when the function is handed a config in the wrong shape.
  rawWithoutNormalizing: { raw: true, config: { services: { llm: { apiKey: 'SECRET-raw' } } }, secrets: emptySecrets() },
};

// sanitizeConfigForClient(config, secrets): what the browser is allowed to see.
const sanitizeCases = {
  withStoredSecrets: { config: withServices(typedKeys), secrets: fullSecrets() },
  withoutSecrets: { config: configCases.example, secrets: emptySecrets() },
  onlyLlmStored: { config: configCases.example, secrets: { ...emptySecrets(), llm: { apiKey: 'SECRET-llm-stored' } } },
  secretsSectionsMissing: { config: configCases.example, secrets: {} },
  homeAssistantToken: {
    config: { ...configCases.example, moduleSettings: { ...(configCases.example.moduleSettings || {}), home_assistant: { url: 'http://ha.example:8123', token: 'SECRET-ha-token', entities: [] } } },
    secrets: emptySecrets(),
  },
  // In the settings of the part and in a part of its own on the mirror.
  openWeatherKey: {
    config: {
      ...configCases.example,
      moduleSettings: { weather: { provider: 'openweathermap', apiKey: 'SECRET-openweather' } },
      gridLayouts: { portrait: { columns: 24, rows: 48, modules: [{ id: 'weather_2', type: 'weather', x: 0, y: 0, w: 8, h: 8, config: { provider: 'openweathermap', apiKey: 'SECRET-openweather-tile' } }] } },
    },
    secrets: emptySecrets(),
  },
};

// Calendar sources.
const sourceCases = {
  normalize: [
    {},
    { type: 'caldav', url: '  https://cal.example.com/dav/  ', username: ' anna ', name: 'Familie', color: '#fff', ownerEmails: 'a@x.de, b@x.de' },
    { type: 'weird', enabled: false, url: 42, username: null, color: 7, ownerEmails: ['A@X.DE', 'a@x.de', ''] },
    { id: 'given', url: 'webcal://cal.example.com/f.ics', password: 'SECRET-never-in-the-source' },
  ],
  clientSources: {
    sources: { sources: [{ id: 'fam', url: 'https://x/y.ics' }, { id: 'none', url: 'https://x/z.ics' }] },
    secrets: fullSecrets(),
  },
  statuses: {
    safe: { sources: [{ id: 'fam' }, { id: 'new' }, { id: 'stale' }] },
    cache: {
      sources: [
        { id: 'fam', status: 'ready', eventCount: 4 },
        { id: 'stale', status: 'error', error: 'timeout', stale: true, lastSuccessAt: '2026-04-10T07:00:00.000Z', eventCount: 2 },
      ],
    },
  },
};

module.exports = { deep, emptySecrets, extractCases, fullSecrets, sanitizeCases, sourceCases };
