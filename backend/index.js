const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const morgan = require('morgan');
const { exec } = require('child_process');
const { OAuth2Client } = require('google-auth-library');
const axios = require('axios');
const {
  PublicError,
  assertSafeOutboundUrl,
  buildCorsOptions,
  createAuthMiddleware,
  createExpiringStore,
  createRateLimiter,
  getLlmEndpoint,
  getUrlOrigin,
  bindSecretsToEndpoints,
  loadOrCreateAccessToken,
  rateLimitMiddleware,
  safeDetails,
  sameUrlOrigin,
  securityHeaders,
  statusFor,
} = require('./src/security');
const {
  extractHomeAssistantToken,
  restoreHomeAssistantToken,
} = require('./src/security/haToken');
const { isShown, windowFor } = require('./src/calendar/window');
const { keepPreviousOnError } = require('./src/calendar/merge');
const { titleOf } = require('./src/calendar/title');
const { createCoalescedRunner } = require('./src/runtime/coalesce');
const { isObject } = require('./src/runtime/jsonStore');
const { createQueue } = require('./src/runtime/queue');
const { removeOldCacheFiles } = require('./src/runtime/oldCacheFiles');
const { writeJsonFileAtomic } = require('./src/runtime/atomicWrite');
const {
  effectiveModel,
  getLlmProviderInfo,
  testConnection,
} = require('./src/llm');
const { describeFetchError } = require('./src/calendar/subscription');
const {
  fetchCalDavEvents,
  fetchCalendarSourceBundle,
  fetchIcsEvents,
} = require('./src/calendar/fetchers');
const {
  assertOptionalHttpUrl,
  clone,
  getAllModules,
  normalizeConfig,
  normalizeHomeAssistantModuleConfig,
  resolveLlmTimeoutMs,
  sanitizeHomeAssistantUrl,
  validateConfigForSave,
  withStoredTileChoices,
} = require('./src/config/normalize');
const { LOOKS, TRY_OUT_MODES, withTryOut } = require('./src/config/festive');
const { normalizeHousehold, updateHousehold } = require('./src/config/household');
const {
  attachCalendarSourceStatuses,
  extractSecretsFromConfig,
  normalizeCalendarSource,
  sanitizeCalendarSourcesForClient,
  sanitizeConfigForClient,
} = require('./src/config/secrets');
const { createBriefService } = require('./src/brief/service');
const { registerBriefRoutes } = require('./src/brief/routesHttp');
const { looksLikeWork } = require('./src/brief/who');

const app = express();
const PORT = process.env.PORT || 3000;
// MIRRORIAL_CONFIG_PATH lets tests (and unusual installs) keep config.json somewhere else.
const CONFIG_PATH = process.env.MIRRORIAL_CONFIG_PATH || path.join(__dirname, '../config.json');
const PUBLIC_UI_PATH = path.join(__dirname, '../remote_ui/dist');
const DATA_ROOT = process.env.MIRRORIAL_DATA_DIR || path.join(os.homedir(), '.config', 'mirrorial');
const SECRETS_PATH = path.join(DATA_ROOT, 'secrets.json');
const HOUSEHOLD_PATH = path.join(DATA_ROOT, 'household.json');
const GOOGLE_ACCOUNT_PATH = path.join(DATA_ROOT, 'accounts', 'google-account.json');
const CALENDAR_SOURCES_PATH = path.join(DATA_ROOT, 'calendar-sources.json');
const CALENDAR_CACHE_PATH = path.join(DATA_ROOT, 'cache', 'calendar-events.json');
const BRIEF_SEEN_PATH = path.join(DATA_ROOT, 'cache', 'brief-seen.json');
const BRIEF_LIVE_PATH = path.join(DATA_ROOT, 'cache', 'brief-live.json');
const BRIEF_READINGS_PATH = path.join(DATA_ROOT, 'cache', 'brief-readings.json');
const PLACES_PATH = path.join(DATA_ROOT, 'cache', 'places.json');
const TRAVEL_TIME_DEBUG_PATH = path.join(DATA_ROOT, 'cache', 'travel-time-debug.json');
const GEOCODE_CACHE_PATH = path.join(DATA_ROOT, 'cache', 'geocode.json');
const ROUTING_CACHE_PATH = path.join(DATA_ROOT, 'cache', 'routing.json');
const DISPLAY_STATUS_PATH = path.join(DATA_ROOT, 'cache', 'display-status.json');
const CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];
const GOOGLE_AUTH_STATES = createExpiringStore({ ttlMs: 10 * 60000 });
const GOOGLE_AUTH_TICKETS = createExpiringStore({ ttlMs: 60000 });
const ALLOWED_ORIGINS = (process.env.MIRRORIAL_ALLOWED_ORIGINS || '').split(',').map((entry) => entry.trim()).filter(Boolean);
let accessToken = null;
const getAccessToken = () => {
  if (!accessToken) {
    accessToken = loadOrCreateAccessToken({ dataRoot: DATA_ROOT });
  }
  return accessToken;
};

const DEFAULT_CALENDAR_SOURCE_STORE = {
  sources: [],
};

const PUBLIC_API_PATHS = [
  '/auth/google/callback', // protected by the one-time OAuth `state`
  '/auth/google/start', // protected by a one-time ticket issued by the authenticated /auth/google/init
  '/security/status', // lets the remote UI decide whether to show the login screen
];
const expensiveLimiter = createRateLimiter({ windowMs: 60000, max: 60 });
const systemCommandLimiter = createRateLimiter({ windowMs: 60000, max: 5 });
const limitExpensive = rateLimitMiddleware(expensiveLimiter);
const limitSystemCommands = rateLimitMiddleware(systemCommandLimiter);

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors(buildCorsOptions({ extraOrigins: ALLOWED_ORIGINS })));
app.use(morgan('dev'));
app.use(bodyParser.json({ limit: '2mb' }));
app.use('/api', createAuthMiddleware({
  getToken: getAccessToken,
  publicPaths: PUBLIC_API_PATHS,
  trustLocal: process.env.MIRRORIAL_TRUST_LOCAL !== 'false',
}));
app.use(express.static(PUBLIC_UI_PATH));

app.get('/api/security/status', (req, res) => {
  res.json({
    authenticated: Boolean(req.auth?.authenticated),
    method: req.auth?.method || null,
    authRequired: !req.auth?.authenticated,
  });
});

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
    throw new PublicError(error.message);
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
    throw new PublicError(whyNoStates(error.response?.status), 503);
  }
  if (!Array.isArray(states)) {
    throw new PublicError(whyNoStates(200), 503);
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

const ensureRuntimePaths = async () => {
  await fs.ensureDir(DATA_ROOT);
  await fs.ensureDir(path.dirname(SECRETS_PATH));
  await fs.ensureDir(path.dirname(HOUSEHOLD_PATH));
  await fs.ensureDir(path.dirname(GOOGLE_ACCOUNT_PATH));
  await fs.ensureDir(path.dirname(CALENDAR_SOURCES_PATH));
  await fs.ensureDir(path.dirname(CALENDAR_CACHE_PATH));
  await fs.ensureDir(path.dirname(GEOCODE_CACHE_PATH));
  await fs.ensureDir(path.dirname(ROUTING_CACHE_PATH));
  await fs.ensureDir(path.dirname(DISPLAY_STATUS_PATH));
};

const ensureConfig = async () => {
  if (!await fs.pathExists(CONFIG_PATH)) {
    const example = path.join(__dirname, '../configs/config.json.example');
    await fs.copy(example, CONFIG_PATH);
  }
};

const readJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return clone(fallbackValue);
  }
  return fs.readJson(targetPath);
};

const readRuntimeJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return clone(fallbackValue);
  }

  try {
    return await fs.readJson(targetPath);
  } catch (error) {
    const backupPath = `${targetPath}.corrupt-${Date.now()}`;
    await fs.move(targetPath, backupPath, { overwrite: true }).catch(() => {});
    console.error(`Runtime JSON cache was corrupt and has been reset: ${targetPath} (${error.message})`);
    return clone(fallbackValue);
  }
};

const writeJsonAtomic = async (targetPath, payload, options = {}) => {
  await ensureRuntimePaths();
  await fs.ensureDir(path.dirname(targetPath));
  await writeJsonFileAtomic(targetPath, payload, { spaces: options.spaces ?? 2, mode: options.mode });
};

const readRoutingCache = async () => {
  const cache = await readRuntimeJsonIfExists(ROUTING_CACHE_PATH, { entries: {} });
  return {
    entries: cache.entries && typeof cache.entries === 'object' ? cache.entries : {},
  };
};

const writeRoutingCache = async (cache) => {
  await writeJsonAtomic(ROUTING_CACHE_PATH, cache, { spaces: 2 });
};

const readDisplayStatus = async () => readRuntimeJsonIfExists(DISPLAY_STATUS_PATH, {
  width: null,
  height: null,
  devicePixelRatio: null,
  updatedAt: null,
});

const readTravelTimeDebug = async () => readRuntimeJsonIfExists(TRAVEL_TIME_DEBUG_PATH, {
  updatedAt: null,
  items: [],
  config: {},
});

const writeTravelTimeDebug = async (payload) => {
  await writeJsonAtomic(TRAVEL_TIME_DEBUG_PATH, payload, { spaces: 2 });
};

const writeDisplayStatus = async (status) => {
  await writeJsonAtomic(DISPLAY_STATUS_PATH, status, { spaces: 2 });
};

const decodeJwtPayload = (token) => {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch (error) {
    return null;
  }
};

const inferGoogleEmailFromTokens = (tokens = {}) => {
  const payload = decodeJwtPayload(tokens.id_token);
  return typeof payload?.email === 'string' ? payload.email : '';
};

const inferGoogleEmailFromCalendars = (calendars = []) => {
  const primaryCalendar = calendars.find((calendar) => calendar.primary && typeof calendar.id === 'string' && calendar.id.includes('@'));
  if (primaryCalendar) {
    return primaryCalendar.id;
  }

  const fallbackCalendar = calendars.find((calendar) => typeof calendar.id === 'string' && calendar.id.includes('@'));
  return fallbackCalendar?.id || '';
};

