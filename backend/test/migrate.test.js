// The settings of an old mirror in version 2: nothing is lost, and the wall looks the same. The files themselves are in
// test/carryOver.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { readSettings } = require('../src/brief/settings');
const { normalizeHousehold } = require('../src/config/household');
const { toVersion2 } = require('../src/settings/migrate');
const { normalizeConfig } = require('../src/settings/version1');
const { cases } = require('./helpers/configCases');
const { lostSettings } = require('./helpers/lostSettings');
const { createOldHome } = require('./helpers/oldHomes');

const read = (name) => structuredClone(require(`./fixtures/contract/${name}.json`));
const home = (config, others) => ({ config, household: {}, sources: {}, secrets: {}, calendarCache: undefined, ...others });
const carry = (before) => toVersion2(structuredClone(before));
const modulesOf = (config) => carry(home(config)).config.modules;
const HOMES = Array.from({ length: 150 }, (_, index) => [`home ${index + 1}`, createOldHome(index + 1)]);

let forDisplay;
test.before(async () => { ({ forDisplay } = await import('../src/settings/forDisplay.mjs')); });
const displayOf = ({ config, secrets }) => {
  const { gridLayouts, gridLayout, shown } = forDisplay(config, { homeAssistant: secrets.secrets.homeAssistant });
  return { ...config, gridLayouts, gridLayout, shown };
};

test('the family of the contract has the files that the contract shows', () => {
  const after = carry(read('before'));
  assert.deepEqual({ ...after, config: displayOf(after) }, read('after'));
});

// ---- the wall ----

const SCREEN = { portrait: [1080, 1920], landscape: [1920, 1080] };
const NEW_GRID = { portrait: [24, 48], landscape: [30, 20] };

// Where flex_grid.dart puts a part, in pixels, as [left, top, right, bottom]. What lies outside the screen is not seen.
const edgesOf = ({ x, y, w, h }, { columns, rows, gap }, [width, height]) => {
  const [across, down] = [(width - gap) / columns, (height - gap) / rows];
  return [gap + x * across, gap + y * down, (x + w) * across, (y + h) * down].map((edge, index) => Math.min([width, height][index % 2] - (index < 2 ? 0 : gap), edge));
};

// What the display reads of a part. A part without a setting shows what is usual.
const SHOWN = {
  clock: ({ showSeconds = false }) => ({ showSeconds }),
  weather: ({ displayName, city, postalCode, country, location, lat, lon }) => ({ displayName, place: [city, postalCode, country].filter(Boolean).join(', ') || location, lat, lon }),
  calendar: ({ viewMode, maxItems, daysToShow }) => ({ viewMode, maxItems, daysToShow }),
  daily_brief: () => ({}),
  home_assistant: ({ entityCards, url, token }) => ({ entityCards, login: token ? { url, token } : 'missing' }),
  travel_time: ({ items }) => ({ items }),
};
const shownBy = ({ type, align = 'stretch', config }) => (type === 'module_rotator'
  ? { type, rotationSeconds: config.rotationSeconds, animation: config.animation, pages: config.modules.filter((page) => page.config.enabled !== false).map((page) => shownBy(page)) }
  : { type, align, shown: SHOWN[type](config) });
// The named difference: Home Assistant that is switched off is not on the mirror any more. Today the wall says there how to switch it on.
const isOnMirror = ({ type, config }) => (type === 'module_rotator' ? config.modules.some(isOnMirror) : config.enabled !== false);

const assertSameWall = (name, before, after) => Object.entries(SCREEN).forEach(([side, screen]) => {
  const [old, now] = [before[side], after[side]];
  const parts = old.modules.filter(isOnMirror);
  assert.deepEqual(now.modules.map(shownBy), parts.map(shownBy), `${name}, ${side}`);
  parts.forEach((part, index) => {
    const [from, to] = [edgesOf(part, old, screen), edgesOf(now.modules[index], now, screen)];
    // To the pixel where the old lines are also lines of the new grid. Elsewhere the next line.
    const [across, down] = NEW_GRID[side].map((count, axis) => (count % [old.columns, old.rows][axis] === 0 ? 0.01 : (screen[axis] / count) / 2 + 0.01));
    from.forEach((edge, number) => assert.ok(Math.abs(edge - to[number]) <= [across, down][number % 2], `${name}, ${side}, ${part.id}: ${from} is ${to}`));
  });
});

