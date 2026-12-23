// Carries the settings of an existing mirror over to version 2, once, at the first start after the update.
//
//   toVersion2   the five files as they were -> the five files of version 2. Pure
//   carryOver    keeps the files from before in before-admin/ and writes the new ones
//   node backend/src/settings/migrate.js --check   says whether the settings of this mirror can be carried over. Changes nothing
//
// It starts from what version1.js makes of an old file, so everything that is repaired there stays repaired. What each setting
// becomes stands in test/fixtures/contract/, which shows one family before and after. scripts/settings-from-before.sh goes back.

const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { MAX_LINES } = require('../brief/card');
const { calendarNumber, hostOf } = require('../calendar/ids');
const { getSubscriptionUrlCandidates } = require('../calendar/subscription');
const { normalizeHousehold } = require('../config/household');
const { normalizeCalendarSource } = require('../config/secrets');
const { writeFileAtomic } = require('../runtime/atomicWrite');
const { isObject } = require('../runtime/jsonStore');
const { readPaths } = require('../runtime/paths');
const { safeTimeZone } = require('../time/zone');
const { normalizeTravelMode } = require('../travel/routes');
const { normalizeConfig, normalizeHomeAssistantModuleConfig } = require('./version1');

const VERSION = 2;

const objectOf = (value) => (isObject(value) ? value : {});
const objectsIn = (value) => (Array.isArray(value) ? value.filter(isObject) : []);
const textsIn = (value) => (Array.isArray(value) ? value.filter((text) => typeof text === 'string' && text) : []);
const textOf = (value) => (typeof value === 'string' ? value.trim() : '');
const firstText = (...values) => values.map(textOf).find(Boolean) ?? '';
const addressOf = (value) => textOf(value).replace(/\/+$/, '');
const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
const oneOf = (values, value) => (values.includes(value) ? value : values[0]);
const within = (least, most, value, usual) => Math.min(most, Math.max(least, Math.round(Number(value) || usual)));

// Each setting of `usual`, with what is stored where that is of the same kind.
const sameKind = (usual, stored) => Object.fromEntries(Object.entries(usual).map(([key, value]) => {
  if (isObject(value)) return [key, sameKind(value, objectOf(stored[key]))];
  return [key, typeof stored[key] === typeof value ? stored[key] : value];
}));

// Names for what has none, or one that is taken: way_1, way_2 and so on.
const createNames = (taken) => (kind) => {
  let number = 1;
  while (taken.has(`${kind}_${number}`)) number += 1;
  taken.add(`${kind}_${number}`);
  return `${kind}_${number}`;
};
const eachOnce = (things, kind) => {
  const newName = createNames(new Set(things.map(({ id }) => textOf(id))));
  const seen = new Set(['']);
  return things.map((thing) => {
    const id = seen.has(textOf(thing.id)) ? newName(kind) : textOf(thing.id);
    seen.add(id);
    return { ...thing, id };
  });
};

// ---- the parts of the mirror ----

const GRID = { portrait: { columns: 24, rows: 48 }, landscape: { columns: 30, rows: 20 } };
const ALIGNS = ['stretch', 'start', 'center', 'end'];
const MOST_PAGES = 3;
const WAY = {
  label: '', enabled: true, originType: 'home', originReferenceId: '', originLabel: '', originAddress: '',
  destinationType: 'custom', destinationReferenceId: '', destinationLabel: '', destinationAddress: '',
};

// Only Open-Meteo is asked by coordinates today. OpenWeather is asked by the name of the place, whatever the coordinates say.
const spotOf = ({ provider, lat, lon }) => {
  const [latitude, longitude] = [lat, lon].map((value) => (isEmpty(value) ? NaN : Number(value)));
  const isSpot = provider === 'open-meteo' && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  return isSpot ? { lat: latitude, lon: longitude } : { lat: null, lon: null };
};

// The place as the wall asks for it today: town, postal code and country, or else the one text. Berlin was filled in for everybody, so a
// text that somebody typed next to it counts more.
const placeNameOf = ({ city, postalCode, country, location }) => {
  const name = [city, postalCode, country].map(textOf).filter(Boolean).join(', ');
  const typed = textOf(location);
  return !name || (name === 'Berlin, Germany' && typed && typed !== 'Berlin') ? typed : name;
};

