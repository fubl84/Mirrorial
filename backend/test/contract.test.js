// Keeps the files of the contract true (test/fixtures/contract/README.md). Backend and page are tested against them.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { normalizeConfig } = require('../src/settings/version1');
const { normalizeHousehold } = require('../src/config/household');
const { normalizeCalendarSource } = require('../src/calendar/source');
const { SECTIONS } = require('../src/settings/sections');

const read = (name) => structuredClone(require(`./fixtures/contract/${name}.json`));
const [before, after, settings, display, state, answers, times] = ['before', 'after', 'settings', 'display', 'state', 'answers', 'scenes'].map(read);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  return isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
};
const revisionOf = (value) => createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex').slice(0, 16);
const shownOf = (value) => Buffer.from(JSON.stringify(sorted(value)))
  .reduce((hash, byte) => Math.imul(hash ^ byte, 0x01000193) >>> 0, 0x811c9dc5).toString(16).padStart(8, '0');

// Lays one part of the tree over another. No setting may be in both.
const join = (tree, part, path = '') => Object.entries(part).reduce((all, [key, value]) => {
  if (!(key in all)) return { ...all, [key]: value };
  assert.ok(isObject(all[key]) && isObject(value), `${path}/${key} is in two sections`);
  return { ...all, [key]: join(all[key], value, `${path}/${key}`) };
}, tree);
const values = Object.values(settings.sections).map(({ value }) => value);
const tree = values.reduce((all, value) => join(all, value), {});

test('the old files are as the backend of today writes them', () => {
  const read1 = normalizeConfig(before.config);
  const { landscape } = before.config.gridLayouts;
  const [oma] = landscape.modules.find(({ type }) => type === 'module_rotator').config.modules;
  // The one difference: at the next save the second weather would get the place of the first one. The update has to save it.
  const [spoiled] = read1.gridLayouts.landscape.modules.find(({ type }) => type === 'module_rotator').config.modules;
  assert.deepEqual([oma.config.displayName, spoiled.config.displayName], ['Oma', 'Bremen']);
  spoiled.config = oma.config;
  assert.deepEqual(Object.fromEntries(Object.keys(before.config).map((key) => [key, read1[key]])), before.config);
  assert.deepEqual(normalizeHousehold(before.household), { ...before.household, bins: [] }); // they came with version 2.1
  assert.deepEqual(before.sources.sources.map(normalizeCalendarSource), before.sources.sources);
});

test('the sections are the new files, every setting is in one of them', () => {
  const { version, services, gridLayouts, gridLayout, shown, ...config } = after.config;
  const { eventHintRules, rules, ...context } = services.context;
  assert.equal(version, settings.version);
  assert.deepEqual([eventHintRules.length, rules.alwaysShow], [2, ['Zahnarzt']]); // the section `rules` has routes of its own
  // The times of day came with version 2.2. The files know nothing of them, and then they are switched off.
  const { scenes, modules, system: { updates, ...system }, ...others } = tree;
  assert.equal(scenes.enabled, false);
  assert.deepEqual(updates, { daily: true }); // the updates came with version 2.3
  Object.values(modules).forEach(({ type, seen }) => assert.deepEqual(seen, settings.moduleTypes[type].seen, type));
  const withoutTimes = Object.fromEntries(Object.entries(modules).map(([id, { type, config: own }]) => [id, { type, config: own }]));
  assert.deepEqual({ ...others, system, modules: withoutTimes }, { ...config, services: { ...services, context }, household: after.household, sources: after.sources.sources });
});

test('a revision is the hash of its section', () => {
  const sections = [settings, ...answers.map(({ answer }) => answer)].flatMap((answer) => Object.entries(answer.sections ?? {}));
  assert.ok(sections.length > 6);
  sections.forEach(([name, { revision, value }]) => assert.equal(revision, revisionOf(value), name));
});