test('for every old file the wall shows the same parts in the same places', () => {
  Object.entries(cases).forEach(([name, config]) => {
    assertSameWall(name, normalizeConfig(structuredClone(config)).gridLayouts, displayOf(carry(home(config))).gridLayouts);
  });
  // These have parts with settings of their own, so they are compared with the file itself.
  HOMES.forEach(([name, before]) => assertSameWall(name, before.config.gridLayouts, displayOf(carry(before)).gridLayouts));
});

test('a part that hangs over the edge is as large as what was seen of it, and one outside is set up but nowhere', () => {
  const part = (id, x, y, w, h) => ({ id, type: 'clock', x, y, w, h, align: 'start', config: { showSeconds: id === 'clock_2' } });
  const { modules, layouts } = carry(home({ gridLayouts: { portrait: { columns: 4, rows: 8, gap: 40, modules: [part('clock_1', 2, 6, 4, 4), part('clock_2', 4, 0, 1, 1)] } } })).config;
  assert.deepEqual(layouts.portrait, { gap: 24, places: [{ id: 'clock_1', x: 12, y: 36, w: 12, h: 12, align: 'start' }] });
  assert.deepEqual(modules.clock_2, { type: 'clock', config: { showSeconds: true } });
});

// ---- nothing is lost ----

test('every setting of the old files is in the new ones or in the list of what goes', () => {
  assert.deepEqual(lostSettings(read('before'), carry(read('before'))), []);
  Object.entries(cases).forEach(([name, config]) => {
    // Odd values are repaired today already, so what counts is what the backend makes of the file.
    const before = home(normalizeConfig(structuredClone(config)));
    assert.deepEqual(lostSettings(before, carry(before)), [], name);
  });
  HOMES.forEach(([name, before]) => assert.deepEqual(lostSettings(before, carry(before)), [], name));
  // The example settings came with an address of Home Assistant that nobody typed.
  const example = home(JSON.parse(fs.readFileSync(path.join(__dirname, '../../configs/config.json.example'), 'utf8')));
  assert.deepEqual(lostSettings(example, carry(example)), []);
});

test('what is only written in another way is not lost, and what is really lost still is', () => {
  const before = home({
    festive: { tryOut: { mode: 'birthday', until: '2026-12-23T17:00:00.000Z' } },
    services: { travel: { enabled: false, transportProvider: 'aviationstack', routingProvider: 'openrouteservice' } },
    moduleSettings: { calendar: { maxItems: 90 }, weather: { city: 'Bremen', postalCode: '28195', country: 'Germany', location: 'Bremen, Germany' } },
  });
  const after = carry(before);
  assert.deepEqual(lostSettings(before, after), []);
  const partOf = (type) => Object.values(after.config.modules).filter((module) => module.type === type).map(({ config }) => config);
  partOf('calendar').forEach((config) => { config.maxItems = 5; });
  partOf('weather').forEach((config) => { config.location = 'Bremen, 28195'; });
  after.config.services.travel.transportProvider = 'aviationstack';
  const kinds = new Set(lostSettings(before, after).map((path) => path.split('.').slice(-2).join('.')));
  assert.deepEqual([...kinds].sort(), ['calendar.maxItems', 'travel.transportProvider', 'weather.location']);
});

