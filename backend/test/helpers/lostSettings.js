// Which settings of an old mirror are not in the new files. It walks over every value of the old files and looks for it where the admin
// has it now, without knowing how settings/migrate.js works.
//
//   lostSettings(before, after) -> [path], empty when nothing is lost
//
// It leaves two things to test/migrate.test.js: where the parts are, which is measured on the wall, and the numbers of calendars.
//
// Also for a copy of the files of a real mirror, before they are carried over there. The folder has them as before-admin/ has: config.json,
// household.json, calendar-sources.json, secrets.json and cache/calendar-events.json. It prints paths and no values, and changes nothing:
//   node backend/test/helpers/lostSettings.js <folder>

const fs = require('node:fs');
const { join } = require('node:path');
const { toVersion2 } = require('../../src/settings/migrate');
const { normalizeConfig } = require('../../src/settings/version1');

// What the design of the admin lets go, each with its reason.
const GOES_AWAY = [
  /^config\.festive\.tryOut\./, // "Show it now" is over after two minutes
  /^config\.gridLayouts?\.(\w+\.)?(template|columns|rows)$/, // one grid for each side
  /\.own\.clock\.format$/, // the time format of the system counts
  /\.own\.daily_brief\.pageSeconds$/, // the brief has no pages any more
  /\.own\.home_assistant\.(enabled|entities(\..*)?)$/, // on the mirror or not. The tiles are in entityCards
  /\.own\.weather\.refreshMinutes$/, // the backend decides
  /^config\.services\.context\.(refreshMinutes|refreshHours|usefulLocationWhitelist|birthdayLookaheadDays|signals\.(commute|visitors))/, // nobody reads them
  /^config\.services\.llm\.(pipeline|refreshHours|suppressRoutineRecurringEvents)$/, // nobody reads them
  /^config\.services\.travel\.(enabled|routingProfile)$/, // each service is on or off, and each way has its own means
  /^config\.services\.(routing|transport)\./, // copies of services.travel
  /^config\.system\.(fps|units|previewResolution)$/, // nobody reads them
];
// Came with the example settings. Without a key beside it nobody typed it.
const EXAMPLE_ADDRESS = 'http://homeassistant.local:8123';
// Other numbers in another grid.
const MEASURED = /\.(x|y|w|h|align|gap|id|type)$/;
const LINK = /(https?|webcals?):\/\/|^[^:]+:\//i;

const isObject = (value) => Boolean(value) && typeof value === 'object';
const at = (tree, keys) => keys.reduce((part, key) => part?.[key], tree);
const leavesOf = (value, path = []) => (isObject(value) ? Object.entries(value).flatMap(([key, part]) => leavesOf(part, [...path, key])) : [[path, value]]);
const textsIn = (tree) => leavesOf(tree).map(([, value]) => value).filter((value) => typeof value === 'string');

// All settings of parts in an old config.json, as [path, type, settings].
const partsOf = ({ gridLayout, gridLayouts, moduleSettings }) => {
  const layouts = [['config.gridLayout', gridLayout], ...Object.entries(gridLayouts ?? {}).map(([side, layout]) => [`config.gridLayouts.${side}`, layout])];
  const inLayouts = layouts.flatMap(([path, layout]) => (Array.isArray(layout?.modules) ? layout.modules : []).flatMap((part, index) => [
    [`${path}.modules.${index}`, part],
    ...(part?.type === 'module_rotator' ? part.config?.modules ?? [] : []).map((page, number) => [`${path}.modules.${index}.pages.${number}`, page]),
  ])).filter(([, part]) => isObject(part?.config)).map(([path, { type, config }]) => [path, type, type === 'module_rotator' ? { ...config, modules: undefined } : config]);
  return [...inLayouts, ...Object.entries(moduleSettings ?? {}).filter(([, config]) => isObject(config)).map(([type, config]) => ['config.moduleSettings', type, config])];
};