const formatGoogleAuthError = (error) => {
  const responseData = error?.response?.data;
  if (error?.code === 'GOOGLE_RECONNECT_REQUIRED') {
    return error.message;
  }
  if (responseData?.error === 'invalid_grant') {
    return 'Google Calendar authorization expired or was revoked. Reconnect Google Calendar.';
  }
  if (typeof responseData?.error_description === 'string' && responseData.error_description.trim()) {
    return responseData.error_description.trim();
  }
  if (typeof responseData?.error?.message === 'string' && responseData.error.message.trim()) {
    return responseData.error.message.trim();
  }
  if (typeof responseData?.error === 'string' && responseData.error.trim()) {
    return responseData.error.trim();
  }
  if (typeof error?.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  return 'Google authentication failed.';
};

const getGoogleRefreshTokenExpiresAt = (account = null) => {
  const seconds = Number(account?.tokens?.refresh_token_expires_in);
  const connectedAt = new Date(account?.connectedAt || 0).getTime();
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(connectedAt) || connectedAt <= 0) {
    return null;
  }

  return new Date(connectedAt + (seconds * 1000)).toISOString();
};

const getGoogleAccessTokenExpiresAt = (account = null) => {
  const expiryDate = Number(account?.tokens?.expiry_date);
  if (!Number.isFinite(expiryDate) || expiryDate <= 0) {
    return null;
  }

  return new Date(expiryDate).toISOString();
};

const buildGoogleTokenStatus = (account = null, now = Date.now()) => {
  const tokens = account?.tokens || {};
  const refreshTokenExpiresAt = getGoogleRefreshTokenExpiresAt(account);
  const accessTokenExpiresAt = getGoogleAccessTokenExpiresAt(account);
  const refreshTokenExpired = Boolean(refreshTokenExpiresAt && new Date(refreshTokenExpiresAt).getTime() <= now);
  const accessTokenExpired = Boolean(accessTokenExpiresAt && new Date(accessTokenExpiresAt).getTime() <= now);
  const hasRefreshToken = Boolean(tokens.refresh_token);
  const hasAccessToken = Boolean(tokens.access_token);
  const hasUsableAccessToken = hasAccessToken && !accessTokenExpired;
  const needsReconnect = refreshTokenExpired || (!hasRefreshToken && !hasUsableAccessToken);

  return {
    hasRefreshToken,
    hasAccessToken,
    accessTokenExpiresAt,
    refreshTokenExpiresAt,
    refreshTokenExpired,
    needsReconnect,
    statusReason: needsReconnect
      ? (refreshTokenExpired ? 'refresh_token_expired' : 'missing_refresh_token')
      : 'ready',
  };
};

const assertGoogleTokenUsable = (account) => {
  const tokenStatus = buildGoogleTokenStatus(account);
  if (!tokenStatus.needsReconnect) {
    return tokenStatus;
  }

  const error = new Error(tokenStatus.statusReason === 'refresh_token_expired'
    ? 'Google Calendar authorization expired. Reconnect Google Calendar.'
    : 'Google Calendar authorization is incomplete. Reconnect Google Calendar.');
  error.code = 'GOOGLE_RECONNECT_REQUIRED';
  error.tokenStatus = tokenStatus;
  throw error;
};

const readConfig = async () => {
  await ensureConfig();
  const rawConfig = await fs.readJson(CONFIG_PATH);
  return normalizeConfig(rawConfig);
};

const readGeocodeCache = async () => {
  const cache = await readRuntimeJsonIfExists(GEOCODE_CACHE_PATH, { entries: {} });
  return {
    entries: cache.entries && typeof cache.entries === 'object' ? cache.entries : {},
  };
};

const writeGeocodeCache = async (cache) => {
  await writeJsonAtomic(GEOCODE_CACHE_PATH, cache, { spaces: 2, mode: 0o600 });
};

const readHousehold = async () => normalizeHousehold(await readJsonIfExists(HOUSEHOLD_PATH, {}));

const readSecrets = async () => {
  const secrets = await readJsonIfExists(SECRETS_PATH, {});
  const section = (name) => (secrets?.[name] && typeof secrets[name] === 'object' ? secrets[name] : {});
  return {
    google: section('google'),
    llm: section('llm'),
    transport: section('transport'),
    routing: section('routing'),
    calendarSources: section('calendarSources'),
  };
};

const writeSecrets = async (secrets) => {
  await ensureRuntimePaths();
  await writeJsonFileAtomic(SECRETS_PATH, secrets, { spaces: 2, mode: 0o600 });
  await fs.chmod(SECRETS_PATH, 0o600).catch(() => {});
};

// One change of config.json at a time: a settings page that is being saved must not undo an answer that is being saved.
//   change  (stored config) -> the new one
const configInTurn = createQueue();
const saveConfig = (change) => configInTurn(async () => {
  const [storedSecrets, previousConfig] = await Promise.all([readSecrets(), readConfig()]);
  const nextConfig = validateConfigForSave(normalizeConfig(change(clone(previousConfig))));
  // Stored keys/tokens only stay valid for the endpoint they were entered for.
  const currentSecrets = bindSecretsToEndpoints({ previousConfig, nextConfig, secrets: storedSecrets });
  restoreHomeAssistantToken(nextConfig, previousConfig, sameUrlOrigin);
  const { config, secrets } = extractSecretsFromConfig(nextConfig, currentSecrets);
  await writeSecrets(secrets);
  await writeJsonFileAtomic(CONFIG_PATH, config, { spaces: 2, mode: 0o600 });
  await fs.chmod(CONFIG_PATH, 0o600).catch(() => {});
  return sanitizeConfigForClient(config, secrets);
});

const withSelectedCalendars = (config, selectedCalendarIds) => ({
  ...config, services: { ...config.services, google: { ...config.services.google, selectedCalendarIds } },
});

// What a settings page does not know stays as it is: the rules of the brief, which have their own routes and can change while
// the page is open, and the festive days, when the page is still open from before the update.
const withStoredParts = (config, { festive, services: { context: { eventHintRules, rules } } }) => ({
  festive, ...config, services: { ...config?.services, context: { ...config?.services?.context, eventHintRules, rules } },
});

const readCalendarSources = async () => {
  const raw = await readJsonIfExists(CALENDAR_SOURCES_PATH, DEFAULT_CALENDAR_SOURCE_STORE);
  const sources = Array.isArray(raw.sources) ? raw.sources : [];
  return {
    sources: sources.map((source, index) => normalizeCalendarSource(source, index)),
  };
};

const readCalendarSourcesForClient = async () => {
  const [sources, secrets, calendarCache] = await Promise.all([
    readCalendarSources(),
    readSecrets(),
    loadCalendarCache(),
  ]);
  return attachCalendarSourceStatuses(sanitizeCalendarSourcesForClient(sources, secrets), calendarCache);
};