test('two weather parts and two calendars keep their own settings, also with the same name in both layouts', () => {
  const weather = (id, city, x) => ({ id, type: 'weather', x, y: 0, w: 2, h: 2, align: 'stretch', config: { provider: 'open-meteo', city, postalCode: '', country: '', location: '', displayName: city, lat: city.length, lon: 1.5 } });
  const calendar = (id, maxItems, x) => ({ id, type: 'calendar', x, y: 2, w: 2, h: 2, align: 'stretch', config: { viewMode: 'list', maxItems, daysToShow: 3 } });
  const { modules, layouts } = carry(home({
    moduleSettings: { weather: { ...weather('', 'Bremen').config }, calendar: { maxItems: 8, viewMode: 'day_cards', daysToShow: 7 } },
    gridLayouts: {
      portrait: { columns: 4, rows: 8, gap: 8, modules: [weather('weather_1', 'Bremen', 0), weather('weather_2', 'Lissabon', 2), calendar('calendar_1', 4, 0), calendar('calendar_1', 6, 2)] },
      landscape: { columns: 6, rows: 4, gap: 8, modules: [weather('weather_1', 'Rom', 0), weather('weather_2', 'Lissabon', 2), { ...calendar('weather_3', 4, 4), id: 'calendar_1', type: 'clock', config: {} }] },
    },
  })).config;
  assert.deepEqual(Object.fromEntries(Object.entries(modules).map(([id, { type, config }]) => [id, type === 'weather' ? [config.location, config.lat] : config.maxItems ?? type])), {
    weather_1: ['Bremen', 6], weather_2: ['Lissabon', 8], calendar_1: 4, calendar_2: 6, weather_3: ['Rom', 3], clock_1: 'clock',
    calendar_3: 8, // set up for calendars, and no calendar on the mirror has it
  });
  assert.deepEqual(layouts.landscape.places.map(({ id }) => id), ['weather_3', 'weather_2', 'clock_1']);
});

test('the same part twice on one side is two parts, on both sides it is one', () => {
  const clock = (x) => ({ id: 'clock_1', type: 'clock', x, y: 0, w: 1, h: 1, align: 'start', config: { showSeconds: true } });
  const { modules, layouts } = carry(home({ gridLayouts: { portrait: { columns: 4, rows: 8, modules: [clock(0), clock(2)] }, landscape: { columns: 6, rows: 4, modules: [clock(0)] } } })).config;
  assert.deepEqual(Object.values(layouts).map(({ places }) => places.map(({ id }) => id)), [['clock_1', 'clock_2'], ['clock_1']]);
  assert.deepEqual(Object.keys(modules), ['clock_1', 'clock_2']);
});

test('carrying over what is carried over changes nothing', () => {
  [['contract', read('before')], ...HOMES].forEach(([name, before]) => {
    const once = carry(before);
    assert.deepEqual(carry(once), once, name);
  });
});

test('a place of its own takes no town, no name and no coordinates from another part', () => {
  const part = (config) => ({ gridLayout: { modules: [{ id: 'weather_1', type: 'weather', x: 0, y: 0, w: 1, h: 1, config }] } });
  const placeIn = (config) => modulesOf(config).weather_1.config;
  const bremen = { provider: 'open-meteo', city: 'Bremen', postalCode: '', country: 'Deutschland', location: 'Bremen', displayName: 'Zuhause', lat: 53.1, lon: 8.8 };
  // Nobody can say where a town without coordinates is, so its name is looked up.
  assert.deepEqual(placeIn({ ...part({ city: 'Rom' }), moduleSettings: { weather: bremen } }), { displayName: '', location: 'Rom', lat: null, lon: null });
  assert.deepEqual(placeIn(part({ city: 'Rom' })), { displayName: '', location: 'Rom', lat: null, lon: null });
  assert.deepEqual(placeIn({ ...part({ displayName: 'Oma' }), moduleSettings: { weather: bremen } }), { displayName: 'Oma', location: 'Bremen, Deutschland', lat: 53.1, lon: 8.8 });
  // Both numbers are of the town before (a known defect). Which one is wrong only the family knows.
  assert.equal(placeIn(part({ ...bremen, lat: 52.52, lon: 13.41 })).lat, 52.52);
});

test('OpenWeather was asked by the name of the place, so its coordinates do not count', () => {
  const { config, secrets } = carry(home({ moduleSettings: { weather: { provider: 'openweathermap', apiKey: 'geheim-wetter', city: 'Bremen', country: 'Deutschland', lat: 52.52, lon: 13.41 } } }));
  assert.equal(config.services.weather.provider, 'openweathermap');
  assert.deepEqual(config.modules.weather_1.config, { displayName: '', location: 'Bremen, Deutschland', lat: null, lon: null });
  assert.equal(secrets.secrets['weather.openweathermap'].value, 'geheim-wetter');
});

