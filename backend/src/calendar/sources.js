// The calendars by link: the list in calendar-sources.json, their links and passwords in secrets.json.

const { randomBytes } = require('crypto');
const { PublicError, assertSafeOutboundUrl, sameUrlOrigin } = require('../security');
const { normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { newProblems } = require('../settings/schema');
const { nameOfCalendar, nextSecret, outlineOf } = require('../settings/secrets');
const { SECTIONS } = require('../settings/sections');
const { testCalendar } = require('../settings/secretTests');

const CHANGED_BY_ADDING = ['people', 'calendars'];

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

  // Tests a calendar and stores it with everything that somebody said about it, as one state.
  //   asked  { type, address, user, value, name, color, ownerEmails, people, role, info, work, untested }
  //   -> { status, answer }
  const addCalendar = async (asked) => {
    const id = `calendar_${randomBytes(4).toString('hex')}`;
    const { type = 'ics', name = '', color = '', ownerEmails = [], people = [], role = null, info = null, work = false } = asked;
    const source = { id, type, name, enabled: true, ownerEmails };
    const secret = nextSecret(nameOfCalendar(id), { value: '', ...asked });
    const found = asked.untested === true ? { name: '', calendars: type === 'caldav' ? [] : [id] } : await testCalendar(source, secret);

    const result = await settings.commit(({ values, secrets }) => {
      const { people: { household, ...near }, calendars } = values;
      const owners = Array.isArray(people) ? people : [];
      const next = {
        people: {
          ...near,
          household: {
            ...household,
            members: household.members.map((member) => (owners.includes(member.id) ? { ...member, calendarIds: [...member.calendarIds, ...found.calendars] } : member)),
            calendarRoles: { ...household.calendarRoles, ...(role && Object.fromEntries(found.calendars.map((number) => [number, { role, info, work }]))) },
          },
        },
        calendars: {
          sources: [...calendars.sources, source],
          services: { ...calendars.services, calendars: { colors: { ...calendars.services.calendars.colors, ...(color && { [id]: color }) } } },
        },
      };
      // The page does not know the new number yet, so a path begins at the calendar.
      const problems = CHANGED_BY_ADDING.flatMap((section) => newProblems(SECTIONS[section], next[section], values[section]))
        .map(({ path, code }) => ({ path: path.replace(/^\/sources\/[^/]*/, '').replace(/^\/household\/calendarRoles\/[^/]*/, '').replace(/^\/services\/calendars\/colors\/.*/, '/color'), code }));
      const strangers = owners.filter((owner) => !household.members.some((member) => member.id === owner)).map((owner) => ({ path: `/people/${owner}`, code: 'no_such' }));
      if (problems.length || strangers.length) return { stop: { status: 422, answer: [...problems, ...strangers] } };
      return { values: next, secrets: { ...secrets, [nameOfCalendar(id)]: secret } };
    });
    if (result.stop) return result.stop;
    return {
      status: 200,
      answer: {
        id, name: found.name, sections: settings.outline(result.values, CHANGED_BY_ADDING), secrets: { [nameOfCalendar(id)]: outlineOf(nameOfCalendar(id), secret) }, newest: result.newest,
      },
    };
  };

  return { addCalendar, readCalendarSources, saveCalendarSources };
};

module.exports = { createCalendarSources };