// type -> the settings of version 2, from those of version 1
const SETTINGS = {
  clock: ({ showSeconds }) => ({ showSeconds: showSeconds === true }),
  weather: (config) => ({ displayName: textOf(config.displayName), location: placeNameOf(config), ...spotOf(config) }),
  calendar: ({ viewMode, maxItems, daysToShow }) => ({
    viewMode: oneOf(['list', 'day_cards'], viewMode), maxItems: within(1, 10, maxItems, 5), daysToShow: within(1, 7, daysToShow, 4),
  }),
  daily_brief: () => ({}),
  home_assistant: (config) => ({ entityCards: normalizeHomeAssistantModuleConfig(config).entityCards }),
  travel_time: ({ items }) => ({
    items: eachOnce(objectsIn(items), 'travel_route').map((item) => ({ id: item.id, ...sameKind(WAY, item), mode: normalizeTravelMode(item.mode) })),
  }),
};

// Settings that only make sense together. A town of its own may not get the coordinates or the name of another one, and an address not the
// token of another one. `with` does not say by itself that it is another town.
const TOGETHER = {
  weather: [{ keys: ['city', 'postalCode', 'country', 'location', 'lat', 'lon'], with: ['displayName'] }],
  home_assistant: [{ keys: ['entityCards', 'entities'] }, { keys: ['url', 'token'] }],
};

// A part has settings of its own, and there are some for its type. The own ones count, the others fill what is missing.
const fill = (type, own, ofType) => {
  const config = { ...ofType, ...own };
  (TOGETHER[type] ?? []).forEach(({ keys, with: along = [] }) => {
    const isApart = keys.some((key) => !isEmpty(own[key]) && !isDeepStrictEqual(own[key], ofType[key]));
    [...keys, ...along].filter((key) => isEmpty(own[key])).forEach((key) => { config[key] = isApart ? undefined : ofType[key]; });
  });
  return config;
};

// normalizeConfig gives each part the settings of its type. So each takes its own along, as `own`.
const withOwnSettings = ({ gridLayout, gridLayouts, ...config }) => {
  const mark = (layout) => (Array.isArray(layout?.modules)
    ? { ...layout, modules: layout.modules.map((part) => (isObject(part) ? { ...part, own: objectOf(part.config) } : part)) }
    : layout);
  return {
    ...config,
    ...(gridLayout && { gridLayout: mark(gridLayout) }),
    ...(gridLayouts && { gridLayouts: Object.fromEntries(Object.entries(gridLayouts).map(([side, layout]) => [side, mark(layout)])) }),
  };
};

// The parts of one layout as { id, type, x, y, w, h, align, config }, with all settings that are stored for each. A rotator also has its
// `pages`, and `spare` for the pages that never found room.
const partsOf = ({ modules }, moduleSettings) => {
  const partOf = ({ own, ...part }) => ({ ...part, config: fill(part.type, own, objectOf(moduleSettings[part.type])) });
  return modules.filter((part) => isObject(part) && textOf(part.type)).map((part) => {
    if (part.type !== 'module_rotator') return partOf(part);
    const stored = Array.isArray(part.own.modules) ? part.own.modules : [];
    return {
      ...part,
      // A page of an unknown type is shown as a clock. What is stored for it is not for a clock.
      pages: part.config.modules.map((page, index) => partOf({ ...page, own: page.type === stored[index]?.type ? objectOf(stored[index].config) : {} })),
      spare: stored.slice(MOST_PAGES).filter((page) => SETTINGS[page?.type]).map((page) => partOf({ ...page, own: objectOf(page.config) })),
    };
  });
};

// From one grid to the other by the edges, so parts that touch still touch. null when nothing of it is on the screen.
const spanOf = (at, size, count, newCount) => {
  const from = Math.trunc(Number(at)) || 0;
  const to = from + Math.max(1, Math.trunc(Number(size)) || 1);
  if (from >= count || to <= 0) return null;
  const start = Math.min(newCount - 1, Math.round((Math.max(0, from) / count) * newCount));
  return { start, length: Math.max(1, Math.round((Math.min(count, to) / count) * newCount) - start) };
};
const placeOf = ({ x, y, w, h, align }, { columns, rows }, grid) => {
  const [across, down] = [spanOf(x, w, columns, grid.columns), spanOf(y, h, rows, grid.rows)];
  return across && down && { x: across.start, y: down.start, w: across.length, h: down.length, align: oneOf(ALIGNS, align) };
};