test('Home Assistant that is switched off stays set up and leaves the mirror, with the rotator that showed nothing else', () => {
  const off = { enabled: false, url: 'http://ha.example.org:8123/', token: 'geheim-ha', entityCards: [{ entityId: 'light.flur' }] };
  const { config, secrets } = carry(home({
    gridLayout: {
      modules: [
        { id: 'ha_1', type: 'home_assistant', x: 0, y: 0, w: 2, h: 2, config: off },
        { id: 'rotator_1', type: 'module_rotator', x: 0, y: 2, w: 2, h: 2, config: { modules: [{ id: 'ha_page', type: 'home_assistant', config: off }] } },
        { id: 'rotator_2', type: 'module_rotator', x: 0, y: 4, w: 2, h: 2, config: { modules: [{ id: 'ha_page_2', type: 'home_assistant', config: off }, { id: 'clock_1', type: 'clock', config: {} }] } },
      ],
    },
  }));
  assert.deepEqual(config.layouts.portrait.places.map(({ id }) => id), ['rotator_2']);
  assert.deepEqual(config.modules.rotator_2.config.pages.map(({ id }) => id), ['clock_1']);
  assert.deepEqual(config.modules.ha_1.config.entityCards.map(({ entityId }) => entityId), ['light.flur']);
  assert.deepEqual(secrets.secrets.homeAssistant, { value: 'geheim-ha', address: 'http://ha.example.org:8123', user: '' });
});

test('Home Assistant without a tile of its own takes those of its type, which are also its login', () => {
  const settings = { url: 'http://ha.example.org:8123', token: 'geheim-ha', entityCards: [{ entityId: 'light.flur' }] };
  const { config, secrets } = carry(home({
    moduleSettings: { home_assistant: settings },
    gridLayout: { modules: [{ id: 'ha_1', type: 'home_assistant', x: 0, y: 0, w: 2, h: 2, config: { enabled: true, url: '', token: '', entities: [], entityCards: [] } }] },
  }));
  assert.deepEqual(Object.entries(config.modules).map(([id, module]) => [id, module.config.entityCards.length]), [['ha_1', 1]]);
  assert.deepEqual(secrets.secrets.homeAssistant, { value: 'geheim-ha', address: 'http://ha.example.org:8123', user: '' });
});

test('the address of Home Assistant that every new mirror brings along is none that somebody gave', () => {
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '../../configs/config.json.example'), 'utf8'));
  assert.ok(shipped.moduleSettings.home_assistant.url);
  assert.equal(carry(home(shipped)).secrets.secrets.homeAssistant, undefined);
});

test('a new mirror has no tiles of things that nobody has at home', () => {
  const { modules } = carry(home(JSON.parse(fs.readFileSync(path.join(__dirname, '../../configs/config.json.example'), 'utf8')))).config;
  const { config } = Object.values(modules).find(({ type }) => type === 'home_assistant');
  assert.deepEqual(config.entityCards, []);
});

test('a rotator with a fourth page keeps it as a part that stands nowhere', () => {
  const pages = ['clock', 'daily_brief', 'calendar', 'calendar'].map((type, index) => ({ id: `page_${index + 1}`, type, config: type === 'calendar' ? { maxItems: index + 4 } : {} }));
  const modules = modulesOf({ gridLayout: { modules: [{ id: 'rotator_1', type: 'module_rotator', x: 0, y: 0, w: 1, h: 1, config: { modules: pages } }] } });
  assert.deepEqual(modules.rotator_1.config.pages.map(({ id }) => id), ['page_1', 'page_2', 'page_3']);
  assert.equal(modules.page_4.config.maxItems, 7);
});

// ---- the calendars ----

