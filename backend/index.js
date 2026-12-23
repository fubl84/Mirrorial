const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const morgan = require('morgan');
const {
  buildCorsOptions,
  createAuthMiddleware,
  createRateLimiter,
  loadOrCreateAccessToken,
  rateLimitMiddleware,
  securityHeaders,
} = require('./src/security');
const { registerBriefRoutes } = require('./src/brief/routesHttp');
const { createBriefService } = require('./src/brief/service');
const { registerCalendarRoutes } = require('./src/calendar/http');
const { createCalendarSources } = require('./src/calendar/sources');
const { createCalendarSync } = require('./src/calendar/sync');
const { registerConfigRoutes } = require('./src/config/http');
const { createConfigStore } = require('./src/config/store');
const { registerDisplayRoutes } = require('./src/display/http');
const { buildGoogleTokenStatus, createGoogleAccount } = require('./src/google/account');
const { buildGoogleCalendarErrorSource, createGoogleCalendars } = require('./src/google/calendars');
const { registerGoogleRoutes } = require('./src/google/http');
const { registerHomeAssistantRoutes } = require('./src/homeAssistant/http');
const { registerLlmRoutes } = require('./src/llm/http');
const { registerPreviewRoutes } = require('./src/preview');
const { createFiles, readRuntimeJsonIfExists } = require('./src/runtime/files');
const { removeOldCacheFiles } = require('./src/runtime/oldCacheFiles');
const { readPaths } = require('./src/runtime/paths');
const { createSigns, startedAt } = require('./src/runtime/signs');
const { registerStateRoutes } = require('./src/state/http');
const { registerSystemRoutes } = require('./src/system/http');
const { startPowerManager } = require('./src/system/power');
const { createGeocodeCache } = require('./src/travel/geocode');
const { registerTravelRoutes } = require('./src/travel/http');
const { createTravelTimes } = require('./src/travel/items');
const { estimateRouteFallback } = require('./src/travel/routes');
const { registerWeatherRoutes } = require('./src/weather/http');

// Puts the parts together. What a part does stands in its own folder under src/.

const app = express();
const PORT = process.env.PORT || 3000;
const ALLOWED_ORIGINS = (process.env.MIRRORIAL_ALLOWED_ORIGINS || '').split(',').map((entry) => entry.trim()).filter(Boolean);
const paths = readPaths();

let accessToken = null;
const getAccessToken = () => {
  if (!accessToken) {
    accessToken = loadOrCreateAccessToken({ dataRoot: paths.dataRoot });
  }
  return accessToken;
};

const PUBLIC_API_PATHS = [
  '/auth/google/callback', // protected by the one-time OAuth `state`
  '/auth/google/start', // protected by a one-time ticket issued by the authenticated /auth/google/init
  '/security/status', // lets the remote UI decide whether to show the login screen
];
const expensiveLimiter = createRateLimiter({ windowMs: 60000, max: 60 });
const limitExpensive = rateLimitMiddleware(expensiveLimiter);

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
registerPreviewRoutes(app, { paths });
app.use(express.static(paths.publicUi));

app.get('/api/security/status', (req, res) => {
  res.json({
    authenticated: Boolean(req.auth?.authenticated),
    method: req.auth?.method || null,
    authRequired: !req.auth?.authenticated,
  });
});

const files = createFiles(paths);
const geocodeCache = createGeocodeCache({ paths, ...files });
const store = createConfigStore({ paths, ...files, ...geocodeCache });
const calendarSources = createCalendarSources({ paths, ...files, ...store });
const googleAccount = createGoogleAccount({ paths, ...files, ...store });
const googleCalendars = createGoogleCalendars({ ...store, ...googleAccount });
const calendarSync = createCalendarSync({
  paths, ...files, ...store, ...calendarSources, ...googleCalendars, onSynced: () => briefService.build('sync'),
});
const travelTimes = createTravelTimes({ paths, ...files, ...store, ...geocodeCache });
const briefService = createBriefService({
  paths: { seen: paths.briefSeen, live: paths.briefLive, places: paths.places, readings: paths.briefReadings },
  loadCalendar: calendarSync.loadCalendarCache,
  loadConfig: store.readConfig,
  loadHousehold: store.readHousehold,
  loadSecrets: store.readSecrets,
  changeConfig: store.saveConfig,
  changeHousehold: store.changeHousehold,
});

// Every part of the API is offered the same things and takes what it needs. So a part that needs one more does not change this file.
const things = {
  paths,
  limitExpensive,
  signs: createSigns(),
  startedAt,
  briefService,
  ...files,
  ...geocodeCache,
  ...store,
  ...calendarSources,
  ...calendarSync,
  ...googleAccount,
  ...googleCalendars,
  ...travelTimes,
};
[
  registerConfigRoutes,
  registerSystemRoutes,
  registerGoogleRoutes,
  registerCalendarRoutes,
  registerDisplayRoutes, // before the brief: the display asks for its card there
  registerTravelRoutes,
  registerBriefRoutes,
  registerLlmRoutes,
  registerHomeAssistantRoutes,
  registerWeatherRoutes,
  registerStateRoutes,
].forEach((register) => register(app, things));

// An old page that is still open would take the HTML of the new one for its settings.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'There is no such address.', code: 'no_such_address' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(paths.publicUi, 'index.html'));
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
  const codes = { 400: 'unreadable', 413: 'too_large', 500: 'failed' };
  return res.status(status).json({ error: messages[status] || (status === 500 ? 'Internal error.' : 'The request was refused.'), code: codes[status] || 'refused' });
});

if (require.main === module) {
  app.listen(PORT, async () => {
    await files.ensureRuntimePaths();
    await removeOldCacheFiles(paths.cache);
    await store.ensureConfig();
    // Create (and log, on first run) the remote access token at startup so the owner can find it.
    getAccessToken();
    console.log(`Remote access token file: ${path.join(paths.dataRoot, 'access-token')}`);
    startPowerManager(store);
    calendarSync.startCalendarSyncLoop();
    briefService.start();
    console.log(`Mirrorial backend running on port ${PORT}`);
    console.log(`Managing config at ${paths.config}`);
    console.log(`Persisting runtime data in ${paths.dataRoot}`);
  });
}

module.exports = {
  app,
  buildGoogleCalendarErrorSource,
  buildGoogleTokenStatus,
  estimateRouteFallback,
  readRuntimeJsonIfExists,
};
