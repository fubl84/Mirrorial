// All calendars over HTTP, and the list of those by link.

const { answerWithError, createRateLimiter, rateLimitMiddleware } = require('../security');
const { looksLikeWork } = require('../brief/who');
const { isObject } = require('../runtime/jsonStore');
const { attachCalendarSourceStatuses, normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { fetchCalDavEvents, fetchIcsEvents } = require('./fetchers');
const { describeFetchError } = require('./subscription');

const registerCalendarRoutes = (app, {
  addCalendar, limitExpensive, loadCalendarCache, readCalendarSources, readSecrets, saveCalendarSources, syncCalendarData,
}) => {
  const readCalendarSourcesForClient = async () => {
    const [sources, secrets, calendarCache] = await Promise.all([
      readCalendarSources(),
      readSecrets(),
      loadCalendarCache(),
    ]);
    return attachCalendarSourceStatuses(sanitizeCalendarSourcesForClient(sources, secrets), calendarCache);
  };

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
      answerWithError(res, 'Failed to fetch calendars', error);
    }
  });

  // Adds one calendar by link, with its name and colour and whose it is.
  app.post('/api/calendars', limitExpensive, async (req, res) => {
    try {
      const { status, answer } = await addCalendar(isObject(req.body) ? req.body : {});
      res.status(status).json(answer);
      if (status === 200) syncCalendarData().catch((error) => console.error('Calendar sync failed:', error.message));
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
