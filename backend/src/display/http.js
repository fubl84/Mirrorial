// What only the display asks for or reports. Its brief is in brief/routesHttp.js, its ways are in travel/http.js.

const { safeDetails, statusFor } = require('../security');
const { isShown } = require('../calendar/window');
const { readRuntimeJsonIfExists } = require('../runtime/files');
const { getAllModules } = require('../settings/version1');

const registerDisplayRoutes = (app, { loadCalendarCache, paths, readConfig, writeJsonAtomic }) => {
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
};

module.exports = { registerDisplayRoutes };