const saveCalendarSources = async (rawSources) => {
  const currentSecrets = await readSecrets();
  const sourceList = Array.isArray(rawSources?.sources) ? rawSources.sources : [];
  const normalizedSources = sourceList.map((source, index) => normalizeCalendarSource(source, index));
  // Validate on save only; reading stored sources must never throw and block the sync loop.
  normalizedSources.forEach((source) => {
    if (!source.url) {
      return;
    }
    try {
      assertSafeOutboundUrl(source.url.replace(/^webcal:\/\//i, 'https://'), `Calendar URL "${source.name || source.url}"`);
    } catch (error) {
      throw new PublicError(error.message);
    }
  });
  const nextSecrets = clone(currentSecrets);
  nextSecrets.calendarSources = nextSecrets.calendarSources || {};

  normalizedSources.forEach((source) => {
    const incomingPassword = typeof sourceList.find((entry) => `${entry?.id || ''}` === source.id)?.password === 'string'
      ? sourceList.find((entry) => `${entry?.id || ''}` === source.id).password.trim()
      : '';
    if (!nextSecrets.calendarSources[source.id]) {
      nextSecrets.calendarSources[source.id] = {};
    }
    if (incomingPassword) {
      nextSecrets.calendarSources[source.id].password = incomingPassword;
    }
  });

  const knownIds = new Set(normalizedSources.map((source) => source.id));
  Object.keys(nextSecrets.calendarSources || {}).forEach((sourceId) => {
    if (!knownIds.has(sourceId)) {
      delete nextSecrets.calendarSources[sourceId];
    }
  });

  await writeSecrets(nextSecrets);
  await ensureRuntimePaths();
  await writeJsonFileAtomic(CALENDAR_SOURCES_PATH, { sources: normalizedSources }, { spaces: 2, mode: 0o600 });
  await fs.chmod(CALENDAR_SOURCES_PATH, 0o600).catch(() => {});

  return sanitizeCalendarSourcesForClient({ sources: normalizedSources }, nextSecrets);
};

const normalizeAddressKey = (value) => value.toString().trim().toLowerCase();

const geocodeWithOpenMeteo = async (trimmedAddress) => {
  const response = await axios.get('https://geocoding-api.open-meteo.com/v1/search', {
    params: {
      name: trimmedAddress,
      count: 1,
      language: 'en',
      format: 'json',
    },
    timeout: 8000,
  });

  const place = response.data?.results?.[0];
  if (!place) {
    return { provider: 'open-meteo', location: null, error: 'no_result' };
  }

  return {
    provider: 'open-meteo',
    location: {
      label: [place.name, place.admin1, place.country].filter(Boolean).join(', '),
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone || 'UTC',
      country: place.country || '',
      name: place.name || '',
      admin1: place.admin1 || '',
      resolvedAt: new Date().toISOString(),
    },
    error: null,
  };
};

const geocodeWithOpenRouteService = async (trimmedAddress, routingConfig = {}, routingSecrets = {}) => {
  if (routingConfig.provider !== 'openrouteservice' || !routingSecrets.apiKey) {
    return { provider: 'openrouteservice', location: null, error: 'not_configured' };
  }

  const baseUrl = (routingConfig.baseUrl || 'https://api.openrouteservice.org').replace(/\/$/, '');
  const response = await axios.get(`${baseUrl}/geocode/search`, {
    params: {
      text: trimmedAddress,
      size: 1,
    },
    headers: {
      Authorization: routingSecrets.apiKey,
    },
    timeout: 15000,
  });

  const feature = response.data?.features?.[0];
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return { provider: 'openrouteservice', location: null, error: 'no_result' };
  }

  const properties = feature.properties || {};
  return {
    provider: 'openrouteservice',
    location: {
      label: properties.label || properties.name || trimmedAddress,
      latitude: Number(coordinates[1]),
      longitude: Number(coordinates[0]),
      timezone: properties.timezone || 'UTC',
      country: properties.country || '',
      name: properties.name || '',
      admin1: properties.region || properties.localadmin || '',
      resolvedAt: new Date().toISOString(),
    },
    error: null,
  };
};

const geocodeAddressDetailed = async (address, geocodeCache, options = {}) => {
  const trimmedAddress = address.trim();
  if (!trimmedAddress) {
    return {
      location: null,
      provider: 'none',
      error: 'empty_address',
      fromCache: false,
      attempts: [],
    };
  }

  const cacheKey = normalizeAddressKey(trimmedAddress);
  if (geocodeCache.entries[cacheKey]) {
    return {
      location: geocodeCache.entries[cacheKey],
      provider: 'cache',
      error: null,
      fromCache: true,
      attempts: [],
    };
  }

  const attempts = [];

  try {
    if (options.preferRoutingGeocoder) {
      try {
        const orsResult = await geocodeWithOpenRouteService(trimmedAddress, options.routingConfig, options.routingSecrets);
        attempts.push({ provider: orsResult.provider, error: orsResult.error });
        if (orsResult.location) {
          geocodeCache.entries[cacheKey] = orsResult.location;
          return {
            location: orsResult.location,
            provider: orsResult.provider,
            error: null,
            fromCache: false,
            attempts,
          };
        }
      } catch (error) {
        attempts.push({ provider: 'openrouteservice', error: error.response?.data?.error?.message || error.message || 'request_failed' });
      }
    }

    try {
      const openMeteoResult = await geocodeWithOpenMeteo(trimmedAddress);
      attempts.push({ provider: openMeteoResult.provider, error: openMeteoResult.error });
      if (openMeteoResult.location) {
        geocodeCache.entries[cacheKey] = openMeteoResult.location;
        return {
          location: openMeteoResult.location,
          provider: openMeteoResult.provider,
          error: null,
          fromCache: false,
          attempts,
        };
      }
    } catch (error) {
      attempts.push({ provider: 'open-meteo', error: error.response?.data?.reason || error.message || 'request_failed' });
    }

    geocodeCache.entries[cacheKey] = null;
    return {
      location: null,
      provider: attempts[0]?.provider || 'unknown',
      error: attempts.map((attempt) => `${attempt.provider}:${attempt.error}`).join(', ') || 'no_result',
      fromCache: false,
      attempts,
    };
  } catch (error) {
    return {
      location: null,
      provider: 'unknown',
      error: error.message || 'request_failed',
      fromCache: false,
      attempts,
    };
  }
};

const geocodeAddress = async (address, geocodeCache, options = {}) => {
  const result = await geocodeAddressDetailed(address, geocodeCache, options);
  return result.location;
};

const resolveStoredPlace = async (place, geocodeCache, options = {}) => {
  const nextPlace = {
    label: place?.label || '',
    address: place?.address || '',
    location: place?.location || null,
  };

  if (!nextPlace.address.trim()) {
    nextPlace.location = null;
    return nextPlace;
  }

  // The first hit is not better than the one that the user picked from a list.
  if (nextPlace.location?.picked && nextPlace.location.address === nextPlace.address) {
    return nextPlace;
  }

  const resolvedLocation = await geocodeAddress(nextPlace.address, geocodeCache, options);
  nextPlace.location = resolvedLocation
    ? {
      ...resolvedLocation,
      address: nextPlace.address,
    }
    : (nextPlace.location && nextPlace.location.address === nextPlace.address ? nextPlace.location : null);

  return nextPlace;
};

const writeHousehold = async (household) => {
  await writeJsonFileAtomic(HOUSEHOLD_PATH, household, { spaces: 2, mode: 0o600 });
  await fs.chmod(HOUSEHOLD_PATH, 0o600).catch(() => {});
  return household;
};

// One change of household.json at a time, for the same reason as with config.json.
const householdInTurn = createQueue();
const changeHousehold = (change) => householdInTurn(async () => writeHousehold(normalizeHousehold(change(await readHousehold()))));

const saveHousehold = (rawHousehold) => householdInTurn(async () => {
  const household = updateHousehold(await readHousehold(), rawHousehold);
  const geocodeCache = await readGeocodeCache();

  household.home = await resolveStoredPlace(household.home, geocodeCache);
  household.members = await Promise.all(household.members.map(async (member) => ({
    ...member,
    places: {
      work: await resolveStoredPlace(member.places?.work || {}, geocodeCache),
      school: await resolveStoredPlace(member.places?.school || {}, geocodeCache),
    },
  })));
  household.savedPlaces = await Promise.all(household.savedPlaces.map(async (place) => {
    const resolvedPlace = await resolveStoredPlace({
      label: place.name || '',
      address: place.address || '',
      location: place.location || null,
    }, geocodeCache);

    return {
      ...place,
      name: place.name || resolvedPlace.label || '',
      address: resolvedPlace.address || '',
      location: resolvedPlace.location || null,
    };
  }));

  await ensureRuntimePaths();
  await writeGeocodeCache(geocodeCache);
  return writeHousehold(household);
});

const getGoogleSettings = async (req = null) => {
  const [config, secrets] = await Promise.all([readConfig(), readSecrets()]);
  const derivedRedirectUri = req ? `${req.protocol}://${req.get('host')}/api/auth/google/callback` : '';
  const settings = {
    clientId: process.env.GOOGLE_CLIENT_ID || config.services.google.clientId || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || secrets.google.clientSecret || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI || config.services.google.redirectUri || derivedRedirectUri,
  };

  return { config, secrets, settings };
};

const createGoogleClient = (settings) => new OAuth2Client(settings.clientId, settings.clientSecret, settings.redirectUri);

const getStoredGoogleAccount = async () => readJsonIfExists(GOOGLE_ACCOUNT_PATH, null);

const writeGoogleAccount = async (account) => {
  await ensureRuntimePaths();
  await writeJsonFileAtomic(GOOGLE_ACCOUNT_PATH, account, { spaces: 2, mode: 0o600 });
  await fs.chmod(GOOGLE_ACCOUNT_PATH, 0o600).catch(() => {});
};

const deleteGoogleAccount = async () => {
  await fs.remove(GOOGLE_ACCOUNT_PATH);
};

const withGoogleClient = async () => {
  const [{ settings }, account] = await Promise.all([getGoogleSettings(), getStoredGoogleAccount()]);

  if (!account || !settings.clientId || !settings.clientSecret || !settings.redirectUri) {
    return null;
  }

  assertGoogleTokenUsable(account);

  const client = createGoogleClient(settings);
  client.setCredentials(account.tokens || {});
  client.on('tokens', (tokens) => {
    const mergedTokens = {
      ...(account.tokens || {}),
      ...(tokens || {}),
    };
    if (!tokens.refresh_token && account.tokens?.refresh_token) {
      mergedTokens.refresh_token = account.tokens.refresh_token;
    }
    void writeGoogleAccount({
      ...account,
      tokenUpdatedAt: new Date().toISOString(),
      tokens: mergedTokens,
    }).catch((error) => {
      console.error('Failed to persist refreshed Google token:', error.message);
    });
  });
  return { client, account };
};

const googleRequest = async (client, url, params = {}) => {
  const response = await client.request({ url, params });
  return response.data;
};

const summarizeCalendar = (calendar) => ({
  id: calendar.id,
  summary: calendar.summary,
  primary: Boolean(calendar.primary),
  backgroundColor: calendar.backgroundColor,
  foregroundColor: calendar.foregroundColor,
  accessRole: calendar.accessRole,
});

const normalizeEvent = (event, calendar) => {
  const startValue = event.start?.dateTime || event.start?.date;
  const endValue = event.end?.dateTime || event.end?.date || startValue;

  return {
    id: event.id,
    status: event.status,
    title: titleOf(event.summary || ''),
    description: event.description || '',
    location: event.location || '',
    start: startValue,
    end: endValue,
    isAllDay: !event.start?.dateTime,
    htmlLink: event.htmlLink || '',
    calendarId: calendar.id,
    calendarSummary: calendar.summary,
    calendarColor: calendar.backgroundColor || '',
    calendarTextColor: calendar.foregroundColor || '',
    isRecurring: Boolean(event.recurringEventId || event.recurringEventId === ''),
    recurringEventId: event.recurringEventId || '',
    attendees: Array.isArray(event.attendees) ? event.attendees.map((attendee) => attendee.email).filter(Boolean) : [],
    // Google reports the calendar owner's own answer on the attendee entry flagged `self`.
    declined: Array.isArray(event.attendees)
      && event.attendees.some((attendee) => attendee?.self === true && attendee?.responseStatus === 'declined'),
  };
};

const fetchGoogleCalendarEvents = async ({
  client,
  calendar,
  timeMin,
  timeMax,
}) => {
  const events = [];
  let pageToken = null;

  do {
    const payload = await googleRequest(
      client,
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events`,
      {
        timeMin,
        timeMax,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 2500,
        pageToken: pageToken || undefined,
      },
    );

    events.push(...((payload.items || []).map((event) => normalizeEvent(event, calendar))));
    pageToken = payload.nextPageToken || null;
  } while (pageToken);

  return events;
};

const DEFAULT_CALENDAR_CACHE = {
  syncedAt: null,
  connectedEmail: '',
  calendars: [],
  selectedCalendarIds: [],
  events: [],
  sources: [],
};

const buildGoogleCalendarErrorSource = (error) => ({
  id: 'google',
  type: 'google',
  name: 'Google Calendar',
  status: 'error',
  error: formatGoogleAuthError(error),
  reconnectRequired: error?.code === 'GOOGLE_RECONNECT_REQUIRED'
    || error?.response?.data?.error === 'invalid_grant',
});

const fetchGoogleCalendarBundle = async () => {
  const [clientInfo, config] = await Promise.all([withGoogleClient(), readConfig()]);
  if (!clientInfo) {
    return null;
  }

  const { client, account } = clientInfo;
  const calendarList = await googleRequest(client, 'https://www.googleapis.com/calendar/v3/users/me/calendarList');
  const calendars = Array.isArray(calendarList.items) ? calendarList.items.map(summarizeCalendar) : [];

  let selectedCalendarIds = Array.isArray(config.services.google.selectedCalendarIds)
    ? config.services.google.selectedCalendarIds.filter(Boolean)
    : [];

  if (selectedCalendarIds.length === 0) {
    const primaryCalendar = calendars.find((calendar) => calendar.primary) || calendars[0];
    selectedCalendarIds = primaryCalendar ? [primaryCalendar.id] : [];
    await saveConfig((stored) => withSelectedCalendars(stored, selectedCalendarIds));
  }

  const { timeMin, timeMax } = windowFor(config.services.context);
  const selectedCalendars = calendars.filter((calendar) => selectedCalendarIds.includes(calendar.id));
  const eventBuckets = await Promise.all(selectedCalendars.map((calendar) => fetchGoogleCalendarEvents({
    client,
    calendar,
    timeMin,
    timeMax,
  })));

  return {
    connectedEmail: account.email || '',
    calendars,
    selectedCalendarIds,
    events: eventBuckets.flat().sort((left, right) => new Date(left.start) - new Date(right.start)),
    source: {
      id: 'google',
      type: 'google',
      name: 'Google Calendar',
      status: 'ready',
    },
  };
};

const hasResolvedLocation = (place) => place?.location?.latitude !== undefined && place?.location?.longitude !== undefined;

const degreesToRadians = (value) => value * (Math.PI / 180);

const calculateDistanceKm = (origin, destination) => {
  if (!origin || !destination) {
    return null;
  }

  const earthRadiusKm = 6371;
  const latDelta = degreesToRadians(destination.latitude - origin.latitude);
  const lonDelta = degreesToRadians(destination.longitude - origin.longitude);
  const lat1 = degreesToRadians(origin.latitude);
  const lat2 = degreesToRadians(destination.latitude);
  const a = Math.sin(latDelta / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(lonDelta / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c);
};

const buildRoutingCacheKey = ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  provider,
  profile,
  mode,
}) => {
  const originToken = origin
    ? `${origin.latitude}:${origin.longitude}`
    : `addr:${normalizeAddressKey(originPlace?.address || '')}`;
  const destinationToken = destination
    ? `${destination.latitude}:${destination.longitude}`
    : `addr:${normalizeAddressKey(destinationPlace?.address || '')}`;

  return [
    provider || 'estimated',
    profile || 'driving-car',
    mode || 'car',
    originToken,
    destinationToken,
  ].join(':');
};

const inferRoutingProfile = (mode = 'auto') => {
  if (mode === 'bike') {
    return 'cycling-regular';
  }
  if (mode === 'walk') {
    return 'foot-walking';
  }
  return 'driving-car';
};

const estimateRouteFallback = (origin, destination, mode = 'auto') => {
  const distanceKm = calculateDistanceKm(origin, destination);
  if (distanceKm === null) {
    return null;
  }

  const averageSpeedKmH = mode === 'walk'
    ? 5
    : mode === 'bike'
      ? 16
      : mode === 'train'
        ? 55
        : 38;
  const durationMinutes = Math.max(5, Math.round((distanceKm / averageSpeedKmH) * 60));

  return {
    source: 'estimated',
    profile: inferRoutingProfile(mode),
    distanceKm,
    durationMinutes,
    summary: `About ${durationMinutes} min from home`,
  };
};

const fetchOpenRouteServiceEstimate = async (origin, destination, routingConfig, routingSecrets) => {
  const baseUrl = (routingConfig.baseUrl || 'https://api.openrouteservice.org').replace(/\/$/, '');
  const profile = routingConfig.profile || 'driving-car';
  const response = await axios.post(`${baseUrl}/v2/directions/${encodeURIComponent(profile)}/geojson`, {
    coordinates: [
      [origin.longitude, origin.latitude],
      [destination.longitude, destination.latitude],
    ],
  }, {
    headers: {
      Authorization: routingSecrets.apiKey,
      'content-type': 'application/json',
    },
    timeout: 15000,
  });

  const segment = response.data?.features?.[0]?.properties?.segments?.[0];
  const summary = response.data?.features?.[0]?.properties?.summary;
  const durationSeconds = segment?.duration || summary?.duration;
  const distanceMeters = segment?.distance || summary?.distance;
  if (!durationSeconds || !distanceMeters) {
    return null;
  }

  const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const distanceKm = Math.round(distanceMeters / 1000);
  return {
    source: 'openrouteservice',
    profile,
    distanceKm,
    durationMinutes,
    summary: `About ${durationMinutes} min from home`,
    trafficSeverity: 'neutral',
    trafficDelayMinutes: null,
  };
};

const parseGoogleDurationSeconds = (value) => {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const match = value.match(/^(-?\d+(?:\.\d+)?)s$/);
  if (!match) {
    return null;
  }
  return Number(match[1]);
};

const mapGoogleTravelMode = (mode = 'car') => {
  switch (normalizeTravelMode(mode)) {
    case 'bike':
      return 'BICYCLE';
    case 'walk':
      return 'WALK';
    case 'public_transport':
      return 'TRANSIT';
    default:
      return 'DRIVE';
  }
};

const buildTrafficSeverity = (delayMinutes, durationMinutes) => {
  if (!Number.isFinite(delayMinutes) || delayMinutes <= 1) {
    return 'green';
  }
  if (delayMinutes <= 6 || delayMinutes <= Math.max(3, Math.round((durationMinutes || 0) * 0.15))) {
    return 'orange';
  }
  return 'red';
};

const buildGoogleTransitLineDetail = (transit = {}) => {
  const line = transit.transitLine || {};
  const rawLabel = [line.nameShort, line.name, transit.headsign, line.agencies?.[0]?.name]
    .map((value) => value?.toString().trim())
    .find(Boolean);
  const vehicleType = line.vehicle?.type?.toString().trim() || '';

  if (!rawLabel && !vehicleType) {
    return null;
  }

  return {
    vehicleType,
    label: rawLabel || '',
  };
};

const extractGoogleTransitLineDetails = (route) => {
  const steps = route?.legs?.[0]?.steps;
  if (!Array.isArray(steps)) {
    return [];
  }

  const details = steps
    .map((step) => {
      const transit = step?.transitDetails;
      if (!transit) {
        return null;
      }
      return buildGoogleTransitLineDetail(transit);
    })
    .filter(Boolean);

  const seen = new Set();
  const unique = [];
  for (const detail of details) {
    const key = `${detail.vehicleType}:${detail.label}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(detail);
    if (unique.length >= 3) {
      break;
    }
  }
  return unique;
};

const buildGoogleWaypoint = (location, place) => {
  if (location?.latitude !== undefined && location?.longitude !== undefined) {
    return {
      location: {
        latLng: {
          latitude: location.latitude,
          longitude: location.longitude,
        },
      },
    };
  }

  if (place?.address) {
    return {
      address: place.address,
    };
  }

  return null;
};

const fetchGoogleRoutesEstimate = async ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  routingSecrets,
  mode = 'car',
}) => {
  const travelMode = mapGoogleTravelMode(mode);
  const originWaypoint = buildGoogleWaypoint(origin, originPlace);
  const destinationWaypoint = buildGoogleWaypoint(destination, destinationPlace);
  if (!originWaypoint || !destinationWaypoint) {
    return null;
  }
  const body = {
    origin: originWaypoint,
    destination: destinationWaypoint,
    travelMode,
    units: 'METRIC',
    languageCode: 'en-GB',
    regionCode: 'de',
    departureTime: new Date().toISOString(),
  };

  if (travelMode === 'DRIVE') {
    body.routingPreference = 'TRAFFIC_AWARE_OPTIMAL';
  }

  const response = await axios.post('https://routes.googleapis.com/directions/v2:computeRoutes', body, {
    headers: {
      'X-Goog-Api-Key': routingSecrets.googleRoutesApiKey,
      'X-Goog-FieldMask': 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.legs.steps.transitDetails',
      'content-type': 'application/json',
    },
    timeout: 15000,
  });

  const route = response.data?.routes?.[0];
  if (!route) {
    return null;
  }

  const durationSeconds = parseGoogleDurationSeconds(route.duration);
  const staticDurationSeconds = parseGoogleDurationSeconds(route.staticDuration);
  const distanceMeters = route.distanceMeters;
  if (!durationSeconds || !distanceMeters) {
    return null;
  }

  const durationMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const distanceKm = Math.round(distanceMeters / 1000);
  const staticMinutes = Number.isFinite(staticDurationSeconds) ? Math.max(1, Math.round(staticDurationSeconds / 60)) : null;
  const delayMinutes = staticMinutes !== null ? Math.max(0, durationMinutes - staticMinutes) : null;
  const trafficSeverity = travelMode === 'DRIVE'
    ? buildTrafficSeverity(delayMinutes, durationMinutes)
    : 'neutral';

  const summary = travelMode === 'TRANSIT'
    ? `About ${durationMinutes} min by public transport`
    : (travelMode === 'DRIVE'
      ? (delayMinutes && delayMinutes > 0
        ? `About ${durationMinutes} min with traffic`
        : `About ${durationMinutes} min`)
      : `About ${durationMinutes} min`);

  return {
    source: 'google_routes',
    profile: travelMode,
    distanceKm,
    durationMinutes,
    staticDurationMinutes: staticMinutes,
    trafficDelayMinutes: delayMinutes,
    trafficSeverity,
    summary,
    lineDetails: travelMode === 'TRANSIT'
      ? extractGoogleTransitLineDetails(route)
          .map((detail) => detail.label)
          .filter(Boolean)
      : [],
    lineDetailsDetailed: travelMode === 'TRANSIT' ? extractGoogleTransitLineDetails(route) : [],
  };
};