test('no link of a calendar is outside secrets.json, and every number names a calendar that exists', () => {
  const { createHash } = require('node:crypto');
  const hash = (path) => createHash('sha256').update(path).digest('hex').slice(0, 8);
  HOMES.forEach(([name, before]) => {
    const { secrets, ...files } = carry(before);
    assert.ok(!JSON.stringify(files).includes('geheim'), name);
    const known = new Set(['familie@group.calendar.google.com', 'lena@example.com', ...before.sources.sources.flatMap(({ id, type }) => (
      type === 'ics' ? [id] : [id, `${id}:${hash('/dav/eins/')}`, `${id}:${hash('/dav/zwei/')}`]))]);
    const { household: { members, calendarRoles }, config: { services: { context, calendars } }, calendarCache } = files;
    const numbers = [
      ...members.flatMap(({ calendarIds }) => calendarIds), ...Object.keys(calendarRoles), ...context.briefIncludedCalendarIds, ...context.briefExcludedCalendarIds,
      ...Object.keys(calendars.colors), ...calendarCache.calendars.map(({ id }) => id), ...calendarCache.events.map(({ calendarId }) => calendarId),
    ];
    assert.deepEqual(numbers.filter((number) => !known.has(number)), [], name);
    // As many as before: no two calendars became one.
    assert.deepEqual(members.map(({ calendarIds }) => calendarIds.length), before.household.members.map(({ calendarIds }) => calendarIds.length), name);
    assert.equal(Object.keys(calendarRoles).length, Object.keys(before.household.calendarRoles).length, name);
  });
});

test('a calendar whose link was changed gets its owner and its colour back, unless it has new ones', () => {
  const source = (id, more) => ({ id, type: 'ics', name: '', url: `https://example.org/${id}/geheim-neu.ics`, ...more });
  const old = (id) => `${id}:https://example.org/${id}/geheim-alt.ics`;
  const now = (id) => `${id}:https://example.org/${id}/geheim-neu.ics`;
  const role = (name) => ({ role: name, info: null, work: false });
  const { config, household } = carry(home({
    moduleSettings: { calendar: { calendarColors: { [old('schule')]: '#111111', [old('verein')]: '#222222', [old('muell')]: '#333333', [now('muell')]: '#444444', [old('weg')]: '#555555' } } },
    services: { context: { briefExcludedCalendarIds: [old('schule'), old('weg')] } },
  }, {
    sources: { sources: [source('schule'), source('verein', { color: '#666666' }), source('muell')] },
    household: {
      members: [{ id: 'mia', calendarIds: [old('schule'), old('muell')] }, { id: 'ben', calendarIds: [now('muell'), old('weg')] }],
      calendarRoles: { [old('schule')]: role('person'), [old('muell')]: role('person'), [now('muell')]: role('shared'), [old('weg')]: role('ignore') },
    },
  }));
  assert.deepEqual(household.members.map(({ calendarIds }) => calendarIds), [['schule'], ['muell']]);
  assert.deepEqual(household.calendarRoles, { schule: { ...role('person'), mayLeave: false }, muell: { ...role('shared'), mayLeave: false } });
  assert.deepEqual(config.services.calendars.colors, { schule: '#111111', verein: '#666666', muell: '#444444' });
  assert.deepEqual(config.services.context.briefExcludedCalendarIds, ['schule']);
});

test('a calendar that the brief shows today is not hidden because the ones with a role are gone', () => {
  // The old lists of the brief count until the first calendar has a role. Here only a calendar has one that was removed later.
  const leftOut = ({ config, household }) => Object.keys(readSettings({
    config: { ...config, moduleSettings: {} }, household: normalizeHousehold(household), calendarIds: ['schule'],
  }).household.calendarRoles).includes('schule');
  const context = { briefCalendarMode: 'include_selected', briefIncludedCalendarIds: ['lena@example.com'] };
  const sources = { sources: [{ id: 'schule', type: 'ics', url: 'https://example.org/schule.ics' }] };
  const roles = { calendarRoles: { 'weg:https://example.org/weg.ics': { role: 'ignore', info: null, work: false } } };
  const before = home(normalizeConfig({ services: { context } }), { sources, household: roles });
  assert.deepEqual([leftOut(before), leftOut(carry(before))], [false, false]);
  // Nobody has said whose calendar is whose, so the lists go on.
  const untouched = { ...before, household: {} };
  assert.deepEqual([leftOut(untouched), leftOut(carry(untouched))], [true, true]);
});

