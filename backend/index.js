const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const morgan = require('morgan');
const {
  buildCorsOptions,
  createAuthMiddleware,
  createCodeCheck,
  createPin,
  createRateLimiter,
  deviceKeyOf,
  loadOrCreateAccessToken,
  rateLimitMiddleware,
  securityHeaders,
} = require('./src/security');
const { registerAirRoutes } = require('./src/air/http');
const { registerBriefRoutes } = require('./src/brief/routesHttp');
const { createBriefService } = require('./src/brief/service');
const { registerCalendarRoutes } = require('./src/calendar/http');
const { createDisplayEvents } = require('./src/calendar/onDisplay');
const { createCalendarSources } = require('./src/calendar/sources');
const { createCalendarSync } = require('./src/calendar/sync');
const { registerFestiveRoutes } = require('./src/config/festiveHttp');
const { registerSceneRoutes } = require('./src/config/scenesHttp');
const { createConfigStore } = require('./src/config/store');
const { registerDepartureRoutes } = require('./src/departures/http');
const { registerDisplayRoutes } = require('./src/display/http');
const { createGoogleAccount } = require('./src/google/account');
const { createGoogleCalendars } = require('./src/google/calendars');
const { registerGoogleRoutes } = require('./src/google/http');
const { registerHomeAssistantRoutes } = require('./src/homeAssistant/http');
const { registerLlmRoutes } = require('./src/llm/http');
const { registerPreviewRoutes } = require('./src/preview');
const { registerNoteRoutes } = require('./src/notes/http');
const { createNotes } = require('./src/notes/store');
const { registerPhoneRoutes } = require('./src/phones/http');
const { createPhones } = require('./src/phones/service');
const { isClockSure } = require('./src/runtime/clock');
const { createFiles } = require('./src/runtime/files');
const { removeOldCacheFiles } = require('./src/runtime/oldCacheFiles');
const { readPaths } = require('./src/runtime/paths');
const { createSigns, startedAt } = require('./src/runtime/signs');
const { registerSecurityRoutes } = require('./src/security/http');
const { registerSettingsRoutes } = require('./src/settings/http');
const { carryOver } = require('./src/settings/migrate');
const { createOldCopies } = require('./src/settings/oldCopies');
const { createSettings } = require('./src/settings/store');
const { registerStateRoutes } = require('./src/state/http');
const { registerSystemRoutes } = require('./src/system/http');
const { startPowerManager } = require('./src/system/power');
const { resolveTimeZone } = require('./src/time/zone');
const { createGeocodeCache } = require('./src/travel/geocode');
const { registerTravelRoutes } = require('./src/travel/http');
const { createTravelTimes } = require('./src/travel/items');
const { createUpdates, registerUpdateRoutes } = require('./src/updates/http');
const { refuseChanges } = require('./src/updates/noChanges');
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
let deviceKey = null;
const getDeviceKey = () => {
  if (!deviceKey) {
    deviceKey = deviceKeyOf(getAccessToken());
  }
  return deviceKey;
};

const PUBLIC_API_PATHS = [
  '/auth/google/callback', // protected by the one-time OAuth `state`
  '/auth/google/start', // protected by a one-time ticket issued by the authenticated /auth/google/init
  '/security/status', // lets the remote UI decide whether to show the login screen
  '/security/login', // asks for the PIN or the access code itself
];
const expensiveLimiter = createRateLimiter({ windowMs: 60000, max: 60 });
const limitExpensive = rateLimitMiddleware(expensiveLimiter);
const wrongCodes = createRateLimiter({ windowMs: 5 * 60000, max: 10 });

app.disable('x-powered-by');
app.use(securityHeaders);
app.use(cors(buildCorsOptions({ extraOrigins: ALLOWED_ORIGINS })));
// Only the path: behind the "?" stand things like the address that somebody searches for, and the code of a Google login.
morgan.token('url', ({ originalUrl }) => originalUrl.split('?')[0]);
app.use(morgan('dev'));
app.use(bodyParser.json({ limit: '2mb' }));
app.use('/api', createAuthMiddleware({
  getToken: getAccessToken,
  getDeviceKey,
  publicPaths: PUBLIC_API_PATHS,
  failureLimiter: wrongCodes,
  trustLocal: process.env.MIRRORIAL_TRUST_LOCAL !== 'false',
}));
registerPreviewRoutes(app, { paths });
app.use(express.static(paths.publicUi));