const isSwitchedOff = ({ type, config }) => type === 'home_assistant' && config.enabled === false;

// -> { modules, layouts }. The same part in both layouts is one module. Another one with the same name gets a new name.
//   parts   { portrait, landscape }, see partsOf()
const readMirror = (parts, gridLayouts, moduleSettings, usualSettings) => {
  const settingsOf = ({ type, config }) => (SETTINGS[type] ? SETTINGS[type](config) : config);
  const all = Object.values(parts).flat().flatMap((part) => [part, ...(part.pages ?? [])]);
  const newName = createNames(new Set(all.map(({ id }) => textOf(id))));
  const modules = new Map();
  //   here   the names that are taken in this layout
  const add = (part, config, here = new Set()) => {
    const id = textOf(part.id);
    const module = { type: part.type, config };
    const isMine = id && !here.has(id) && (!modules.has(id) || isDeepStrictEqual(modules.get(id), module));
    const name = isMine ? id : newName(part.type);
    modules.set(name, module);
    here.add(name);
    return name;
  };
  const addRotator = ({ pages, ...part }, here) => {
    const named = pages.map((page) => ({ id: add(page, settingsOf(page), here), align: page.align, isOff: isSwitchedOff(page) }));
    const { rotationSeconds, animation } = part.config;
    const shown = named.filter(({ isOff }) => !isOff).map(({ id, align }) => ({ id, align }));
    return { id: add(part, { rotationSeconds: Math.round(rotationSeconds), animation, pages: shown }, here), isEmpty: !shown.length };
  };

  const layouts = Object.fromEntries(Object.entries(GRID).map(([side, grid]) => {
    const old = gridLayouts[side];
    const here = new Set();
    const places = parts[side].map((part) => {
      const module = part.pages ? addRotator(part, here) : { id: add(part, settingsOf(part), here), isEmpty: isSwitchedOff(part) };
      const place = !module.isEmpty && placeOf(part, old, grid);
      return place && { id: module.id, ...place };
    });
    return [side, { gap: within(4, 24, old.gap), places: places.filter(Boolean) }];
  }));

  // What is set up and stands nowhere: a page without room, and settings of a type that no part of it has.
  const ofTypes = Object.entries(moduleSettings).map(([type, config]) => ({ type, config }))
    .filter((part) => !isDeepStrictEqual(settingsOf(part), settingsOf({ ...part, config: usualSettings[part.type] })));
  [...Object.values(parts).flat().flatMap(({ spare = [] }) => spare), ...ofTypes].forEach((part) => {
    const isThere = [...modules.values()].some((module) => isDeepStrictEqual(module, { type: part.type, config: settingsOf(part) }));
    if (!isThere) add(part, settingsOf(part));
  });
  return { modules: Object.fromEntries(modules), layouts };
};

// ---- the calendars ----

const LINK = /^(?:https?|webcals?):\/\//i;
const NUMBER_WITH_LINK = /^[^:]+:(?:(?:https?|webcals?):\/\/|\/)/i;
const NEW_NUMBER = /^[0-9a-f]{8}$/;
// An entry without a UID is <source>:<source>:<number of the calendar>:<position>, and in a series also :<day>.
const ENTRY_WITHOUT_UID = /^(.+?):\1:(\1:.+?):(\d{1,6}(?::\d{4}-?\d\d-?\d\d.*)?)$/;

// -> (number of version 1, <source>:<link or path>) => { id, isNow }. null when it names a link that no calendar has any more.
//   isNow   the calendar still has this link
const readNumbers = (sources) => (old) => {
  const owners = sources.filter(({ oldId }) => old.startsWith(`${oldId}:`));
  if (!owners.length) return NUMBER_WITH_LINK.test(old) ? null : { id: old, isNow: true };
  const addressIn = ({ oldId }) => old.slice(oldId.length + 1);
  const source = owners.find((owner) => addressIn(owner) === owner.url) ?? owners[0];
  const address = addressIn(source);
  if (NEW_NUMBER.test(address)) return { id: old, isNow: true };
  return { id: calendarNumber(source, address), isNow: source.type === 'caldav' || address === source.url };
};

