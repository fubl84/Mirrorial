// All calendars over HTTP, and the list of those by link.

const {
  PublicError, answerWithError, createRateLimiter, rateLimitMiddleware,
} = require('../security');
const { looksLikeWork } = require('../brief/who');
const { isObject } = require('../runtime/jsonStore');
const { attachCalendarSourceStatuses, normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { fetchCalDavEvents, fetchCalendarSourceBundle, fetchIcsEvents } = require('./fetchers');
const { describeFetchError } = require('./subscription');

const DAY = 24 * 3600000;
const LOOKED_AHEAD = 14 * DAY;

const registerCalendarRoutes = (app, {
  addCalendar, isReadingCalendars, limitExpensive, loadCalendarCache, readCalendarSources, readSecrets, saveCalendarSources, syncCalendarData,
}) => {
  const readInBackground = () => syncCalendarData().catch((error) => console.error('Calendar sync failed:', error.message));

  const listOf = ({ calendars, selectedCalendarIds, sources, syncedAt }) => ({
    calendars: calendars.map((calendar) => ({ ...calendar, looksLikeWork: looksLikeWork(calendar.summary) })),
    selectedCalendarIds: selectedCalendarIds || [],
    sources,
    lastSyncedAt: syncedAt || null,
    isReading: isReadingCalendars(),
  });

  const readCalendarSourcesForClient = async () => {
    const [sources, secrets, calendarCache] = await Promise.all([
      readCalendarSources(),
      readSecrets(),
      loadCalendarCache(),
    ]);
    return attachCalendarSourceStatuses(sanitizeCalendarSourcesForClient(sources, secrets), calendarCache);
  };

  // All calendars as they were read the last time. The mirror reads them by itself every few minutes and after a save, so
  // looking at them asks no server.
  app.get('/api/calendars', async (req, res) => {
    try {
      res.json(listOf(await loadCalendarCache()));
    } catch (error) {
      answerWithError(res, 'Failed to fetch calendars', error);
    }
  });

  // Reads all of them now, because somebody asks for it.
  app.post('/api/calendars/read', limitExpensive, async (req, res) => {
    try {
      res.json(listOf(await syncCalendarData()));
    } catch (error) {
      answerWithError(res, 'The calendars were not read', error);
    }
  });

  // Reads one calendar by link with what is stored for it. Nothing changes, but one that works again is read for the mirror too.
  app.post('/api/calendars/:source/test', limitExpensive, async (req, res) => {
    try {
      const [{ sources }, secrets, cache] = await Promise.all([readCalendarSources(), readSecrets(), loadCalendarCache()]);
      const source = sources.find(({ id }) => id === req.params.source);
      if (!source) throw new PublicError('There is no such calendar.', 404, 'no_such_calendar');
      if (!source.url) throw new PublicError('There is no link for this calendar.', 422, 'no_link');
      const now = Date.now();
      const { events, source: { status, error, code } } = await fetchCalendarSourceBundle({
        source: { ...source, enabled: true }, secrets, timeMin: new Date(now).toISOString(), timeMax: new Date(now + LOOKED_AHEAD).toISOString(),
      });
      if (status === 'error') throw new PublicError(error, 422, code);
      const coming = events.filter((event) => Date.parse(event.end) >= now && !event.declined).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
      const [next] = coming.map(({ title, start, isAllDay }) => ({ title, start, isAllDay }));
      res.json({ entries: coming.length, next: next ?? null });
      if (cache.sources.some(({ id, status: before }) => id === source.id && before === 'error')) readInBackground();
    } catch (error) {
      answerWithError(res, 'The calendar was not read', error);
    }
  });

  // Adds one calendar by link, with its name and colour and whose it is.
  app.post('/api/calendars', limitExpensive, async (req, res) => {
    try {
      const { calendars } = await loadCalendarCache();
      const { status, answer } = await addCalendar(isObject(req.body) ? req.body : {}, calendars.map(({ id }) => id));
      res.status(status).json(answer);
      if (status === 200) readInBackground();
    } catch (error) {
      answerWithError(res, 'The calendar was not added', error);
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
      answerWithError(res, 'Failed to read calendar sources', error);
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
      answerWithError(res, 'Failed to save calendar sources', error);
    }
  });
};

module.exports = { registerCalendarRoutes };