test('an answer about an entry without a UID still finds its entry, also in a series', () => {
  const url = 'http://127.0.0.1:8080/geheim.ics';
  const match = { scope: 'entry', title: 'Papier', start: '2026-03-19' };
  const idOf = (place) => `muell:muell:muell:${url}:${place}`;
  const { config, calendarCache } = carry(home({
    services: { context: { eventHintRules: [
      { id: 'a', match: { ...match, id: idOf('1') }, skip: true },
      { id: 'b', match: { ...match, id: idOf('2:2026-03-19T08:00:00') }, skip: true },
      { id: 'c', match: { scope: 'series', uid: idOf('3:20260319') }, skip: true },
      { id: 'd', match: { ...match, id: 'muell:uid@example.org' }, skip: true },
    ] } },
  }, {
    sources: { sources: [{ id: 'muell', type: 'ics', url }] },
    calendarCache: { calendars: [{ id: `muell:${url}`, sourceId: 'muell', summary: url }], events: [{ id: idOf('1'), sourceId: 'muell', calendarId: `muell:${url}`, calendarSummary: url, htmlLink: url }], sources: [{ id: 'muell', name: url }] },
  }));
  assert.deepEqual(config.services.context.eventHintRules.map((rule) => rule.match.id ?? rule.match.uid), [
    'muell:muell:muell:1', 'muell:muell:muell:2:2026-03-19T08:00:00', 'muell:muell:muell:3:20260319', 'muell:uid@example.org',
  ]);
  assert.deepEqual(calendarCache, {
    calendars: [{ id: 'muell', sourceId: 'muell', summary: '127.0.0.1:8080' }],
    events: [{ id: 'muell:muell:muell:1', sourceId: 'muell', calendarId: 'muell', calendarSummary: '127.0.0.1:8080', htmlLink: '' }],
    sources: [{ id: 'muell', name: '127.0.0.1:8080' }],
  });
});

// ---- services and keys ----

test('a key stays with the service that it was entered for', () => {
  const secretsFor = (llm, secrets = { llm: { apiKey: 'geheim' } }) => {
    const { config, secrets: { secrets: stored } } = carry(home({ services: { llm } }, { secrets }));
    return [config.services.llm.provider, Object.fromEntries(Object.entries(stored).map(([name, { value, address }]) => [name, [value, address]]))];
  };
  assert.deepEqual(secretsFor({ provider: 'google', baseUrl: '' }), ['google', { 'ai.google': ['geheim', ''] }]);
  assert.deepEqual(secretsFor({ provider: 'openai', baseUrl: 'https://api.openai.com/v1/' }), ['openai', { 'ai.openai': ['geheim', ''] }]);
  // OpenAI has no address of its own any more, so another address is an own server. Its key must not go to OpenAI.
  assert.deepEqual(secretsFor({ provider: 'openai', baseUrl: 'https://ai.example.org/v1/' }), ['custom', { 'ai.custom': ['geheim', 'https://ai.example.org/v1'] }]);
  assert.deepEqual(secretsFor({ provider: 'custom', baseUrl: 'https://api.openai.com/v1' }), ['custom', { 'ai.custom': ['geheim', 'https://api.openai.com/v1'] }]);
  assert.deepEqual(secretsFor({ provider: 'custom', baseUrl: '' }, {}), ['custom', { 'ai.custom': ['', 'http://127.0.0.1:11434/v1'] }]);
  assert.deepEqual(secretsFor({ provider: 'anthropic', baseUrl: 'http://ai.example.org/v1' }), ['anthropic', { 'ai.custom': ['', 'http://ai.example.org/v1'], 'ai.anthropic': ['geheim', ''] }]);
});

test('keys that still stand in config.json move to secrets.json, where the stored ones count more', () => {
  const config = { services: {
    google: { clientSecret: 'old-google' }, llm: { provider: 'openai', apiKey: 'old-ai' }, transport: { apiKey: 'old-flights' }, routing: { apiKey: 'old-ors' }, travel: { googleRoutesApiKey: 'old-google-routes' },
  } };
  const valuesOf = (secrets) => {
    const after = carry(home(config, { secrets }));
    assert.ok(!JSON.stringify(after.config).includes('old-'));
    return Object.fromEntries(Object.entries(after.secrets.secrets).map(([name, { value }]) => [name, value]));
  };
  assert.deepEqual(valuesOf({}), { 'google.clientSecret': 'old-google', 'ai.openai': 'old-ai', 'flights.aviationstack': 'old-flights', 'routes.openrouteservice': 'old-ors', 'routes.google': 'old-google-routes' });
  assert.equal(valuesOf({ llm: { apiKey: 'new-ai' } })['ai.openai'], 'new-ai');
});