// Another link made another number. So what was said about an earlier link still counts, unless somebody said it anew for the one of now.
//   olds   all numbers that something is said about
//   -> (number of version 1) => number of version 2, or null
const renumber = (olds, numberOf) => {
  const now = new Set(olds.map(numberOf).filter((number) => number?.isNow).map(({ id }) => id));
  return (old) => {
    const number = numberOf(old);
    return number && (number.isNow || !now.has(number.id)) ? number.id : null;
  };
};
const renumberAll = (olds, newNumber) => [...new Set(olds.map(newNumber).filter(Boolean))];

const entryIdOf = (id, numberOf) => id.replace(ENTRY_WITHOUT_UID, (all, source, number, place) => (
  `${source}:${source}:${numberOf(number)?.id ?? source}:${place}`
));
const ruleOf = (rule, numberOf) => (rule.match ? {
  ...rule, match: Object.fromEntries(Object.entries(rule.match).map(([key, value]) => [key, ['id', 'uid'].includes(key) ? entryIdOf(value, numberOf) : value])),
} : rule);

const householdOf = (stored, numberOf) => {
  const { home, members, savedPlaces, calendarRoles, travelMode } = normalizeHousehold(stored);
  const newNumber = renumber([...Object.keys(calendarRoles), ...members.flatMap(({ calendarIds }) => calendarIds)], numberOf);
  return {
    home,
    members: eachOnce(members, 'member').map((member) => ({ ...member, calendarIds: renumberAll(member.calendarIds, newNumber) })),
    savedPlaces: eachOnce(savedPlaces, 'place'),
    calendarRoles: Object.fromEntries(Object.entries(calendarRoles).map(([old, role]) => [newNumber(old), role]).filter(([number]) => number)),
    travelMode,
  };
};

const rolesIn = ({ calendarRoles }) => Object.keys(calendarRoles).length;