const resolveRoutingProviderForMode = (routingConfig, routingSecrets, mode = 'car') => {
  const normalizedMode = normalizeTravelMode(mode);
  const googleEnabled = routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey);

  if (googleEnabled && (normalizedMode === 'car' || normalizedMode === 'public_transport' || routingConfig.googleRoutesForAllModes === true)) {
    return 'google_routes';
  }

  if (routingConfig.enabled && routingConfig.provider === 'openrouteservice' && normalizedMode !== 'public_transport' && Boolean(routingSecrets.apiKey)) {
    return 'openrouteservice';
  }

  return 'estimated';
};

const getRouteEstimate = async ({
  origin,
  destination,
  originPlace = null,
  destinationPlace = null,
  routingConfig,
  routingSecrets,
  routingCache,
  mode = 'auto',
}) => {
  if ((!origin && !originPlace?.address) || (!destination && !destinationPlace?.address)) {
    return null;
  }

  const effectiveProvider = resolveRoutingProviderForMode(routingConfig, routingSecrets, mode);
  const profile = effectiveProvider === 'google_routes'
    ? mapGoogleTravelMode(mode)
    : (routingConfig.enabled ? (routingConfig.profile || inferRoutingProfile(mode)) : inferRoutingProfile(mode));
  const cacheKey = buildRoutingCacheKey({
    origin,
    destination,
    originPlace,
    destinationPlace,
    provider: effectiveProvider,
    profile,
    mode: normalizeTravelMode(mode),
  });
  const refreshMinutes = Number(routingConfig.refreshMinutes) || 30;
  const cachedEntry = routingCache.entries?.[cacheKey];
  const isFresh = cachedEntry?.fetchedAt
    && (Date.now() - new Date(cachedEntry.fetchedAt).getTime()) < (refreshMinutes * 60000);

  if (isFresh && cachedEntry?.route) {
    return {
      ...cachedEntry.route,
      fetchedAt: cachedEntry.route?.fetchedAt || cachedEntry.fetchedAt,
    };
  }

  let route = null;
  try {
    if (effectiveProvider === 'google_routes') {
      route = await fetchGoogleRoutesEstimate({
        origin,
        destination,
        originPlace,
        destinationPlace,
        routingSecrets,
        mode,
      });
    } else if (effectiveProvider === 'openrouteservice') {
      route = await fetchOpenRouteServiceEstimate(origin, destination, routingConfig, routingSecrets);
    }
  } catch (error) {
    route = null;
  }

  if (!route && normalizeTravelMode(mode) !== 'public_transport') {
    route = estimateRouteFallback(origin, destination, mode);
  }

  if (route) {
    const fetchedAt = new Date().toISOString();
    const routeWithMeta = {
      ...route,
      fetchedAt,
    };
    routingCache.entries[cacheKey] = {
      fetchedAt,
      route: routeWithMeta,
    };
    return routeWithMeta;
  }

  return route;
};

