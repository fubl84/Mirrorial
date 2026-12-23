// What only the display asks for or reports. Its brief is in brief/routesHttp.js, its ways are in travel/http.js.

const { answerWithError } = require('../security');
const { isShown } = require('../calendar/window');
const { readRuntimeJsonIfExists } = require('../runtime/files');

const registerDisplayRoutes = (app, { loadCalendarCache, paths, readConfig, signs, writeJsonAtomic }) => {
  // The wall names the settings that it shows. The live picture asks for the same card without them, and is no sign of life.
  app.get('/api/display/context', (req, res, next) => {
    const { shown } = req.query;
    if (typeof shown === 'string' && /^[0-9a-f]{8}$/.test(shown)) signs.note({ shown });
    next();
  });

  const readDisplayStatus = async () => readRuntimeJsonIfExists(paths.displayStatus, {
    width: null,
    height: null,
    devicePixelRatio: null,
    updatedAt: null,
  });

  const writeDisplayStatus = async (status) => {
    await writeJsonAtomic(paths.displayStatus, status, { spaces: 2 });
  };

  app.get('/api/display/calendar/events', async (req, res) => {
    try {
      const cache = await loadCalendarCache();
      const config = await readConfig();
      const colors = config.moduleSettings.calendar.calendarColors;
      res.json({
        syncedAt: cache.syncedAt,
        // Events the owner declined (known from the source's own addresses) are not shown on the mirror either.
        events: cache.events.filter((event) => !event.declined && isShown(event, cache.syncedAt)).map((event) => ({
          ...event,
          // An account can bring several calendars. Its colour counts for each that has none of its own.
          calendarColor: colors[event.calendarId] || colors[event.sourceId] || event.calendarColor || '',
        })),
      });
    } catch (error) {
      answerWithError(res, 'Failed to read calendar cache', error);
    }
  });

  app.get('/api/display/status', async (req, res) => {
    try {
      const status = await readDisplayStatus();
      res.json(status);
    } catch (error) {
      answerWithError(res, 'Failed to read display status', error);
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
      answerWithError(res, 'Failed to persist display status', error);
    }
  });
};

module.exports = { registerDisplayRoutes };