// The colour in the calendar part comes first, as on the wall today. Then the one of the calendar itself.
const colorsOf = (tables, sources, numberOf) => {
  const colorOf = (value) => (/^#?[0-9a-f]{6}$/i.test(textOf(value)) ? `#${textOf(value).replace('#', '')}` : '');
  const said = tables.flatMap((table) => Object.entries(objectOf(table))).map(([old, color]) => [numberOf(old), colorOf(color)]).filter(([number]) => number);
  const from = (isNow) => said.filter(([number]) => number.isNow === isNow).map(([{ id }, color]) => [id, color]);
  const colors = [...from(true), ...sources.map(({ id, color }) => [id, colorOf(color)]), ...from(false)].filter(([, color]) => color);
  return Object.fromEntries(colors.reverse());
};

// The entries that are stored keep their owners until the calendars are read again.
const calendarCacheOf = (stored, sources, numberOf) => {
  // Those of Google have no source, and their numbers stay.
  const carry = (things, names, change) => (Array.isArray(things) ? things.map((thing) => (
    names.every((name) => textOf(thing?.[name])) ? { ...thing, ...change(thing) } : thing)) : things);
  const addressIn = (number, sourceId) => number.slice(sourceId.length + 1);
  const urlOf = (sourceId) => sources.find(({ oldId }) => oldId === sourceId)?.url ?? '';
  // A calendar without a name was called like its link.
  const nameOf = (name, address, sourceId) => {
    if (LINK.test(name)) return hostOf(name);
    return name && name === address ? hostOf(urlOf(sourceId)) : name;
  };
  const linksOf = (address, sourceId) => [
    ...getSubscriptionUrlCandidates(address), ...(URL.canParse(address, urlOf(sourceId)) ? [new URL(address, urlOf(sourceId)).toString()] : []),
  ];
  return {
    ...stored,
    calendars: carry(stored.calendars, ['id', 'sourceId'], ({ id, sourceId, summary }) => ({
      id: numberOf(id)?.id ?? sourceId, summary: nameOf(summary, addressIn(id, sourceId), sourceId),
    })),
    events: carry(stored.events, ['id', 'sourceId', 'calendarId'], ({ id, sourceId, calendarId, calendarSummary, htmlLink }) => ({
      id: entryIdOf(id, numberOf),
      calendarId: numberOf(calendarId)?.id ?? sourceId,
      calendarSummary: nameOf(calendarSummary, addressIn(calendarId, sourceId), sourceId),
      htmlLink: linksOf(addressIn(calendarId, sourceId), sourceId).includes(htmlLink) ? '' : htmlLink,
    })),
    sources: carry(stored.sources, ['name'], ({ name }) => ({ name: LINK.test(name) ? hostOf(name) : name })),
  };
};

// ---- services and keys ----

const OPENAI = 'https://api.openai.com/v1';
const AI_ON_THE_MIRROR = 'http://127.0.0.1:11434/v1'; // what "custom" means today without an address
const HOME_ASSISTANT_EXAMPLE = 'http://homeassistant.local:8123';

// "UTC" is what every file of today says that nobody has touched. It already means the zone of the mirror.
const zoneOf = (value) => (value !== 'UTC' && safeTimeZone(value) === value ? value : '');

const systemOf = ({ rotation, timezone, displayLocale, timeFormat, backendUrl, power }, usual) => ({
  rotation: ((Math.round(Number(rotation) / 90) % 4 + 4) % 4) * 90 || 0,
  timezone: zoneOf(textOf(timezone)),
  displayLocale: /^de/i.test(textOf(displayLocale)) ? 'de' : 'en', // "de-AT" is German too
  timeFormat: oneOf(['24h', '12h'], textOf(timeFormat)),
  backendUrl: textOf(backendUrl) || usual.backendUrl,
  power: sameKind(usual.power, objectOf(power)),
});

//   isListOver   the old lists of the brief do not count any more
const contextOf = (context, { maxLines, isListOver }, numberOf) => {
  const newNumbers = (olds) => renumberAll(textsIn(olds), renumber(textsIn(olds), numberOf));
  const isOn = (signal) => objectOf(context.signals)[signal] !== false;
  return {
    tripLookaheadDays: within(1, 366, context.tripLookaheadDays, 14),
    birthdayLookaheadDays: within(1, 366, context.birthdayLookaheadDays, 10),
    eventHintRules: context.eventHintRules.map((rule) => ruleOf(rule, numberOf)),
    rules: context.rules,
    briefCalendarMode: isListOver ? 'all' : oneOf(['all', 'exclude_selected', 'include_selected'], context.briefCalendarMode),
    briefIncludedCalendarIds: newNumbers(context.briefIncludedCalendarIds),
    briefExcludedCalendarIds: newNumbers(context.briefExcludedCalendarIds),
    suppressRoutineRecurringEvents: context.suppressRoutineRecurringEvents !== false,
    calendarSyncMinutes: within(5, 180, context.calendarSyncMinutes, 15),
    maxLines: within(1, MAX_LINES, maxLines, MAX_LINES),
    signals: Object.fromEntries(['travel', 'birthdays', 'household', 'nextEvent', 'highlights'].map((signal) => [signal, isOn(signal)])),
  };
};

const travelOf = ({ enabled, ...travel }) => ({
  // Travel had a switch of its own. The keys stay.
  transportProvider: enabled ? oneOf(['none', 'aviationstack'], travel.transportProvider) : 'none',
  routingProvider: enabled ? oneOf(['none', 'openrouteservice'], travel.routingProvider) : 'none',
  googleRoutesEnabled: travel.googleRoutesEnabled,
  googleRoutesForAllModes: travel.googleRoutesForAllModes,
  refreshMinutes: within(1, 1440, travel.refreshMinutes, 30),
  homeAirport: textOf(travel.homeAirport),
  closestTrainStation: textOf(travel.closestTrainStation),
  closestBusStation: textOf(travel.closestBusStation),
  closestTubeStation: textOf(travel.closestTubeStation),
});

// An address of its own makes it another service: a key for it must not go to OpenAI.
const aiProviderOf = ({ provider, baseUrl }) => {
  const known = oneOf(['openai', 'anthropic', 'google', 'custom'], provider);
  return known === 'openai' && ![OPENAI, ''].includes(addressOf(baseUrl).toLowerCase()) ? 'custom' : known;
};

// -> { [name]: { value, address, user } }, only those that say something
//   parts   the settings of all parts of the mirror, the first one on the wall first
const secretsOf = (stored, { llm, travel, transport, routing, google }, parts, sources) => {
  const old = Object.fromEntries(['google', 'llm', 'transport', 'routing', 'calendarSources'].map((name) => [name, objectOf(stored[name])]));
  const configsOf = (type) => parts.filter((part) => part.type === type).map(({ config }) => config);
  const home = configsOf('home_assistant').find(({ token }) => textOf(token))
    ?? configsOf('home_assistant').find(({ url }) => addressOf(url) && addressOf(url) !== HOME_ASSISTANT_EXAMPLE) ?? {};
  const provider = aiProviderOf(llm);
  const secrets = {
    'google.clientSecret': { value: firstText(old.google.clientSecret, google.clientSecret) },
    homeAssistant: { value: textOf(home.token), address: addressOf(home.url) },
    'weather.openweathermap': { value: firstText(...configsOf('weather').map(({ apiKey }) => apiKey)) },
    'flights.aviationstack': { value: firstText(old.transport.apiKey, travel.transportApiKey, transport.apiKey) },
    'routes.openrouteservice': { value: firstText(old.routing.apiKey, travel.routingApiKey, routing.apiKey), address: addressOf(travel.routingBaseUrl) },
    'routes.google': { value: firstText(old.routing.googleRoutesApiKey, travel.googleRoutesApiKey) },
    'ai.custom': { address: provider === 'openai' ? '' : addressOf(llm.baseUrl) || (provider === 'custom' ? AI_ON_THE_MIRROR : '') },
    ...Object.fromEntries(sources.map(({ id, oldId, url, username }) => [
      `calendar.${id}`, { value: url && textOf(old.calendarSources[oldId]?.password), address: url, user: username },
    ])),
  };
  secrets[`ai.${provider}`] = { ...secrets[`ai.${provider}`], value: firstText(old.llm.apiKey, llm.apiKey) };
  return Object.fromEntries(Object.entries(secrets)
    .map(([name, { value = '', address = '', user = '' }]) => [name, { value, address, user }])
    .filter(([, { value, address }]) => value || address));
};

// Only config.json was put back by hand, and the keys are those of version 2. An address without its key does not take the place of both.
const withStored = (stored, secrets) => ({
  ...stored, ...Object.fromEntries(Object.entries(secrets).filter(([name, { value }]) => value || !stored[name])),
});

// ---- all of it ----

// `config` comes without the part for the display (settings/forDisplay.mjs): whoever writes the file adds it.
const toVersion2 = ({ config: stored, household, sources: list, secrets, calendarCache }) => {
  if (stored.version === VERSION) return { config: stored, household, sources: list, secrets, calendarCache };

  const usual = normalizeConfig({});
  const old = normalizeConfig(withOwnSettings(stored));
  const { services, gridLayouts } = old;
  const moduleSettings = Object.fromEntries(Object.keys(SETTINGS).map((type) => (
    [type, fill(type, objectOf(objectOf(stored.moduleSettings)[type]), usual.moduleSettings[type])]
  )));
  const parts = Object.fromEntries(Object.keys(GRID).map((side) => [side, partsOf(gridLayouts[side], moduleSettings)]));
  const allParts = [
    ...Object.values(parts).flat().flatMap((part) => [part, ...(part.pages ?? []), ...(part.spare ?? [])]),
    ...Object.entries(moduleSettings).map(([type, config]) => ({ type, config })),
  ];
  const settingsOf = (type) => allParts.filter((part) => part.type === type).map(({ config }) => config);
  const sources = eachOnce(objectsIn(list?.sources).map(normalizeCalendarSource).map((source) => ({ ...source, oldId: source.id })), 'calendar_source');
  const numberOf = readNumbers(sources);
  const newHousehold = householdOf(household, numberOf);
  // Once a calendar has a role, the brief does not look at its old lists (brief/settings.js). They must not come back because all
  // calendars with a role are gone.
  const isListOver = rolesIn(normalizeHousehold(household)) > 0 && !rolesIn(newHousehold);
  const context = contextOf(services.context, { maxLines: moduleSettings.daily_brief.maxItems, isListOver }, numberOf);
  const { tryOut, ...festive } = old.festive; // config/festive.js has already put it right

  return {
    config: {
      version: VERSION,
      system: systemOf(old.system, usual.system),
      theme: sameKind(usual.theme, old.theme),
      // The note and the picture for a birthday had one switch.
      festive: { ...festive, birthday: { enabled: festive.birthday.enabled && context.signals.birthdays } },
      services: {
        google: {
          clientId: textOf(services.google.clientId), redirectUri: textOf(services.google.redirectUri), selectedCalendarIds: textsIn(services.google.selectedCalendarIds),
        },
        context,
        llm: {
          enabled: Boolean(services.llm.enabled),
          provider: aiProviderOf(services.llm),
          model: textOf(services.llm.model),
          privacyMode: oneOf(['cloud-redacted', 'off', 'local-only', 'full'], services.llm.privacyMode),
          timeoutSeconds: services.llm.timeoutSeconds,
        },
        travel: travelOf(services.travel),
        weather: { provider: settingsOf('weather')[0].provider === 'open-meteo' ? 'open-meteo' : 'openweathermap' },
        calendars: { colors: colorsOf([moduleSettings.calendar, ...settingsOf('calendar')].map(({ calendarColors }) => calendarColors), sources, numberOf) },
      },
      ...readMirror(parts, gridLayouts, moduleSettings, usual.moduleSettings),
    },
    household: newHousehold,
    sources: { sources: sources.map(({ id, type, name, enabled, ownerEmails }) => ({ id, type, name, enabled, ownerEmails })) },
    secrets: { version: VERSION, secrets: withStored(objectOf(secrets?.secrets), secretsOf(objectOf(secrets), services, allParts, sources)) },
    calendarCache: isObject(calendarCache) ? calendarCacheOf(calendarCache, sources, numberOf) : calendarCache,
  };
};

// ---- the files ----

const FOLDER = 'before-admin';
const PRIVATE = 0o600;

// The files as they stand in before-admin/, in the order in which they are written. config.json is the last: it says which version the
// others are.
const filesOf = (paths) => ({
  'household.json': paths.household,
  'calendar-sources.json': paths.calendarSources,
  'secrets.json': paths.secrets,
  'cache/calendar-events.json': paths.calendarCache,
  'config.json': paths.config,
});
const filesIn = (folder) => Object.fromEntries(Object.keys(filesOf({})).map((name) => [name, path.join(folder, name)]));

const ifThere = (reading) => reading.catch((error) => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
// -> { [name]: { data, mode } or null }. As bytes, because a file that was edited by hand can hold what is no UTF-8.
const readAll = async (files) => Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, file]) => {
  const data = await ifThere(fs.promises.readFile(file));
  return [name, data && { data, mode: (await fs.promises.stat(file)).mode & 0o777 }];
})));
const isSame = (one, other) => (one && other ? one.data.equals(other.data) : one === other);