test('an old config.json that was put back by hand takes no key away that was entered after the update', () => {
  const config = { services: { llm: { provider: 'custom', baseUrl: 'http://ai.example.org/v1' }, travel: { routingBaseUrl: 'https://ors.example.org' } } };
  const stored = {
    'ai.custom': { value: 'geheim-ai', address: 'http://ai.example.org/v1', user: '' },
    'routes.openrouteservice': { value: 'geheim-ors', address: 'https://ors.example.org', user: '' },
    'calendar.schule': { value: '', address: 'https://example.org/geheim.ics', user: '' },
  };
  const { secrets, sources } = carry(home(config, {
    sources: { sources: [{ id: 'schule', type: 'ics', name: 'Schule', enabled: true, ownerEmails: [] }] }, secrets: { version: 2, secrets: stored },
  }));
  assert.deepEqual(secrets.secrets, stored);
  assert.deepEqual(sources.sources.map(({ id }) => id), ['schule']);
});

test('travel that is switched off asks nobody and keeps its keys', () => {
  const travel = { enabled: false, transportProvider: 'aviationstack', routingProvider: 'openrouteservice', routingBaseUrl: 'https://ors.example.org', closestTrainStation: 'Bremen Hbf' };
  const { config, secrets } = carry(home({ services: { travel } }, { secrets: { transport: { apiKey: 'geheim-flug' }, routing: { apiKey: 'geheim-ors' } } }));
  assert.deepEqual([config.services.travel.transportProvider, config.services.travel.routingProvider, config.services.travel.closestTrainStation], ['none', 'none', 'Bremen Hbf']);
  assert.deepEqual(secrets.secrets, { 'flights.aviationstack': { value: 'geheim-flug', address: '', user: '' }, 'routes.openrouteservice': { value: 'geheim-ors', address: 'https://ors.example.org', user: '' } });
});

test('the festive days keep what was chosen, and the note about birthdays has a switch of its own', () => {
  const festiveFor = (christmas, others) => carry(home({ festive: { christmas, tryOut: { mode: 'christmas', look: 'paper', until: '2026-12-23T17:00:00.000Z' }, ...others } })).config.festive;
  const chosen = { enabled: false, from: '12-06', to: '01-06', look: 'paper' };
  assert.deepEqual(festiveFor(chosen), { christmas: chosen, birthday: { enabled: true }, animations: false });
  assert.deepEqual(festiveFor({ ...chosen, from: '99-99' }, { birthday: { enabled: false } }), { christmas: { ...chosen, from: '12-23', to: '12-27' }, birthday: { enabled: false }, animations: false });

  const { config } = carry(home({ festive: { christmas: chosen }, services: { context: { signals: { birthdays: false } } } }));
  assert.deepEqual([config.festive.birthday.enabled, config.services.context.signals.birthdays], [true, false]);
});

test('the language stays the one that was meant', () => {
  assert.deepEqual(['de', 'DE', 'de-AT', 'de_CH', 'en', 'fr', null].map((displayLocale) => carry(home({ system: { displayLocale } })).config.system.displayLocale), ['de', 'de', 'de', 'de', 'en', 'en', 'en']);
});

test('one odd value costs nothing but itself', () => {
  const before = read('before');
  const signals = Object.fromEntries(['travel', 'birthdays', 'household', 'nextEvent', 'highlights'].map((signal) => [signal, true]));
  const { config, household } = carry({ ...before, config: { ...before.config, services: { ...before.config.services, context: [] } } });
  const { context, ...services } = read('after').config.services;
  assert.deepEqual([config.services.context.signals, household], [signals, read('after').household]);
  assert.deepEqual({ ...config.services, context }, { ...services, context });
});

test('the time zone that nobody has chosen becomes none', () => {
  const zoneFor = (timezone) => carry(home({ system: { timezone } })).config.system.timezone;
  assert.deepEqual(['UTC', 'auto', '', 'Mond/Krater', 'Etc/UTC', 'Europe/Berlin'].map(zoneFor), ['', '', '', '', 'Etc/UTC', 'Europe/Berlin']);
});