const resolveTravelAnchorPlace = async ({ referenceType, referenceId, label, address, household, config, geocodeCache, routingConfig, routingSecrets }) => {
  const resolveOptions = {
    preferRoutingGeocoder: true,
    routingConfig,
    routingSecrets,
  };

  const withDebug = async (place) => {
    const resolvedPlace = await resolveStoredPlace(place || {}, geocodeCache, resolveOptions);
    const geocodeDebug = await geocodeAddressDetailed(resolvedPlace.address || '', geocodeCache, resolveOptions);
    return {
      place: resolvedPlace,
      debug: {
        provider: geocodeDebug.provider,
        error: geocodeDebug.error,
        fromCache: geocodeDebug.fromCache,
        attempts: geocodeDebug.attempts,
      },
    };
  };

  if (referenceType === 'home' && household?.home) {
    return withDebug(household.home);
  }

  if (referenceType === 'member_work') {
    const member = (household?.members || []).find((entry) => entry.id === referenceId);
    return withDebug(member?.places?.work || null);
  }

  if (referenceType === 'member_school') {
    const member = (household?.members || []).find((entry) => entry.id === referenceId);
    return withDebug(member?.places?.school || null);
  }

  if (referenceType === 'saved_place') {
    return withDebug((household?.savedPlaces || []).find((entry) => entry.id === referenceId) || null);
  }

  if (referenceType === 'home_airport') {
    return withDebug({ label: config.services?.travel?.homeAirport || 'Home airport', address: config.services?.travel?.homeAirport || '' });
  }

  if (referenceType === 'closest_train_station') {
    return withDebug({ label: config.services?.travel?.closestTrainStation || 'Train station', address: config.services?.travel?.closestTrainStation || '' });
  }

  if (referenceType === 'closest_bus_station') {
    return withDebug({ label: config.services?.travel?.closestBusStation || 'Bus station', address: config.services?.travel?.closestBusStation || '' });
  }

  if (referenceType === 'closest_tube_station') {
    return withDebug({ label: config.services?.travel?.closestTubeStation || 'Tube station', address: config.services?.travel?.closestTubeStation || '' });
  }

  if (referenceType === 'custom') {
    return withDebug({ label: label || '', address: address || '' });
  }

  return { place: null, debug: null };
};

const normalizeTravelMode = (value = '') => {
  switch (`${value}`.trim().toLowerCase()) {
    case 'car':
      return 'car';
    case 'bike':
    case 'cycling':
      return 'bike';
    case 'walk':
    case 'walking':
      return 'walk';
    case 'public_transport':
    case 'transit':
    case 'train':
      return 'public_transport';
    default:
      return 'car';
  }
};

const buildTravelTimeSeverity = ({ minutes, mode }) => {
  const normalizedMode = normalizeTravelMode(mode);
  const greenMax = normalizedMode === 'walk' ? 20 : 30;
  const orangeMax = normalizedMode === 'walk' ? 40 : 60;
  if (minutes <= greenMax) return 'green';
  if (minutes <= orangeMax) return 'orange';
  return 'red';
};

const buildTravelLineDetails = (route, mode) => {
  if (normalizeTravelMode(mode) !== 'public_transport') {
    return [];
  }
  return Array.isArray(route?.lineDetails) ? route.lineDetails : [];
};

const buildTravelLineDetailsDetailed = (route, mode) => {
  if (normalizeTravelMode(mode) !== 'public_transport') {
    return [];
  }
  return Array.isArray(route?.lineDetailsDetailed)
    ? route.lineDetailsDetailed
        .map((entry) => ({
          vehicleType: entry?.vehicleType?.toString() || '',
          label: entry?.label?.toString() || '',
        }))
        .filter((entry) => entry.vehicleType || entry.label)
    : [];
};

const supportsTransitRouting = (routingConfig = {}, routingSecrets = {}) => (
  routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey)
);

const supportsTrafficAwareDriving = (routingConfig = {}, routingSecrets = {}) => (
  routingConfig.googleRoutesEnabled === true && Boolean(routingSecrets.googleRoutesApiKey)
);

const describeTravelAnchorRequirement = (referenceType, config) => {
  switch (referenceType) {
    case 'home':
      return 'Set a household home address with a resolved location.';
    case 'home_airport':
      return 'Fill Home Airport in the Travel integration.';
    case 'closest_train_station':
      return 'Fill Closest Train Station in the Travel integration.';
    case 'closest_bus_station':
      return 'Fill Closest Bus Station in the Travel integration.';
    case 'closest_tube_station':
      return 'Fill Closest Tube Station in the Travel integration.';
    case 'member_work':
      return 'Set the household member work place with a valid address.';
    case 'member_school':
      return 'Set the household member school place with a valid address.';
    case 'saved_place':
      return 'Choose a saved place that has a valid address.';
    case 'custom':
      return 'Enter a destination or origin address that can be geocoded.';
    default:
      return config === 'origin'
        ? 'Complete the route origin settings.'
        : 'Complete the route destination settings.';
  }
};

const buildTravelLocationIssueSummary = ({ item, origin, destination, config }) => {
  const missingParts = [];

  if (!hasResolvedLocation(origin)) {
    missingParts.push(`Origin missing. ${describeTravelAnchorRequirement(item.originType || 'home', config)}`);
  }

  if (!hasResolvedLocation(destination)) {
    missingParts.push(`Destination missing. ${describeTravelAnchorRequirement(item.destinationType || 'custom', config)}`);
  }

  return missingParts.join(' ');
};

const summarizePlaceForDebug = (place) => ({
  label: place?.label || '',
  address: place?.address || '',
  hasLocation: hasResolvedLocation(place),
  location: hasResolvedLocation(place)
    ? {
      latitude: place.location.latitude,
      longitude: place.location.longitude,
      timezone: place.location.timezone || '',
      resolvedLabel: place.location.label || '',
    }
    : null,
});