// What JSON.parse says about a broken file shows a piece of it, and that can be a key.
//   -> undefined for a file that is not there, or says nothing: up to version 1 `null` was an empty one
const parse = (files, name) => {
  if (!files[name]) return undefined;
  try {
    const content = JSON.parse(new TextDecoder().decode(files[name].data)); // without the mark that some editors write first
    if (content === null) return undefined;
    if (isObject(content)) return content;
  } catch (error) { /* said below */ }
  throw new Error(`${name} is damaged and cannot be read.`);
};
const isCarriedOver = (files) => {
  const { version } = parse(files, 'config.json') ?? {};
  if (version > VERSION) throw new Error(`config.json is from a newer Mirrorial (version ${Number(version)}).`);
  return version === VERSION;
};

// The new files from the old ones. A file that was not there is not made, except for the keys, which also come out of config.json.
const make = async (files) => {
  const { forDisplay } = await import('./forDisplay.mjs');
  const read = (name) => parse(files, name) ?? {};
  let calendarCache;
  try { calendarCache = parse(files, 'cache/calendar-events.json'); } catch (error) { /* the calendars are read again soon */ }
  const next = toVersion2({
    config: read('config.json'), household: read('household.json'), sources: read('calendar-sources.json'), secrets: read('secrets.json'), calendarCache,
  });
  const contents = {
    'household.json': files['household.json'] && next.household,
    'calendar-sources.json': files['calendar-sources.json'] && next.sources,
    'secrets.json': next.secrets,
    'cache/calendar-events.json': next.calendarCache,
    'config.json': { ...next.config, ...forDisplay(next.config, { homeAssistant: next.secrets.secrets.homeAssistant }) },
  };
  return Object.fromEntries(Object.keys(files).map((name) => [
    name, contents[name] ? { data: Buffer.from(`${JSON.stringify(contents[name], null, 2)}\n`), mode: PRIVATE } : files[name],
  ]));
};