const files = createFiles(paths);
const geocodeCache = createGeocodeCache({ paths, ...files });
// A module of its own kind, because the page uses the same file.
const loadForDisplay = async () => (await import('./src/settings/forDisplay.mjs')).forDisplay;
const settings = createSettings({ paths, ...files, ...geocodeCache, loadForDisplay, carryOver: () => carryOver({ paths }) });
const store = createConfigStore({ settings, loadForDisplay });
const calendarSources = createCalendarSources({ settings });
const googleAccount = createGoogleAccount({ paths, ...files, ...store });
const googleCalendars = createGoogleCalendars({ settings, ...store, ...googleAccount });
const calendarSync = createCalendarSync({
  paths, ...files, ...store, ...calendarSources, ...googleCalendars, onSynced: () => briefService.build('sync'),
});
const displayEvents = createDisplayEvents({ ...store, ...calendarSync });
const travelTimes = createTravelTimes({ paths, ...files, ...store, ...geocodeCache });
const briefService = createBriefService({
  paths: { seen: paths.briefSeen, live: paths.briefLive, places: paths.places, readings: paths.briefReadings },
  loadCalendar: calendarSync.loadCalendarCache,
  loadConfig: store.readConfig,
  loadHousehold: store.readHousehold,
  loadSecrets: store.readSecrets,
  changeConfig: store.changeRules,
  changeHousehold: store.changeHousehold,
  readNewest: settings.readNewest,
  readAir: () => things.readAirOfFamily(),
});

const readTimeZone = async () => resolveTimeZone((await store.readConfig()).system?.timezone);
const isTimeKnown = () => isClockSure(paths.timeSync);
const notes = createNotes({ path: paths.notes, isClockSure: isTimeKnown, timeZone: readTimeZone });
const phones = createPhones({ paths, notes, isClockSure: isTimeKnown, readHousehold: store.readHousehold }); // a second way into the same list

const updates = createUpdates({ paths, isAllowed: async () => (await settings.read()).values.system.system.updates.daily });
app.use('/api', refuseChanges(updates.isChanging)); // before every part, so none has to think of it

// Every part of the API is offered the same things and takes what it needs. So a part that needs one more does not change this file.
const pin = createPin({ paths, ...store });
const things = {
  paths,
  limitExpensive,
  pin,
  checkCode: createCodeCheck({ getToken: getAccessToken, pin, wrongCodes }),
  getDeviceKey,
  signs: createSigns(),
  startedAt,
  briefService,
  settings,
  oldCopies: createOldCopies(paths),
  updates,
  notes,
  phones,
  readTimeZone,
  ...files,
  ...geocodeCache,
  ...store,
  ...calendarSources,
  ...calendarSync,
  ...displayEvents,
  ...googleAccount,
  ...googleCalendars,
  ...travelTimes,
};
[
  registerSecurityRoutes,
  registerSettingsRoutes,
  registerFestiveRoutes,
  registerSceneRoutes,
  registerSystemRoutes,
  registerGoogleRoutes,
  registerCalendarRoutes,
  registerDisplayRoutes, // before the brief: the display asks for its card there
  registerTravelRoutes,
  registerBriefRoutes,
  registerLlmRoutes,
  registerHomeAssistantRoutes,
  registerWeatherRoutes,
  registerAirRoutes, // after the weather, which knows where a place is
  registerDepartureRoutes,
  registerNoteRoutes,
  registerPhoneRoutes,
  registerStateRoutes,
  registerUpdateRoutes,
].forEach((register) => register(app, things));

// A page from before an update that is still open would take the HTML of the new one for an answer.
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

const start = async () => {
  await files.ensureRuntimePaths();
  await removeOldCacheFiles(paths.cache);
  // Carries the settings of an older version over, and puts a damaged file right. Before that nobody may ask for them.
  await settings.start();
  await pin.start();
  app.listen(PORT, () => {
    // Create (and log, on first run) the remote access token at startup so the owner can find it.
    getAccessToken();
    getDeviceKey(); // slow to make, so nobody waits for it later
    console.log(`Remote access token file: ${path.join(paths.dataRoot, 'access-token')}`);
    startPowerManager(store);
    calendarSync.startCalendarSyncLoop();
    briefService.start();
    updates.start();
    phones.start();
    console.log(`Mirrorial backend running on port ${PORT}`);
    console.log(`Managing config at ${paths.config}`);
    console.log(`Persisting runtime data in ${paths.dataRoot}`);
  });
};

if (require.main === module) {
  start().catch((error) => {
    console.error(`The backend stops, because the settings cannot be read: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { app };