const computeTravelTimeItems = async ({ items = [] }) => {
  const [config, secrets, household, geocodeCache, routingCache] = await Promise.all([
    readConfig(),
    readSecrets(),
    readHousehold(),
    readGeocodeCache(),
    readRoutingCache(),
  ]);
  const routingConfig = config.services.routing || {};
  const routingSecrets = secrets.routing || {};

  const results = [];
  const debugItems = [];
  let latestRouteFetchedAt = null;
  for (const item of items) {
    if (!item || item.enabled === false) {
      continue;
    }

    const debugItem = {
      id: item.id || `travel_item_${results.length + 1}`,
      label: item.label || item.destinationLabel || 'Route',
      input: {
        originType: item.originType || 'home',
        originReferenceId: item.originReferenceId || '',
        originLabel: item.originLabel || '',
        originAddress: item.originAddress || '',
        destinationType: item.destinationType || 'custom',
        destinationReferenceId: item.destinationReferenceId || '',
        destinationLabel: item.destinationLabel || '',
        destinationAddress: item.destinationAddress || '',
        mode: normalizeTravelMode(item.mode),
      },
      origin: null,
      destination: null,
      status: 'pending',
      summary: '',
      route: null,
    };

    const origin = await resolveTravelAnchorPlace({
      referenceType: item.originType || 'home',
      referenceId: item.originReferenceId || '',
      label: item.originLabel || '',
      address: item.originAddress || '',
      household,
      config,
      geocodeCache,
      routingConfig,
      routingSecrets,
    });
    const resolvedOrigin = origin?.place || null;
    debugItem.origin = {
      ...summarizePlaceForDebug(resolvedOrigin),
      geocode: origin?.debug || null,
    };
    const destination = await resolveTravelAnchorPlace({
      referenceType: item.destinationType || 'custom',
      referenceId: item.destinationReferenceId || '',
      label: item.destinationLabel || '',
      address: item.destinationAddress || '',
      household,
      config,
      geocodeCache,
      routingConfig,
      routingSecrets,
    });
    const resolvedDestination = destination?.place || null;
    debugItem.destination = {
      ...summarizePlaceForDebug(resolvedDestination),
      geocode: destination?.debug || null,
    };

    const mode = normalizeTravelMode(item.mode);
    const effectiveProvider = resolveRoutingProviderForMode(routingConfig, routingSecrets, mode);
    const providerCanRouteFromAddress = effectiveProvider === 'google_routes';
    const hasUsableOrigin = hasResolvedLocation(resolvedOrigin) || (providerCanRouteFromAddress && Boolean(resolvedOrigin?.address));
    const hasUsableDestination = hasResolvedLocation(resolvedDestination) || (providerCanRouteFromAddress && Boolean(resolvedDestination?.address));

    if (!hasUsableOrigin || !hasUsableDestination) {
      const summary = buildTravelLocationIssueSummary({ item, origin: resolvedOrigin, destination: resolvedDestination, config });
      results.push({
        id: item.id || `travel_item_${results.length + 1}`,
        label: item.label || item.destinationLabel || 'Route',
        mode: normalizeTravelMode(item.mode),
        status: 'missing_location',
        summary,
        severity: 'orange',
        trafficSeverity: 'neutral',
        trafficDelayMinutes: null,
        lineDetails: [],
        lineDetailsDetailed: [],
      });
      debugItems.push({
        ...debugItem,
        status: 'missing_location',
        summary,
      });
      continue;
    }

    if (mode === 'public_transport' && !supportsTransitRouting(routingConfig, routingSecrets)) {
      const summary = 'Public transport routing is not supported with the current provider. Use a transit-capable provider such as Google Routes.';
      results.push({
        id: item.id || `travel_item_${results.length + 1}`,
        label: item.label || resolvedDestination.label || resolvedDestination.location?.label || 'Route',
        originLabel: resolvedOrigin.label || resolvedOrigin.location?.label || 'Origin',
        destinationLabel: resolvedDestination.label || resolvedDestination.location?.label || 'Destination',
        mode,
        status: 'unsupported_provider',
        summary,
        durationMinutes: null,
        distanceKm: null,
        severity: 'orange',
        trafficSeverity: 'neutral',
        trafficDelayMinutes: null,
        lineDetails: [],
        lineDetailsDetailed: [],
      });
      debugItems.push({
        ...debugItem,
        status: 'unsupported_provider',
        summary,
        route: null,
      });
      continue;
    }

    const route = await getRouteEstimate({
      origin: hasResolvedLocation(resolvedOrigin) ? resolvedOrigin.location : null,
      destination: hasResolvedLocation(resolvedDestination) ? resolvedDestination.location : null,
      originPlace: resolvedOrigin,
      destinationPlace: resolvedDestination,
      routingConfig,
      routingSecrets,
      routingCache,
      mode,
    });
    const minutes = Number(route?.durationMinutes) || 0;
    const summary = route?.summary || 'No travel estimate available.';
    if (route?.fetchedAt && (!latestRouteFetchedAt || new Date(route.fetchedAt).getTime() > new Date(latestRouteFetchedAt).getTime())) {
      latestRouteFetchedAt = route.fetchedAt;
    }
    results.push({
      id: item.id || `travel_item_${results.length + 1}`,
      label: item.label || resolvedDestination.label || resolvedDestination.location?.label || 'Route',
      originLabel: resolvedOrigin.label || resolvedOrigin.location?.label || 'Origin',
      destinationLabel: resolvedDestination.label || resolvedDestination.location?.label || 'Destination',
      mode,
      status: route?.source === 'estimated' ? 'estimated' : 'live',
      summary,
      durationMinutes: minutes,
      distanceKm: route?.distanceKm || null,
      severity: buildTravelTimeSeverity({ minutes, mode }),
      trafficSeverity: route?.trafficSeverity || 'neutral',
      trafficDelayMinutes: route?.trafficDelayMinutes ?? null,
      lineDetails: buildTravelLineDetails(route, mode),
      lineDetailsDetailed: buildTravelLineDetailsDetailed(route, mode),
      fetchedAt: route?.fetchedAt || null,
    });
    debugItems.push({
      ...debugItem,
      status: route?.source === 'estimated' ? 'estimated' : 'live',
      summary,
        route: route
          ? {
            source: route.source || '',
            profile: route.profile || '',
            durationMinutes: route.durationMinutes || null,
            distanceKm: route.distanceKm || null,
            trafficSeverity: route.trafficSeverity || 'neutral',
            trafficDelayMinutes: route.trafficDelayMinutes ?? null,
            lineDetails: Array.isArray(route.lineDetails) ? route.lineDetails : [],
            lineDetailsDetailed: Array.isArray(route.lineDetailsDetailed) ? route.lineDetailsDetailed : [],
            fetchedAt: route.fetchedAt || null,
          }
          : null,
    });
  }

  await writeGeocodeCache(geocodeCache);
  await writeRoutingCache(routingCache);
  await writeTravelTimeDebug({
    updatedAt: new Date().toISOString(),
    config: {
      travelEnabled: config.services?.travel?.enabled !== false,
      routingProvider: routingConfig.provider || 'none',
      routingBaseUrl: routingConfig.baseUrl || 'https://api.openrouteservice.org',
      routingProfile: routingConfig.profile || 'driving-car',
      routingApiKeyConfigured: Boolean(routingSecrets.apiKey),
      googleRoutesEnabled: routingConfig.googleRoutesEnabled === true,
      googleRoutesForAllModes: routingConfig.googleRoutesForAllModes === true,
      googleRoutesApiKeyConfigured: Boolean(routingSecrets.googleRoutesApiKey),
      supportsTransitRouting: supportsTransitRouting(routingConfig, routingSecrets),
      supportsTrafficAwareDriving: supportsTrafficAwareDriving(routingConfig, routingSecrets),
    },
    items: debugItems,
  });
  return {
    updatedAt: latestRouteFetchedAt,
    items: results,
  };
};

// ---- Calendar sync ------------------------------------------------------------------------------------------
const runCalendarSync = async () => {
  const [config, secrets, sourceStore] = await Promise.all([
    readConfig(),
    readSecrets(),
    readCalendarSources(),
  ]);
  const previousCalendarCache = await loadCalendarCache();
  let googleBundle = null;
  let googleSource = null;
  try {
    googleBundle = await fetchGoogleCalendarBundle();
    googleSource = googleBundle?.source || null;
  } catch (error) {
    googleSource = buildGoogleCalendarErrorSource(error);
    console.error('Google calendar sync failed:', formatGoogleAuthError(error));
  }
  const { timeMin, timeMax } = windowFor(config.services.context);
  // A source that fails keeps the events it delivered last time (marked stale, for 48 h) instead of
  // contributing nothing: one timeout used to be enough to wipe a calendar from the brief.
  const externalBundles = (await Promise.all((sourceStore.sources || []).map((source) => fetchCalendarSourceBundle({
    source,
    secrets,
    timeMin,
    timeMax,
  })))).map((bundle) => keepPreviousOnError({ bundle, previous: previousCalendarCache }));
  const googleResult = googleSource
    ? keepPreviousOnError({
      bundle: googleBundle || { calendars: [], events: [], source: googleSource },
      previous: previousCalendarCache,
    })
    : null;

  const calendarCache = {
    syncedAt: new Date().toISOString(),
    connectedEmail: googleBundle?.connectedEmail || previousCalendarCache.connectedEmail || '',
    calendars: [
      ...(googleResult?.calendars || []),
      ...externalBundles.flatMap((bundle) => bundle.calendars || []),
    ],
    selectedCalendarIds: googleBundle?.selectedCalendarIds || config.services.google.selectedCalendarIds || [],
    events: [
      ...(googleResult?.events || []),
      ...externalBundles.flatMap((bundle) => bundle.events || []),
    ].sort((left, right) => new Date(left.start) - new Date(right.start)),
    sources: [
      ...(googleResult ? [googleResult.source] : []),
      ...externalBundles.map((bundle) => bundle.source),
    ],
  };

  await writeJsonAtomic(CALENDAR_CACHE_PATH, calendarCache, { spaces: 2 });
  // Also when nothing changed: an entry has moved when two reads agree.
  await briefService.build('sync');

  return calendarCache;
};

// Syncs never overlap either: a request during a sync joins one follow-up sync.
const calendarSyncRunner = createCoalescedRunner(runCalendarSync, {
  onError: (error) => console.error('Calendar sync failed:', error.message),
});
const syncCalendarData = () => calendarSyncRunner.request();

// What is no event or no source in the cache is left out: the next sync writes everything again.
const loadCalendarCache = async () => {
  const stored = await readRuntimeJsonIfExists(CALENDAR_CACHE_PATH, {});
  const listOf = (part) => (Array.isArray(stored?.[part]) ? stored[part].filter(isObject) : []);
  return { ...DEFAULT_CALENDAR_CACHE, ...stored, calendars: listOf('calendars'), events: listOf('events'), sources: listOf('sources') };
};

const briefService = createBriefService({
  paths: { seen: BRIEF_SEEN_PATH, live: BRIEF_LIVE_PATH, places: PLACES_PATH, readings: BRIEF_READINGS_PATH },
  loadCalendar: loadCalendarCache,
  loadConfig: readConfig,
  loadHousehold: readHousehold,
  loadSecrets: readSecrets,
  changeConfig: saveConfig,
  changeHousehold,
});

const escapeHtml = (value) => `${value ?? ''}`
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// JSON that is safe inside an inline <script>: "<" can never close the tag, U+2028/2029 cannot break the literal.
const serializeForInlineScript = (value) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029');