//   there   what stands there now. A file that stays the same is not touched
const writeAll = async (files, targets, there = {}) => {
  for (const [name, content] of Object.entries(files)) {
    if (!content) await fs.promises.rm(targets[name], { force: true });
    else if (!isSame(content, there[name])) await writeFileAtomic(targets[name], content.data, { mode: content.mode });
  }
};

// The folder gets its name when all files are in it. Each start fills one of its own, so two at once take nothing away from each other.
const UNFINISHED = /^(before|after)-admin.*\.part-\w+$/;
const removeFolder = (folder) => fs.promises.rm(folder, { recursive: true, force: true });
const keep = async (files, folder) => {
  await fs.promises.mkdir(path.dirname(folder), { recursive: true });
  const unfinished = await fs.promises.mkdtemp(`${folder}.part-`); // for nobody else to read
  try {
    await writeAll(files, filesIn(unfinished));
    await fs.promises.rename(unfinished, folder);
  } catch (error) {
    await removeFolder(unfinished).catch(() => {});
    throw error;
  }
};
// What a start left behind that was cut off. It holds keys. Once before-admin/ is there, no unfinished folder can take its name any more.
const removeUnfinished = async (dataRoot) => {
  const names = await fs.promises.readdir(dataRoot);
  await Promise.all(names.filter((name) => UNFINISHED.test(name)).map((name) => removeFolder(path.join(dataRoot, name))));
};