test('the page learns that a secret is stored, and nothing of the secret', () => {
  const { secrets } = after.secrets;
  const known = Object.entries(settings.secrets);
  assert.deepEqual(Object.keys(secrets).filter((name) => !settings.secrets[name]), []);
  known.forEach(([name, saved]) => {
    const secret = secrets[name];
    if (!secret) return assert.equal(saved, false, name);
    const host = name.startsWith('calendar.') ? new URL(secret.address).host : secret.address;
    return assert.deepEqual(saved, { host, user: secret.user }, name);
  });
  assert.deepEqual(known.map(([name]) => name).filter((name) => name.startsWith('calendar.')), tree.sources.map(({ id }) => `calendar.${id}`));

  assert.equal(JSON.stringify(secrets).match(/geheim-/g).length, 10); // five keys, four links and one password
  [settings, display, state, after.calendarCache, after.household, after.sources, ...answers.map(({ answer }) => answer)]
    .forEach((answer) => assert.ok(!JSON.stringify(answer).includes('geheim-')));
});

test('every number of a calendar names a calendar', () => {
  const { household, sources, services } = tree;
  const numbers = new Set([...after.calendarCache.calendars, ...sources].map(({ id }) => id));
  const used = [
    ...Object.keys(household.calendarRoles), ...household.members.flatMap(({ calendarIds }) => calendarIds), ...Object.keys(services.calendars.colors),
    ...services.google.selectedCalendarIds, ...services.context.briefExcludedCalendarIds, ...after.calendarCache.events.map(({ calendarId }) => calendarId),
  ];
  assert.deepEqual(used.filter((id) => !numbers.has(id)), []);
  const [training] = after.calendarCache.calendars.filter(({ summary }) => summary === 'Training Bambini');
  const path = '/remote.php/dav/calendars/jonas/training-bambini/';
  assert.equal(training.id, `calendar_source_5:${createHash('sha256').update(path).digest('hex').slice(0, 8)}`);
});

test('the rule for one entry still finds it', () => {
  [before, after].forEach(({ config, calendarCache }) => {
    const { match } = config.services.context.eventHintRules.find(({ id }) => id === 'rule_papier');
    assert.equal(calendarCache.events.find(({ id }) => id === match.id)?.title, 'Papiertonne');
  });
});

const GRID = { portrait: { columns: 24, rows: 48 }, landscape: { columns: 30, rows: 20 } };

test('the parts lie in the grid and not over each other', () => {
  Object.entries(tree.layouts).forEach(([side, { places }]) => {
    const { columns, rows } = GRID[side];
    const taken = new Map();
    places.forEach(({ id, x, y, w, h }) => {
      assert.ok(tree.modules[id], `${id} is a module`);
      assert.ok(x >= 0 && y >= 0 && x + w <= columns && y + h <= rows, `${id} is inside`);
      for (let cell = 0; cell < w * h; cell += 1) {
        const at = `${x + (cell % w)}|${y + Math.floor(cell / w)}`;
        assert.equal(taken.get(at), undefined, `${id} at ${at}`);
        taken.set(at, id);
      }
    });
  });
  Object.values(tree.modules).flatMap(({ config }) => config.pages ?? []).forEach(({ id }) => assert.notEqual(tree.modules[id]?.type ?? 'module_rotator', 'module_rotator'));
});

test('the display gets the same layouts, each part with its settings', () => {
  const { shown, scenes, ...rest } = display;
  assert.equal(scenes, null);
  assert.equal(shown, shownOf(rest), 'and it is as it was before there were times of day');
  const { updates, ...system } = tree.system;
  assert.deepEqual([display.system, display.theme, display.festive], [system, tree.theme, tree.festive]);
  assert.deepEqual(display.gridLayout, display.gridLayouts.portrait);

  const configOf = ({ type, config: { pages, ...config } }) => {
    if (type === 'home_assistant') return { ...config, enabled: true, entities: config.entityCards.map(({ entityId }) => entityId) };
    if (!pages) return config;
    return { ...config, modules: pages.map(({ id, align }) => ({ id, align, type: tree.modules[id].type, config: configOf(tree.modules[id]) })) };
  };
  Object.entries(tree.layouts).forEach(([side, { gap, places }]) => assert.deepEqual(display.gridLayouts[side], {
    ...GRID[side], gap, modules: places.map((place) => ({ ...place, type: tree.modules[place.id].type, config: configOf(tree.modules[place.id]) })),
  }));

  // In the file the tiles have the address and the token too, and `shown` is the same.
  const { gridLayouts, gridLayout } = after.config;
  const { address: url, value: token } = after.secrets.secrets.homeAssistant;
  const [wall, picture] = [gridLayouts, display.gridLayouts].map(({ portrait }) => portrait.modules.find(({ type }) => type === 'home_assistant').config);
  assert.deepEqual(wall, { ...picture, url, token });
  assert.equal(after.config.shown, shown);
  assert.deepEqual(gridLayout, gridLayouts.portrait);
});