const buildAuthPopupHtml = ({ success, payload, targetOrigin = '' }) => `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Mirrorial Google Auth</title>
    <style>
      body { font-family: Arial, sans-serif; background: #0f172a; color: #e2e8f0; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
      .card { max-width: 420px; padding: 24px; border-radius: 16px; background: #111827; box-shadow: 0 20px 45px rgba(15, 23, 42, 0.45); }
      h1 { margin: 0 0 12px; font-size: 20px; }
      p { margin: 0; line-height: 1.5; color: #cbd5e1; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${success ? 'Google account connected' : 'Google connection failed'}</h1>
      <p>${success ? 'You can close this window now.' : escapeHtml(payload?.error)}</p>
    </div>
    <script>
      // Only report back to the origin that started the flow. Without a known origin nothing is posted.
      var targetOrigin = ${serializeForInlineScript(targetOrigin || '')};
      if (window.opener && targetOrigin) {
        window.opener.postMessage(${serializeForInlineScript({
          type: 'mirrorial-google-auth',
          success,
          payload,
        })}, targetOrigin);
      }
      window.setTimeout(function () { window.close(); }, 350);
    </script>
  </body>
</html>`;

const detectSystemCapabilities = async () => {
  const platform = process.platform;
  const isLinux = platform === 'linux';
  const isMac = platform === 'darwin';
  const systemctlAvailable = isLinux
    ? (await fs.pathExists('/bin/systemctl') || await fs.pathExists('/usr/bin/systemctl'))
    : false;
  const isPi = isLinux && await fs.pathExists('/sys/firmware/devicetree/base/model')
    ? /raspberry pi/i.test((await fs.readFile('/sys/firmware/devicetree/base/model', 'utf8')).replace(/\0/g, ''))
    : false;

  return {
    platform,
    isLinux,
    isMac,
    isPi,
    systemctlAvailable,
    canRestartDisplay: Boolean(isLinux && systemctlAvailable),
    canReboot: Boolean(isLinux && systemctlAvailable && isPi),
    commandBackend: isLinux && systemctlAvailable ? 'systemd' : 'unsupported',
  };
};

const startPowerManager = () => {
  setInterval(async () => {
    try {
      const config = await readConfig();
      const power = config.system.power;

      if (!power?.autoShutdownEnabled || !power.autoShutdownTime) {
        return;
      }

      const now = new Date();
      const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (currentTime === power.autoShutdownTime) {
        exec('sudo shutdown -h now');
      }
    } catch (error) {
      console.error('Power manager error:', error.message);
    }
  }, 60000);
};

// Calendars are fetched on their own schedule (default 15 minutes, 5-180 allowed).
const DEFAULT_CALENDAR_SYNC_MINUTES = 15;
const resolveCalendarSyncMinutes = (contextConfig = {}) => {
  const minutes = Number(contextConfig?.calendarSyncMinutes);
  return Number.isFinite(minutes) && minutes > 0 ? Math.min(180, Math.max(5, Math.round(minutes))) : DEFAULT_CALENDAR_SYNC_MINUTES;
};

const startCalendarSyncLoop = () => {
  const runSync = async () => {
    try {
      const [config, cache] = await Promise.all([
        readConfig(),
        loadCalendarCache(),
      ]);
      const lastSyncedAt = cache?.syncedAt ? new Date(cache.syncedAt).getTime() : 0;
      const shouldSync = !lastSyncedAt || (Date.now() - lastSyncedAt) >= (resolveCalendarSyncMinutes(config.services.context) * 60000);
      if (!shouldSync) {
        return;
      }
      await syncCalendarData();
    } catch (error) {
      console.error('Calendar sync failed:', error.message);
    }
  };

  runSync();
  setInterval(runSync, 60 * 1000);
};

app.get('/api/config', async (req, res) => {
  try {
    const [config, secrets] = await Promise.all([readConfig(), readSecrets()]);
    res.json(sanitizeConfigForClient(config, secrets));
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read config', details: safeDetails(error) });
  }
});

app.post('/api/config', async (req, res) => {
  try {
    const publicConfig = await saveConfig((stored) => withStoredTileChoices(withStoredParts(req.body, stored), stored));
    await briefService.build('settings');
    res.json({ success: true, config: publicConfig });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to save config', details: safeDetails(error) });
  }
});

// Shows a festive mode on the mirror at once, for two minutes, on any day. The display sees that the file changed.
app.post('/api/festive/try-out', limitExpensive, async (req, res) => {
  const { mode, look } = req.body ?? {};
  if (!TRY_OUT_MODES.includes(mode)) {
    return res.status(400).json({ error: `mode must be one of: ${TRY_OUT_MODES.join(', ')}.` });
  }
  if (look !== undefined && !LOOKS.includes(look)) {
    return res.status(400).json({ error: `look must be one of: ${LOOKS.join(', ')}.` });
  }
  try {
    const { festive } = await saveConfig((stored) => withTryOut(stored, { mode, look }, Date.now()));
    return res.json({ success: true, until: festive.tryOut.until });
  } catch (error) {
    return res.status(statusFor(error)).json({ error: 'Failed to show it on the mirror', details: safeDetails(error) });
  }
});

app.get('/api/household', async (req, res) => {
  try {
    const household = await readHousehold();
    res.json(household);
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read household settings', details: safeDetails(error) });
  }
});

app.post('/api/household', async (req, res) => {
  try {
    const household = await saveHousehold(req.body);
    await briefService.build('household');
    res.json({ success: true, household });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to save household settings', details: safeDetails(error) });
  }
});

app.get('/api/system/capabilities', async (req, res) => {
  try {
    res.json(await detectSystemCapabilities());
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to detect system capabilities', details: safeDetails(error) });
  }
});

app.post('/api/system/:command', limitSystemCommands, async (req, res) => {
  const { command } = req.params;
  const capabilities = await detectSystemCapabilities();
  let shellCmd = '';

  switch (command) {
    case 'reboot':
      if (!capabilities.canReboot) {
        return res.status(400).json({ error: 'Reboot is not supported on this device.', capabilities });
      }
      shellCmd = 'sudo reboot';
      break;
    case 'shutdown':
      if (!capabilities.canReboot) {
        return res.status(400).json({ error: 'Shutdown is not supported on this device.', capabilities });
      }
      shellCmd = 'sudo shutdown -h now';
      break;
    case 'restart-display':
      if (!capabilities.canRestartDisplay) {
        return res.status(400).json({ error: 'Display restart is not supported on this device.', capabilities });
      }
      shellCmd = 'sudo systemctl restart mirror-display';
      break;
    default:
      return res.status(400).json({ error: 'Invalid command' });
  }

  exec(shellCmd, (error) => {
    if (error) {
      return res.status(statusFor(error)).json({ error: 'Command execution failed', details: safeDetails(error) });
    }
    return res.json({ success: true, message: `Command ${command} triggered` });
  });
});

// Authenticated step: a browser popup cannot send an Authorization header, so the remote UI first asks
// for a one-time ticket (valid 60 s) and opens the popup with it. The access token never appears in a URL.
const resolveRequestOrigin = (req) => {
  const headerOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  return getUrlOrigin(headerOrigin) || `${req.protocol}://${req.get('host')}`;
};

app.post('/api/auth/google/init', (req, res) => {
  // The popup reports back to the origin that started the flow, never to '*'.
  const ticket = GOOGLE_AUTH_TICKETS.issue({ origin: resolveRequestOrigin(req) });
  res.json({ ticket, startPath: `/api/auth/google/start?ticket=${ticket}` });
});

app.get('/api/auth/google/start', async (req, res) => {
  let popupOrigin = '';
  try {
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    const ticketData = GOOGLE_AUTH_TICKETS.take(ticket);
    if (!req.auth?.authenticated && !ticketData) {
      return res.status(401).send(buildAuthPopupHtml({
        success: false,
        payload: { error: 'This sign-in link expired. Start the Google connection again from the Mirrorial remote UI.' },
      }));
    }
    popupOrigin = ticketData?.origin || resolveRequestOrigin(req);

    const { settings } = await getGoogleSettings(req);
    if (!settings.clientId || !settings.clientSecret || !settings.redirectUri) {
      return res.status(400).send(buildAuthPopupHtml({
        targetOrigin: popupOrigin,
        success: false,
        payload: {
          error: 'Google OAuth is not configured yet. Save client ID, client secret, and redirect URI first.',
        },
      }));
    }

    const state = GOOGLE_AUTH_STATES.issue({ origin: popupOrigin });

    const client = createGoogleClient(settings);
    const url = client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: CALENDAR_SCOPES,
      state,
    });

    return res.redirect(url);
  } catch (error) {
    return res.status(500).send(buildAuthPopupHtml({
      targetOrigin: popupOrigin,
      success: false,
      payload: { error: safeDetails(error) },
    }));
  }
});

app.get('/api/auth/google/callback', async (req, res) => {
  let popupOrigin = '';
  try {
    const { code, state } = req.query;
    // `take` makes the state single-use and enforces the 10 minute expiry.
    const stateData = typeof state === 'string' ? GOOGLE_AUTH_STATES.take(state) : null;
    if (!code || !stateData) {
      return res.status(400).send(buildAuthPopupHtml({
        targetOrigin: popupOrigin,
        success: false,
        payload: { error: 'Google auth callback is missing a valid state or code. Start the connection again.' },
      }));
    }
    popupOrigin = stateData.origin || '';
    const { settings } = await getGoogleSettings(req);
    const client = createGoogleClient(settings);
    const tokenResponse = await client.getToken(code);
    client.setCredentials(tokenResponse.tokens);

    const existingAccount = await getStoredGoogleAccount();
    const mergedTokens = {
      ...(existingAccount?.tokens || {}),
      ...(tokenResponse.tokens || {}),
    };
    const initialEmail = inferGoogleEmailFromTokens(mergedTokens);

    await writeGoogleAccount({
      email: initialEmail,
      connectedAt: new Date().toISOString(),
      scopes: CALENDAR_SCOPES,
      tokens: mergedTokens,
    });

    const calendarCache = await syncCalendarData();
    const email = initialEmail || inferGoogleEmailFromCalendars(calendarCache?.calendars || []);

    if (email && email !== initialEmail) {
      await writeGoogleAccount({
        email,
        connectedAt: new Date().toISOString(),
        scopes: CALENDAR_SCOPES,
        tokens: mergedTokens,
      });
    }

    return res.send(buildAuthPopupHtml({
      targetOrigin: popupOrigin,
      success: true,
      payload: { email },
    }));
  } catch (error) {
    return res.status(500).send(buildAuthPopupHtml({
      targetOrigin: popupOrigin,
      success: false,
      payload: { error: formatGoogleAuthError(error) },
    }));
  }
});