const lostSettings = (before, after) => {
  const { config, secrets: { secrets } } = after;
  const usual = normalizeConfig({});
  const lost = [];
  const look = (path, value, isKept) => {
    const isNothing = value === '' || value === null || value === undefined;
    if (!isNothing && !GOES_AWAY.some((pattern) => pattern.test(path)) && !isKept()) lost.push(path);
  };
  const isSecret = (value, name) => {
    const stored = textsIn(name ? secrets[name] : secrets);
    return stored.includes(`${value}`.trim()) || stored.includes(`${value}`.trim().replace(/\/+$/, ''));
  };
  // The number of a calendar holds its link, and gets another one. Without its calendar it goes.
  const isRenumbered = (number) => LINK.test(number) && (before.sources?.sources ?? []).some(({ id }) => `${number}`.startsWith(`${id}:`));
  const partsNow = (type) => Object.values(config.modules).filter((module) => module.type === type).map((module) => module.config);
  const colors = Object.values(config.services.calendars.colors);

  // A setting of a part is in one of the parts of this kind.
  const elsewhere = {
    'weather.provider': (value) => config.services.weather.provider === value,
    'weather.apiKey': (value) => isSecret(value, 'weather.openweathermap'),
    'home_assistant.url': (value) => isSecret(value, 'homeAssistant'),
    'home_assistant.token': (value) => isSecret(value, 'homeAssistant'),
    'daily_brief.maxItems': (value) => config.services.context.maxLines === value,
    // The display never had room for more than ten, whatever number was typed.
    'calendar.maxItems': (value) => partsNow('calendar').some(({ maxItems }) => maxItems === Math.min(10, value)),
    'calendar.googleClientId': (value) => config.services.google.clientId === value,
    'calendar.calendarIds': (value) => config.services.google.selectedCalendarIds.includes(value),
    'calendar.calendarColors': (value) => colors.includes(value),
    ...Object.fromEntries(['city', 'postalCode', 'country'].map((key) => [`weather.${key}`, (value) => partsNow('weather').some(({ location }) => location.includes(value))])),
    // "Hamburg, Germany" is "Hamburg, 20095, Germany" when the postal code stands in a field of its own.
    'weather.location': (value) => partsNow('weather').some(({ location }) => location.includes(value) || value.split(', ').every((word) => location.split(', ').includes(word))),
  };
  partsOf(before.config).forEach(([path, type, settings]) => leavesOf(settings).forEach(([keys, value]) => {
    if ((at(usual.moduleSettings[type], keys) ?? false) === value) return; // nobody chose it
    if (type === 'home_assistant' && keys[0] === 'url' && value === EXAMPLE_ADDRESS && !settings.token) return;
    const isInList = Array.isArray(settings[keys[0]]);
    look(`${path}.own.${type}.${keys.join('.')}`, value, () => (elsewhere[`${type}.${keys[0]}`] ?? (() => partsNow(type).some((now) => (
      isInList ? now[keys[0]].some((entry) => at(entry, keys.slice(2)) === value) : at(now, keys) === value
    ))))(value));
  }));

  const { gridLayout, gridLayouts, moduleSettings, ...rest } = before.config;
  leavesOf(rest).forEach(([keys, value]) => look(['config', ...keys].join('.'), value, () => {
    if (/(apiKey|clientSecret|baseUrl)$/i.test(keys.at(-1))) return isSecret(value);
    // Travel had one switch above both. When it was off, none of them was asked.
    if (/^services\.travel\.(transport|routing)Provider$/.test(keys.join('.')) && !rest.services.travel.enabled) return at(config, keys) === 'none';
    if (keys.at(-1) === 'provider' && rest.services.llm.baseUrl) return ['custom', value].includes(at(config, keys)); // an address of its own is an own server
    return at(config, keys) === value || isRenumbered(value) || (keys.at(-1) === 'timezone' && value === 'UTC'); // "UTC" always meant the zone of the mirror
  }));

  leavesOf(before.household).forEach(([keys, value]) => look(['household', ...keys].join('.'), value, () => (
    at(after.household, keys) === value || isRenumbered(keys[0] === 'calendarRoles' ? keys[1] : value)
  )));

  (before.sources?.sources ?? []).forEach((source, index) => leavesOf(source).forEach(([keys, value]) => {
    const now = after.sources.sources[index];
    look(['calendar-sources', index, ...keys].join('.'), value, () => {
      if (['url', 'username'].includes(keys[0])) return textsIn(secrets[`calendar.${now.id}`]).includes(value);
      // The colour in the calendar part counts more. Then this one was not on the wall either.
      if (keys[0] === 'color') return colors.includes(value) || Object.keys(config.services.calendars.colors).includes(now.id);
      return at(now, keys) === value;
    });
  }));

  leavesOf(before.secrets).forEach(([keys, value]) => look(['secrets', ...keys].join('.'), value, () => isSecret(value)));

  leavesOf(before.calendarCache ?? {}).forEach(([keys, value]) => {
    const now = at(after.calendarCache, keys);
    // A link is a password, so it is in no entry any more.
    look(['cache', ...keys].join('.'), value, () => now === value || (LINK.test(value) && typeof now === 'string'));
  });
  return lost.filter((path) => !MEASURED.test(path));
};

module.exports = { lostSettings, partsOf };

// `node --test` starts this file too, without a folder.
if (require.main === module && process.argv[2]) {
  const read = (name) => {
    const file = join(process.argv[2], name);
    return fs.existsSync(file) ? JSON.parse(new TextDecoder().decode(fs.readFileSync(file))) : {};
  };
  const before = {
    config: read('config.json'), household: read('household.json'), sources: read('calendar-sources.json'), secrets: read('secrets.json'), calendarCache: read('cache/calendar-events.json'),
  };
  // The path of a role or of a colour holds the link of its calendar.
  const withoutLink = (name) => name.replace(/:(https?|webcals?):\/\/.*?(?=(\.(role|info|work))?$)/i, ':<link>');
  const lost = lostSettings(before, toVersion2(before)).map(withoutLink);
  console.log(lost.length ? `Not in the new files:\n${lost.join('\n')}` : 'Every setting is in the new files.');
  process.exitCode = lost.length ? 1 : 0;
}
