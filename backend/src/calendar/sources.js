// The calendars by link: the list in calendar-sources.json, their links and passwords in secrets.json.

const { randomBytes } = require('crypto');
const { PublicError, assertSafeOutboundUrl, sameUrlOrigin } = require('../security');
const { normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { newProblems } = require('../settings/schema');
const { nameOfCalendar, nextSecret, outlineOf } = require('../settings/secrets');
const { SECTIONS } = require('../settings/sections');
const { testCalendar } = require('../settings/secretTests');

const CHANGED_BY_ADDING = ['people', 'calendars'];
const LEFT_OUT = { role: 'ignore', info: null, work: false, mayLeave: false };
const NUMBER = /^calendar_[0-9a-f]{8,16}$/;

// Nobody asks the server. An account has a login, and its address does not end like a file.
const guess = ({ address, user }, id) => {
  const isAccount = Boolean(user) && !/\.ics\b/i.test(address);
  return { type: isAccount ? 'caldav' : 'ics', name: '', calendars: isAccount ? [] : [id] };
};
// What is behind a link: one calendar, or an account with several. Most are one, so without a type that is asked first.
//   -> { type, name, calendars: [number] }
const lookBehind = async ({ type, untested }, source, secret) => {
  if (untested === true) return type === undefined ? guess(secret, source.id) : { type, name: '', calendars: type === 'caldav' ? [] : [source.id] };
  const askAs = async (kind) => ({ type: kind, ...await testCalendar({ ...source, type: kind }, secret) });
  if (type !== undefined) return askAs(type);
  try {
    return await askAs('ics');
  } catch (error) {
    if (error.code === 'address') throw error;
    return askAs('caldav').catch((other) => { throw other.code === 'auth' ? other : error; });
  }
};

const isSameCalendar = (stored, { address, user }) => stored?.address === address && stored.user === user;

// Before there were roles, calendars were left out of the brief with a list. The first role ends the list (brief/settings.js),
// so what it says has to become roles too.
const rolesOfOldList = ({ briefCalendarMode, briefIncludedCalendarIds, briefExcludedCalendarIds }, numbers) => {
  const isLeftOut = {
    include_selected: (number) => !briefIncludedCalendarIds.includes(number), exclude_selected: (number) => briefExcludedCalendarIds.includes(number),
  }[briefCalendarMode] ?? (() => false);
  return Object.fromEntries(numbers.filter(isLeftOut).map((number) => [number, LEFT_OUT]));
};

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
  //   asked  { id, type, address, user, value, name, color, ownerEmails, people, role, info, work, mayLeave, untested }. Without `type`
  //          the mirror finds it out. The same `id` again is the same calendar: when an answer gets lost, a browser asks again by
  //          itself, and so does a person
  //   known  the numbers of the calendars that are there
  //   -> { status, answer }
  const addCalendar = async (asked, known = []) => {
    const id = NUMBER.test(asked.id) ? asked.id : `calendar_${randomBytes(4).toString('hex')}`;
    const { name = '', color = '', ownerEmails = [], people = [], role = null, info = null, work = false, mayLeave = false } = asked;
    const secret = nextSecret(nameOfCalendar(id), { value: '', ...asked });
    const found = await lookBehind(asked, { id, name }, secret);
    const stored = outlineOf(nameOfCalendar(id), secret);
    // An account has no name of its own, only its calendars have one. So it is called like its server.
    const source = { id, type: found.type, name: name || (found.type === 'ics' && found.name) || stored.host, enabled: true, ownerEmails };

    const result = await settings.commit(({ values, secrets }) => {
      const { people: { household, ...near }, calendars, brief } = values;
      const others = calendars.sources.filter((other) => other.id !== id);
      if (others.some((other) => isSameCalendar(secrets[nameOfCalendar(other.id)], secret))) throw new PublicError('This calendar is here already.', 422, 'already_there');
      const isFirstRole = role && !Object.keys(household.calendarRoles).length;
      const roles = isFirstRole ? rolesOfOldList(brief.services.context, known) : household.calendarRoles;
      const owners = Array.isArray(people) ? people : [];
      const next = {
        people: {
          ...near,
          household: {
            ...household,
            members: household.members.map((member) => ({
              ...member, calendarIds: [...member.calendarIds.filter((number) => !found.calendars.includes(number)), ...(owners.includes(member.id) ? found.calendars : [])],
            })),
            calendarRoles: { ...roles, ...(role && Object.fromEntries(found.calendars.map((number) => [number, { role, info, work, mayLeave }]))) },
          },
        },
        calendars: {
          sources: [...others, source],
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
        id, name: found.name, sections: settings.outline(result.values, CHANGED_BY_ADDING), secrets: { [nameOfCalendar(id)]: stored }, newest: result.newest,
      },
    };
  };

  return { addCalendar, readCalendarSources, saveCalendarSources };
};

module.exports = { createCalendarSources };
