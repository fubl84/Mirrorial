// The table of the settings: which section a setting belongs to, and what it can be. Reading, saving, the earlier states and
// the backup file all go by this table. No setting is in two sections. test/fixtures/contract/README.md says what the page
// can rely on.
//
// All settings are one tree: config.json, with household.json as `household` and the list of calendar-sources.json as
// `sources`. A section is cut out of it and keeps its place, so a setting has the same path everywhere.

const { createHash } = require('node:crypto');
const { parseOwnerEmails } = require('../calendar/icsMeta');
const { LOOKS, normalizeFestive } = require('../config/festive');
const { INFO, ROLES, TRAVEL_MODES } = require('../config/household');
const { isObject } = require('../runtime/jsonStore');
const { isSafeOutboundUrl } = require('../security/urlGuard');
const { safeTimeZone } = require('../time/zone');
const {
  GRID, align, configRules, moduleTypes,
} = require('./moduleTypes');
const {
  choice, flag, group, leaf, list, maybe, nameInPath, number, table, text,
} = require('./schema');

const filled = (usual) => text(usual, { isReadable: Boolean });
const id = filled('');
const texts = list(id);
const matching = (pattern) => ({ isReadable: (value) => pattern.test(value) });
const color = (usual) => text(usual, matching(/^#[0-9a-f]{6}$/i));
const address = (usual = '') => text(usual, { isReadable: (value) => !value || isSafeOutboundUrl(value) });
const time = (usual) => text(usual, matching(/^([01]\d|2[0-3]):[0-5]\d$/));

// ---- mirror ----

// A day of any year, "12-23". 29 February too.
const isDay = (value) => {
  const [month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(2024, month - 1, day));
  return /^\d\d-\d\d$/.test(value) && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const day = (usual) => text(usual, { isReadable: isDay });

const { christmas, birthday, animations } = normalizeFestive();
const festive = group({
  christmas: group({
    enabled: flag(christmas.enabled), from: day(christmas.from), to: day(christmas.to), look: choice(christmas.look, LOOKS),
  }),
  birthday: group({ enabled: flag(birthday.enabled) }),
  animations: flag(animations),
});

const minutesAfter = (from, to) => {
  const [start, end] = [from, to].map((each) => each.split(':').map(Number)).map(([hours, minutes]) => hours * 60 + minutes);
  return (end - start + 24 * 60) % (24 * 60);
};
// The times of day. Each begins after the one before it, counted from the morning, so the night can begin after midnight.
const scenes = group({
  enabled: flag(false),
  starts: group({ morning: time('05:00'), day: time('11:00'), night: time('21:30') }, {
    also: ({ morning, day: byDay, night }, path) => {
      const isWrong = byDay === morning || minutesAfter(morning, night) <= minutesAfter(morning, byDay);
      const [name, value] = byDay <= morning ? ['day', byDay] : ['night', night];
      return isWrong ? [{ path: `${path}/${name}`, code: 'out_of_range', value }] : [];
    },
  }),
  nightLight: choice(50, [70, 50, 30]), // percent
});

// What the backend does not know about a part it leaves as it is.
const anyConfig = leaf({}, isObject);
const ruleOf = ({ type }) => {
  const isKnown = Object.prototype.hasOwnProperty.call(moduleTypes, type);
  const { seen } = moduleTypes[isKnown ? type : 'weather'];
  return group({
    type: id,
    config: isKnown ? configRules[type] : anyConfig,
    ...(seen && { seen: group({ morning: flag(seen.morning), day: flag(seen.day), night: flag(seen.night) }) }),
  });
};
const modulePart = {
  isKind: isObject,
  read: (value) => ruleOf(value).read(value),
  problems: (value, path) => ruleOf(isObject(value) ? value : {}).problems(value, path),
};

const layout = ({ columns, rows }) => group({
  gap: number(8, { from: 4, to: 24 }),
  places: list(group({
    id,
    x: number(0, { from: 0, to: columns - 1 }),
    y: number(0, { from: 0, to: rows - 1 }),
    w: number(1, { from: 1, to: columns }),
    h: number(1, { from: 1, to: rows }),
    align,
  }, {
    also: ({ x, y, w, h }, path) => [
      ...(x + w > columns ? [{ path: `${path}/w`, code: 'out_of_range', value: w }] : []),
      ...(y + h > rows ? [{ path: `${path}/h`, code: 'out_of_range', value: h }] : []),
    ],
  })),
});

const isPart = (modules, name) => Object.prototype.hasOwnProperty.call(modules, name);
const isPage = (modules, name) => isPart(modules, name) && modules[name].type !== 'module_rotator';
const pagesOf = ({ config }) => (Array.isArray(config.pages) ? config.pages : []);

const mirror = group({
  theme: group({
    primaryColor: color('#FFFFFF'), secondaryColor: color('#888888'), accentColor: color('#00BCD4'), fontSizeBase: number(16, { from: 8, to: 64 }), fontFamily: text('Roboto'),
  }),
  festive,
  scenes,
  modules: table(modulePart),
  layouts: group({ portrait: layout(GRID.portrait), landscape: layout(GRID.landscape) }),
}, {
  also: ({ modules, layouts }, path) => [
    ...Object.entries(layouts).flatMap(([side, { places }]) => places
      .filter((place) => !isPart(modules, place.id))
      .map((place) => ({ path: `${path}/layouts/${side}/places/${nameInPath(place.id)}`, code: 'no_such', value: place.id }))),
    ...Object.entries(modules).flatMap(([name, module]) => pagesOf(module)
      .filter((page) => !isPage(modules, page.id))
      .map((page) => ({ path: `${path}/modules/${nameInPath(name)}/config/pages/${nameInPath(page.id)}`, code: 'no_such', value: page.id }))),
  ],
});

// A place without its part cannot be drawn. It only comes from an edit by hand.
const cutMirror = (tree) => {
  const { modules, layouts, ...look } = mirror.cut(tree);
  const parts = Object.fromEntries(Object.entries(modules).map(([name, module]) => [
    name, module.config.pages ? { ...module, config: { ...module.config, pages: pagesOf(module).filter((page) => isPage(modules, page.id)) } } : module,
  ]));
  return {
    ...look,
    modules: parts,
    layouts: Object.fromEntries(Object.entries(layouts).map(([side, { gap, places }]) => [side, { gap, places: places.filter((place) => isPart(modules, place.id)) }])),
  };
};

// ---- people ----

const isDate = (value) => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const emails = list(text('', { isReadable: (value) => parseOwnerEmails([value])[0] === value }), { isOnce: true });

const isOnMap = ({ latitude, longitude }) => Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
const spot = maybe(leaf(null, isObject, (value) => (isOnMap(value) ? null : 'unreadable')));
const placeFor = (label) => group({ label: filled(label), address: text(), location: spot });

const household = group({
  home: placeFor('Home'),
  members: list(group({
    id,
    name: text('', { isNeeded: true }),
    nickname: text(),
    birthdate: text('', { isReadable: (value) => !value || isDate(value) }),
    emails,
    calendarIds: texts,
    tags: texts,
    shareInBrief: flag(true),
    allowAgeReveal: flag(false),
    commute: group({ mode: choice('auto', ['auto', 'train', ...TRAVEL_MODES]) }),
    places: group({ work: placeFor('Work'), school: placeFor('School') }),
  })),
  savedPlaces: list(group({
    id, name: text('', { isNeeded: true }), address: text(), category: filled('general'), indoor: flag(false), tags: texts, location: spot,
  })),
  calendarRoles: table(group({ role: choice('ignore', ROLES), info: maybe(choice('other', INFO)), work: flag(false), mayLeave: flag(false) }, {
    also: ({ role, info }, path) => ((role === 'info') === (info !== null) ? [] : [{ path: `${path}/info`, code: 'not_a_choice', value: info }]),
  })),
  travelMode: choice('', ['', ...TRAVEL_MODES]),
  // Dates of a waste company that has no calendar. settings/bins.mjs works out the collections.
  bins: list(group({
    id,
    name: text('', { isNeeded: true }),
    color: text('', matching(/^(#[0-9a-f]{6})?$/i)), // '' is the usual colour for its name
    first: text('', { isNeeded: true, isReadable: isDate }),
    everyWeeks: number(2, { from: 0, to: 8 }), // 0 is only once
    moved: list(group({ from: text('', { isReadable: isDate }), to: text('', { isReadable: (value) => !value || isDate(value) }) })), // to '': it is cancelled
  })),
});

// ---- all of them ----

const days = (usual) => number(usual, { from: 1, to: 366 });

const SECTIONS = {
  mirror: { ...mirror, cut: cutMirror },
  brief: group({
    services: group({
      context: group({
        tripLookaheadDays: days(14),
        briefCalendarMode: choice('exclude_selected', ['exclude_selected', 'include_selected', 'all']),
        briefIncludedCalendarIds: texts,
        briefExcludedCalendarIds: texts,
        suppressRoutineRecurringEvents: flag(true),
        calendarSyncMinutes: number(15, { from: 5, to: 180 }),
        maxLines: number(3, { from: 1, to: 3 }),
        signals: group({
          travel: flag(true), birthdays: flag(true), household: flag(true), nextEvent: flag(true), highlights: flag(true),
        }),
      }),
      llm: group({ enabled: flag(false), privacyMode: choice('cloud-redacted', ['off', 'local-only', 'cloud-redacted', 'full']) }),
    }),
  }),
  // The brief reads and checks these itself (settings/version1.js, config/entryRule.js), and has routes for them.
  rules: group({
    services: group({
      context: group({
        eventHintRules: list(leaf(null, isObject)),
        rules: group({ alwaysShow: texts, neverShow: texts, routineHints: texts }),
      }),
    }),
  }),
  people: group({
    household,
    services: group({
      travel: group({
        homeAirport: text(), closestTrainStation: text(), closestBusStation: text(), closestTubeStation: text(),
      }),
    }),
  }),
  calendars: group({
    sources: list(group({
      id, type: choice('ics', ['ics', 'caldav']), name: text(), enabled: flag(true), ownerEmails: emails,
    })),
    services: group({
      google: group({ selectedCalendarIds: texts }),
      calendars: group({ colors: table(color('')) }),
    }),
  }),
  connections: group({
    services: group({
      travel: group({
        transportProvider: choice('none', ['none', 'aviationstack']),
        routingProvider: choice('none', ['none', 'openrouteservice']),
        googleRoutesEnabled: flag(false),
        googleRoutesForAllModes: flag(false),
        refreshMinutes: number(30, { from: 1, to: 1440 }),
      }),
      weather: group({ provider: choice('open-meteo', ['open-meteo', 'openweathermap']) }),
      llm: group({ provider: choice('openai', ['openai', 'anthropic', 'google', 'custom']), model: text('gpt-6-luna'), timeoutSeconds: number(45, { from: 10, to: 180 }) }),
      google: group({ clientId: text(), redirectUri: address() }),
    }),
  }),
  system: group({
    system: group({
      rotation: choice(0, [0, 90, 180, 270]),
      timezone: text('', { isReadable: (zone) => !zone || safeTimeZone(zone) === zone }), // '' is the one of the mirror
      displayLocale: choice('en', ['de', 'en']),
      timeFormat: choice('24h', ['12h', '24h']),
      backendUrl: address('http://127.0.0.1:3000'),
      power: group({ autoShutdownEnabled: flag(false), autoShutdownTime: time('23:00') }),
      updates: group({ daily: flag(true) }),
    }),
  }),
};
const NAMES = Object.keys(SECTIONS);

// tree -> { [section]: value }
const cutAll = (tree) => Object.fromEntries(NAMES.map((name) => [name, SECTIONS[name].cut(tree)]));

// Lays the sections that are given into a tree. Everything else in it stays.
const pasteAll = (tree, values) => NAMES.filter((name) => values[name]).reduce((all, name) => SECTIONS[name].paste(all, values[name]), tree);

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  return isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
};

// Names one state of a section. The order in which the settings stand in a file does not count, the order of a list does.
const revisionOf = (value) => createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex').slice(0, 16);

module.exports = { NAMES, SECTIONS, cutAll, pasteAll, revisionOf };