// As in display_app/lib/widgets/flex_grid.dart.
const rectanglesOf = ({ columns, rows, gap, modules }, { width, height }) => Object.fromEntries(modules.map(({ id, x, y, w, h }) => {
  const [stepX, stepY] = [(width - gap) / columns, (height - gap) / rows];
  return [id, [gap + x * stepX, gap + y * stepY, w * stepX - gap, h * stepY - gap].map((pixels) => Math.round(pixels * 100) / 100)];
}));

test('nothing on the wall moves with the update', () => {
  const screens = { portrait: { width: 1080, height: 1920 }, landscape: { width: 1920, height: 1080 } };
  Object.entries(screens).forEach(([side, screen]) => {
    assert.deepEqual(rectanglesOf(after.config.gridLayouts[side], screen), rectanglesOf(before.config.gridLayouts[side], screen));
  });
});

test('a new part starts with every setting of its type and is never smaller than the smallest', () => {
  Object.values(tree.modules).forEach(({ type, config }) => assert.deepEqual(Object.keys(config).sort(), Object.keys(settings.moduleTypes[type].config).sort(), type));
  Object.entries(settings.moduleTypes).forEach(([type, { size, smallest }]) => Object.entries(GRID).forEach(([side, { columns, rows }]) => {
    assert.ok(smallest[side].w <= size[side].w && smallest[side].h <= size[side].h && size[side].w <= columns && size[side].h <= rows, `${type} ${side}`);
  }));
});

test('the state has all ten services in words that the page knows', () => {
  assert.deepEqual(state.connections.map(({ id }) => id).sort(), [
    'ai', 'aviationStack', 'brightSky', 'googleCalendar', 'googleRoutes', 'homeAssistant', 'openHolidays', 'openRouteService', 'transitous', 'weather',
  ]);
  state.connections.forEach(({ id, state: word, code }) => {
    assert.ok(['works', 'not_asked', 'problem', 'key_unused', 'no_key', 'off'].includes(word), id);
    assert.equal(code !== null, word === 'problem', id);
  });
  assert.equal(state.mirror.shown, display.shown); // the wall is up to date
});

test('the examples of the times of day are settings that can be stored, except for the edits by hand', () => {
  const { value } = settings.sections.mirror;
  times.forEach(({ name, starts, scene }) => {
    const problems = SECTIONS.mirror.problems({ ...value, scenes: { ...value.scenes, starts } }, '');
    assert.equal(problems.length, name.includes('edit by hand') ? 1 : 0, name);
    assert.ok(scene in starts, name);
  });
  assert.equal(new Set(times.map(({ name }) => name)).size, times.length);
});

const isThere = (path) => path.slice(1).split('/').map((key) => key.replaceAll('~1', '/').replaceAll('~0', '~'))
  .reduce((part, key) => (Array.isArray(part) ? part.find(({ id, entityId }) => (id ?? entityId) === key) : part?.[key]), tree) !== undefined;

test('the short answers speak of settings, states and secrets that exist', () => {
  const paths = answers.flatMap(({ answer }) => (Array.isArray(answer) ? answer : answer.states?.flatMap(({ changes }) => changes) ?? [])).map(({ path }) => path);
  assert.ok(paths.length > 5);
  assert.deepEqual(paths.filter((path) => !isThere(path)), []);

  answers.filter(({ request }) => request.path === '/api/settings').forEach(({ request }) => Object.entries(request.body).forEach(([name, { revision }]) => {
    assert.equal(revision, settings.sections[name].revision);
  }));
  const named = answers.flatMap(({ answer, request }) => [...Object.keys(answer.secrets ?? {}), ...(answer.states ?? []).flatMap(({ secrets }) => secrets), ...(/^\/api\/secrets\/(.*)/.exec(request.path)?.slice(1) ?? [])]);
  assert.deepEqual(named.filter((name) => !(name in settings.secrets)), []);
});