app.get('/api/auth/google/status', async (req, res) => {
  try {
    const [{ config, secrets }, account, calendarCache] = await Promise.all([
      getGoogleSettings(req),
      getStoredGoogleAccount(),
      loadCalendarCache(),
    ]);
    const tokenStatus = buildGoogleTokenStatus(account);

    res.json({
      connected: Boolean(account?.tokens && !tokenStatus.needsReconnect),
      email: account?.email || '',
      clientConfigured: Boolean(config.services.google.clientId && secrets.google?.clientSecret),
      redirectUri: config.services.google.redirectUri || `${req.protocol}://${req.get('host')}/api/auth/google/callback`,
      selectedCalendarIds: calendarCache.selectedCalendarIds || config.services.google.selectedCalendarIds,
      lastSyncedAt: calendarCache.syncedAt,
      tokenStatus,
      needsReconnect: tokenStatus.needsReconnect,
      statusReason: tokenStatus.statusReason,
    });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read Google auth status', details: safeDetails(error) });
  }
});

app.post('/api/auth/google/disconnect', async (req, res) => {
  try {
    await deleteGoogleAccount();
    await syncCalendarData();
    res.json({ success: true });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to disconnect Google account', details: safeDetails(error) });
  }
});

app.get('/api/google/calendars', async (req, res) => {
  try {
    const cache = await syncCalendarData();
    if (!cache) {
      return res.status(404).json({ error: 'Google account is not connected.' });
    }
    const googleSource = (cache.sources || []).find((source) => source?.id === 'google');
    if (googleSource?.status === 'error') {
      return res.status(401).json({
        error: 'Google Calendar sync failed',
        details: googleSource.error,
        reconnectRequired: googleSource.reconnectRequired === true,
      });
    }
    return res.json({
      calendars: (cache.calendars || []).filter((calendar) => !calendar.sourceId),
      selectedCalendarIds: cache.selectedCalendarIds,
      lastSyncedAt: cache.syncedAt,
    });
  } catch (error) {
    return res.status(statusFor(error)).json({ error: 'Failed to fetch calendars', details: safeDetails(error) });
  }
});

app.get('/api/calendars', limitExpensive, async (req, res) => {
  try {
    const cache = await syncCalendarData();
    res.json({
      calendars: (cache?.calendars || []).map((calendar) => ({ ...calendar, looksLikeWork: looksLikeWork(calendar.summary) })),
      selectedCalendarIds: cache?.selectedCalendarIds || [],
      sources: cache?.sources || [],
      lastSyncedAt: cache?.syncedAt || null,
    });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to fetch calendars', details: safeDetails(error) });
  }
});

// "Test this link": fetches one source without saving it and reports what was found.
// Always answers 200 with { ok } so the UI can show a friendly message instead of a failed request.
const testCalendarSourceLimiter = createRateLimiter({ windowMs: 60000, max: 12 });
app.post('/api/calendar-sources/test', rateLimitMiddleware(testCalendarSourceLimiter), async (req, res) => {
  const incoming = req.body?.source && typeof req.body.source === 'object' ? req.body.source : {};
  const source = normalizeCalendarSource({ ...incoming, enabled: true }, 0);

  if (!source.url) {
    return res.json({ ok: false, error: 'Paste a calendar link first.' });
  }

  try {
    // An empty password field means "keep the saved one" for an already stored source.
    const storedSecrets = incoming.id ? (await readSecrets()).calendarSources?.[incoming.id] : null;
    const typedPassword = typeof incoming.password === 'string' ? incoming.password : '';
    const password = typedPassword || storedSecrets?.password || '';

    const now = new Date();
    const timeMin = new Date(now.getTime() - 86400000).toISOString();
    const timeMax = new Date(now.getTime() + (14 * 86400000)).toISOString();
    const payload = source.type === 'caldav'
      ? await fetchCalDavEvents({ source, password, timeMin, timeMax })
      : await fetchIcsEvents({ source, password, timeMin, timeMax });

    const upcoming = payload.events
      .filter((event) => new Date(event.end).getTime() >= now.getTime() && !event.declined)
      .slice(0, 5)
      .map((event) => ({ title: event.title, start: event.start, isAllDay: event.isAllDay }));

    return res.json({
      ok: true,
      name: payload.feedName || payload.calendars?.[0]?.summary || '',
      eventCount: payload.events.length,
      calendarCount: payload.calendars.length,
      upcoming,
    });
  } catch (error) {
    if (error?.expose !== true) {
      console.error('[calendar-test] failed:', error?.message || error);
    }
    return res.json({ ok: false, error: describeFetchError(error) });
  }
});

app.get('/api/calendar-sources', async (req, res) => {
  try {
    res.json(await readCalendarSourcesForClient());
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read calendar sources', details: safeDetails(error) });
  }
});

app.post('/api/calendar-sources', async (req, res) => {
  try {
    const saved = await saveCalendarSources(req.body);
    const cache = await syncCalendarData();
    res.json({
      success: true,
      ...attachCalendarSourceStatuses(saved, cache),
      calendars: cache?.calendars || [],
      lastSyncedAt: cache?.syncedAt || null,
    });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to save calendar sources', details: safeDetails(error) });
  }
});

app.post('/api/google/calendars/select', async (req, res) => {
  try {
    const { selectedCalendarIds } = req.body;
    if (!Array.isArray(selectedCalendarIds)) {
      return res.status(400).json({ error: 'selectedCalendarIds must be an array.' });
    }

    await saveConfig((stored) => withSelectedCalendars(stored, selectedCalendarIds.filter(Boolean)));
    const cache = await syncCalendarData();
    return res.json({
      success: true,
      calendars: cache?.calendars || [],
      selectedCalendarIds: cache?.selectedCalendarIds || [],
    });
  } catch (error) {
    return res.status(statusFor(error)).json({ error: 'Failed to save calendar selection', details: safeDetails(error) });
  }
});

app.get('/api/display/calendar/events', async (req, res) => {
  try {
    const cache = await loadCalendarCache();
    const config = await readConfig();
    const calendarOverrides = config.moduleSettings?.calendar?.calendarColors
      || getAllModules(config).find((module) => module.type === 'calendar')?.config?.calendarColors
      || {};
    res.json({
      syncedAt: cache.syncedAt,
      // Events the owner declined (known from the source's own addresses) are not shown on the mirror either.
      events: cache.events.filter((event) => !event.declined && isShown(event, cache.syncedAt)).map((event) => ({
        ...event,
        calendarColor: calendarOverrides[event.calendarId] || event.calendarColor || '',
      })),
    });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read calendar cache', details: safeDetails(error) });
  }
});

app.post('/api/display/travel-time', limitExpensive, async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const travelSnapshot = await computeTravelTimeItems({ items });
    res.json({
      updatedAt: travelSnapshot.updatedAt,
      items: travelSnapshot.items,
    });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to build travel time items', details: safeDetails(error) });
  }
});

registerBriefRoutes(app, { service: briefService, limitExpensive });

app.get('/api/debug/travel-time', async (req, res) => {
  try {
    const debug = await readTravelTimeDebug();
    res.json(debug);
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read Travel Time debug log', details: safeDetails(error) });
  }
});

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

app.get('/api/display/status', async (req, res) => {
  try {
    const status = await readDisplayStatus();
    res.json(status);
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to read display status', details: safeDetails(error) });
  }
});

app.post('/api/display/status', async (req, res) => {
  try {
    const width = Number(req.body?.width);
    const height = Number(req.body?.height);
    const devicePixelRatio = Number(req.body?.devicePixelRatio);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return res.status(400).json({ error: 'width and height must be positive numbers.' });
    }

    const status = {
      width: Math.round(width),
      height: Math.round(height),
      devicePixelRatio: Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : null,
      updatedAt: new Date().toISOString(),
    };
    await writeDisplayStatus(status);
    return res.json({ success: true, status });
  } catch (error) {
    res.status(statusFor(error)).json({ error: 'Failed to persist display status', details: safeDetails(error) });
  }
});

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
    return res.status(statusFor(error)).json({ error: 'Failed to fetch entities', details: safeDetails(error) });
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
    return res.status(statusFor(error)).json({ error: 'Failed to fetch entities', details: safeDetails(error) });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(PUBLIC_UI_PATH, 'index.html'));
});

// Last resort for errors that happen outside a route's own try/catch, e.g. a request body that is not valid
// JSON or is too large. Express' default page prints the stack trace with absolute file paths.
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) {
    console.error('Unhandled request error:', error?.message || error);
  }
  const messages = { 400: 'The request could not be read.', 413: 'The request is too large.' };
  return res.status(status).json({ error: messages[status] || (status === 500 ? 'Internal error.' : 'The request was refused.') });
});

if (require.main === module) {
  app.listen(PORT, async () => {
    await ensureRuntimePaths();
    await removeOldCacheFiles(path.dirname(CALENDAR_CACHE_PATH));
    await ensureConfig();
    // Create (and log, on first run) the remote access token at startup so the owner can find it.
    getAccessToken();
    console.log(`Remote access token file: ${path.join(DATA_ROOT, 'access-token')}`);
    startPowerManager();
    startCalendarSyncLoop();
    briefService.start();
    console.log(`Mirrorial backend running on port ${PORT}`);
    console.log(`Managing config at ${CONFIG_PATH}`);
    console.log(`Persisting runtime data in ${DATA_ROOT}`);
  });
}

module.exports = {
  app,
  buildGoogleCalendarErrorSource,
  buildGoogleTokenStatus,
  estimateRouteFallback,
  readRuntimeJsonIfExists,
};
