// Reads all calendars, those of Google and those by link, and keeps their entries in one file.

const { buildGoogleCalendarErrorSource } = require('../google/calendars');
const { formatGoogleAuthError } = require('../google/account');
const { createCoalescedRunner } = require('../runtime/coalesce');
const { readRuntimeJsonIfExists } = require('../runtime/files');
const { isObject } = require('../runtime/jsonStore');
const { fetchCalendarSourceBundle } = require('./fetchers');
const { calendarsOfSource, keepPreviousOnError } = require('./merge');
const { windowFor } = require('./window');

const DEFAULT_CALENDAR_CACHE = {
  syncedAt: null,
  connectedEmail: '',
  calendars: [],
  selectedCalendarIds: [],
  events: [],
  sources: [],
};

// Calendars are fetched on their own schedule (default 15 minutes, 5-180 allowed).
const DEFAULT_CALENDAR_SYNC_MINUTES = 15;
const resolveCalendarSyncMinutes = (contextConfig = {}) => {
  const minutes = Number(contextConfig?.calendarSyncMinutes);
  return Number.isFinite(minutes) && minutes > 0 ? Math.min(180, Math.max(5, Math.round(minutes))) : DEFAULT_CALENDAR_SYNC_MINUTES;
};

//   onSynced  () -> Promise, after each read. A sync is over when it is done.
const createCalendarSync = ({ paths, writeJsonAtomic, readConfig, readSecrets, readCalendarSources, fetchGoogleCalendarBundle, onSynced }) => {
  // What is no event or no source in the cache is left out: the next sync writes everything again.
  const loadCalendarCache = async () => {
    // When somebody has put back the files of an older version, the first look at the settings carries over this file too.
    await readConfig();
    const stored = await readRuntimeJsonIfExists(paths.calendarCache, {});
    const listOf = (part) => (Array.isArray(stored?.[part]) ? stored[part].filter(isObject) : []);
    return { ...DEFAULT_CALENDAR_CACHE, ...stored, calendars: listOf('calendars'), events: listOf('events'), sources: listOf('sources') };
  };

  // Somebody has asked, and the read for it has not begun. Or one is on its way. What comes after it, onSynced(), is no reading.
  let isWanted = false;
  let isOnItsWay = false;
  const isReadingCalendars = () => isWanted || isOnItsWay;

  const readAll = async () => {
    const [config, secrets, sourceStore] = await Promise.all([
      readConfig(),
      readSecrets(),
      readCalendarSources(),
    ]);
    const previousCalendarCache = await loadCalendarCache();
    let googleBundle = null;
    let googleSource = null;
    try {
      googleBundle = await fetchGoogleCalendarBundle(previousCalendarCache);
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

    const { selectedCalendarIds: chosen } = googleBundle ?? config.services.google;
    // Without an account nobody can say the names of the calendars that the family has chosen. The page still shows them.
    const googleCalendars = googleResult?.calendars ?? calendarsOfSource(previousCalendarCache.calendars, 'google').filter(({ id }) => chosen.includes(id));

    const calendarCache = {
      syncedAt: new Date().toISOString(),
      connectedEmail: googleBundle?.connectedEmail || previousCalendarCache.connectedEmail || '',
      calendars: [
        ...googleCalendars,
        ...externalBundles.flatMap((bundle) => bundle.calendars || []),
      ],
      selectedCalendarIds: chosen,
      events: [
        ...(googleResult?.events || []),
        ...externalBundles.flatMap((bundle) => bundle.events || []),
      ].sort((left, right) => new Date(left.start) - new Date(right.start)),
      sources: [
        ...(googleResult ? [googleResult.source] : []),
        ...externalBundles.map((bundle) => bundle.source),
      ],
    };

    await writeJsonAtomic(paths.calendarCache, calendarCache, { spaces: 2 });
    return calendarCache;
  };

  const runCalendarSync = async () => {
    isWanted = false;
    isOnItsWay = true;
    const calendarCache = await readAll().finally(() => { isOnItsWay = false; });
    // Also when nothing changed: an entry has moved when two reads agree.
    await onSynced();
    return calendarCache;
  };

  // Syncs never overlap either: a request during a sync joins one follow-up sync.
  const calendarSyncRunner = createCoalescedRunner(runCalendarSync, {
    onError: (error) => console.error('Calendar sync failed:', error.message),
  });
  const syncCalendarData = () => {
    isWanted = true;
    return calendarSyncRunner.request();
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

  return { isReadingCalendars, loadCalendarCache, startCalendarSyncLoop, syncCalendarData };
};

module.exports = { createCalendarSync };
