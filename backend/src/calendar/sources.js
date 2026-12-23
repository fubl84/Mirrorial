// The calendars by link: the list in calendar-sources.json, their links and passwords in secrets.json.

const { PublicError, assertSafeOutboundUrl, sameUrlOrigin } = require('../security');
const { normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { nameOfCalendar } = require('../settings/secrets');

const createCalendarSources = ({ settings }) => {
  // A calendar with everything that belongs to it, as the sync and the old routes know it.
  const complete = ({ calendars: { sources, services } }, secrets) => sources.map((source) => {
    const { address = '', user = '' } = secrets[nameOfCalendar(source.id)] ?? {};
    return normalizeCalendarSource({ ...source, url: address, username: user, color: services.calendars.colors[source.id] ?? '' });
  });

  const readCalendarSources = async () => {
    const { values, secrets } = await settings.read();
    return { sources: complete(values, secrets) };
  };

  const assertLinks = (sources) => sources.filter(({ url }) => url).forEach(({ name, url }) => {
    try {
      assertSafeOutboundUrl(url.replace(/^webcal:\/\//i, 'https://'), `Calendar URL "${name || url}"`);
    } catch (error) {
      throw new PublicError(error.message, 400, 'address');
    }
  });

  // The old route sends the whole list. A calendar without a typed password keeps the stored one, as long as it stays with the
  // same server.
  const saveCalendarSources = async (rawSources) => {
    const list = Array.isArray(rawSources?.sources) ? rawSources.sources : [];
    const next = list.map((source, index) => normalizeCalendarSource(source, index));
    assertLinks(next);
    const passwordOf = ({ id, url }, index, stored) => {
      const typed = typeof list[index].password === 'string' ? list[index].password.trim() : '';
      return typed || (stored && sameUrlOrigin(stored.address, url) ? stored.value : '');
    };
    const { values, secrets } = await settings.commit((stored) => {
      const { calendars } = stored.values;
      const secretOf = (source, index) => {
        const name = nameOfCalendar(source.id);
        const value = passwordOf(source, index, stored.secrets[name]);
        return source.url || value ? [[name, { value, address: source.url, user: source.username }]] : [];
      };
      const colors = { ...calendars.services.calendars.colors };
      const known = new Map(complete(stored.values, stored.secrets).map((source) => [source.id, source]));
      next.filter(({ id, color }) => color !== (known.get(id)?.color ?? '')).forEach(({ id, color }) => {
        if (color) colors[id] = color;
        else delete colors[id];
      });
      return {
        values: {
          calendars: {
            sources: next.map(({ url, username, color, ...source }) => source), services: { ...calendars.services, calendars: { colors } },
          },
        },
        secrets: { ...stored.secrets, ...Object.fromEntries(next.flatMap(secretOf)) },
      };
    });
    const passwords = Object.fromEntries(next.map(({ id }) => [id, { password: secrets[nameOfCalendar(id)]?.value ?? '' }]));
    return sanitizeCalendarSourcesForClient({ sources: complete(values, secrets) }, { calendarSources: passwords });
  };

  return { readCalendarSources, saveCalendarSources };
};

module.exports = { createCalendarSources };