// The files to start from: the present ones, or those in the folder when an earlier start was cut off.
const findBefore = async (present, folder, dated) => {
  if (!fs.existsSync(folder)) return null;
  const before = await readAll(filesIn(folder));
  const made = await make(before);
  if (Object.keys(present).every((name) => isSame(present[name], before[name]) || isSame(present[name], made[name]))) return before;
  if (isSame(present['config.json'], before['config.json']) && parse(present, 'secrets.json')?.version === VERSION) {
    // settings-from-before.sh was cut off. What was changed after the update is kept too.
    await keep(present, dated('after-admin'));
    return before;
  }
  // Somebody went back by hand and has changed something since.
  await fs.promises.rename(folder, dated(FOLDER));
  return null;
};

//   -> whether there was something to carry over. When it fails, everything is as before and the message is one sentence for the log
const carryOver = async ({ paths = readPaths(), now = () => new Date(), log = console.log } = {}) => {
  const files = filesOf(paths);
  const folder = path.join(paths.dataRoot, FOLDER);
  const dated = (name) => path.join(paths.dataRoot, `${name}-${now().toISOString().slice(0, 19).replaceAll(':', '-')}`);
  const present = await readAll(files);
  let state = 'are as before';
  try {
    if (!present['config.json'] || isCarriedOver(present)) return false;
    const before = await findBefore(present, folder, dated);
    const next = await make(before ?? present);
    if (!before) await keep(present, folder);
    await removeUnfinished(paths.dataRoot).catch(() => {});
    try {
      await writeAll(next, files, present);
    } catch (error) {
      await writeAll(present, files, await readAll(files)).catch(() => { state = `are as before only in ${folder}`; });
      throw error;
    }
  } catch (error) {
    throw new Error(`The settings could not be carried over and ${state}: ${error.message}`, { cause: error });
  }
  log(`The settings are carried over. The ones from before are in ${folder}, and scripts/settings-from-before.sh goes back to them.`);
  return true;
};

//   -> one sentence. Fails when the settings of this mirror cannot be carried over
const check = async ({ paths = readPaths() } = {}) => {
  const present = await readAll(filesOf(paths));
  if (!present['config.json']) return 'There are no settings yet.';
  if (isCarriedOver(present)) return 'The settings are already carried over.';
  await make(present);
  return 'The settings can be carried over.';
};

if (require.main === module) {
  const isAsked = process.argv[2] === '--check';
  (isAsked ? check() : Promise.reject(new Error('This only answers to --check. The backend carries the settings over when it starts.')))
    .then(console.log)
    .catch((error) => {
      console.error(isAsked ? `The settings cannot be carried over: ${error.message}` : error.message);
      process.exitCode = 1;
    });
}

module.exports = { VERSION, carryOver, check, toVersion2 };
