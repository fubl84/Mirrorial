const { createHash } = require('node:crypto');
const { isShown } = require('./window');

// The events as the display draws them.

const createDisplayEvents = ({ loadCalendarCache, readConfig }) => {
  const readDisplayEvents = async () => {
    const [cache, config] = [await loadCalendarCache(), await readConfig()];
    const colors = config.moduleSettings.calendar.calendarColors;
    return {
      syncedAt: cache.syncedAt,
      // Events the owner declined (known from the source's own addresses) are not shown on the mirror either.
      events: cache.events.filter((event) => !event.declined && isShown(event, cache.syncedAt)).map((event) => ({
        ...event,
        // An account can bring several calendars. Its colour counts for each that has none of its own.
        calendarColor: colors[event.calendarId] || colors[event.sourceId] || event.calendarColor || '',
      })),
    };
  };
  // A name for these events that changes with them. The display asks for them only every few minutes, and hears of a change with
  // its brief. Without a cache that can be read there is none, and the brief goes on.
  const nameDisplayEvents = async () => {
    try {
      const { events } = await readDisplayEvents();
      return createHash('sha1').update(JSON.stringify(events)).digest('hex').slice(0, 8);
    } catch {
      return null;
    }
  };
  return { nameDisplayEvents, readDisplayEvents };
};

module.exports = { createDisplayEvents };
