const test = require('node:test');
const assert = require('node:assert/strict');

const read = (name) => structuredClone(require(`./fixtures/contract/${name}.json`));
const { config, secrets } = read('after');
const display = read('display');

let forDisplay;
test.before(async () => { ({ forDisplay } = await import('../src/settings/forDisplay.mjs')); });

// As the sections of GET /api/settings, laid over each other. They hold nothing that is written for the display.
const { gridLayouts, gridLayout, shown, ...tree } = config;

test('the page and the backend get the layouts that the contract shows', () => {
  assert.deepEqual(forDisplay(tree), display);
  // Only the backend has the login of Home Assistant. The page still finds out whether the wall shows the same.
  const wall = forDisplay(tree, { homeAssistant: secrets.secrets.homeAssistant });
  assert.deepEqual(wall, { system: display.system, theme: tree.theme, festive: tree.festive, scenes: null, gridLayouts, gridLayout, shown });
  assert.deepEqual(forDisplay(config, { homeAssistant: secrets.secrets.homeAssistant }), wall);
});

test('the switch for the daily question about updates is nothing for the wall', () => {
  const asks = (daily) => forDisplay({ ...tree, system: { ...tree.system, updates: { daily } } });
  assert.deepEqual([asks(true), asks(false)], [display, display]);
});

test('a house check gets the login of Home Assistant on the wall too, and the page never sees it', () => {
  const modules = { house_1: { type: 'house_check', config: { things: [{ entityId: 'lock.haustuer', name: 'Haustür' }] } } };
  const layouts = { ...tree.layouts, portrait: { gap: 8, places: [{ id: 'house_1', x: 0, y: 0, w: 12, h: 6, align: 'stretch' }] } };
  const configOf = (login) => forDisplay({ ...tree, modules, layouts }, login).gridLayout.modules[0].config;
  assert.deepEqual(configOf(), modules.house_1.config);
  assert.deepEqual(configOf({ homeAssistant: { address: 'http://ha.example:8123', value: 'geheim-ha' } }), { ...modules.house_1.config, url: 'http://ha.example:8123', token: 'geheim-ha' });
});

test('a look that is only tried out reaches the display and is no other state', () => {
  const tryOut = { mode: 'christmas', look: 'paper', until: '2026-03-18T06:04:00.000Z' };
  const tried = forDisplay({ ...tree, festive: { ...tree.festive, tryOut } });
  assert.deepEqual([tried.festive.tryOut, tried.shown], [tryOut, display.shown]);
});

const NOT_AT_NIGHT = { morning: true, day: true, night: false };
const BY_DAY = { morning: false, day: true, night: false };
const withTimes = (change = () => {}) => {
  const { value } = read('settings').sections.mirror;
  const next = { ...tree, scenes: { ...value.scenes, enabled: true }, modules: value.modules };
  change(next);
  return next;
};

test('with the times of day each tile says when it is seen, and Slides are seen when one of their pages is', () => {
  const { modules } = withTimes();
  const { scenes, gridLayouts: { portrait, landscape } } = forDisplay(withTimes());
  assert.deepEqual(scenes, { enabled: true, starts: { morning: '05:00', day: '11:00', night: '21:30' }, nightLight: 50 });
  const slides = (wanted) => wanted.modules.find(({ type }) => type === 'module_rotator');
  portrait.modules.filter(({ type }) => type !== 'module_rotator').forEach(({ id, seen }) => assert.deepEqual(seen, modules[id].seen, id));
  assert.deepEqual(slides(landscape).config.modules.map(({ type, seen }) => [type, seen]), [['weather', NOT_AT_NIGHT], ['home_assistant', BY_DAY]]);
  assert.deepEqual(slides(landscape).seen, NOT_AT_NIGHT);

  const seenAfter = (change) => slides(forDisplay(withTimes(change)).gridLayouts.landscape).seen;
  assert.deepEqual(seenAfter(({ modules: { rotator_1: { config } } }) => { config.pages = config.pages.filter(({ id }) => id === 'rotator_home_assistant_1'); }), BY_DAY);
  assert.deepEqual(seenAfter((next) => { next.modules.rotator_1.config.pages = []; }), { morning: true, day: true, night: true });
});

test('one time of day that is only shown for a while reaches the display and is no other state', () => {
  const now = { scene: 'night', until: '2026-03-18T07:04:00.000Z' };
  const held = forDisplay(withTimes(({ scenes }) => { scenes.now = now; }));
  assert.deepEqual([held.scenes.now, held.shown], [now, forDisplay(withTimes()).shown]);
  const states = [() => {}, (next) => { next.scenes.nightLight = 30; }, (next) => { next.scenes.starts.night = '22:00'; }, (next) => { next.modules.calendar_1.seen.morning = true; }];
  assert.equal(new Set([display.shown, ...states.map((change) => forDisplay(withTimes(change)).shown)]).size, states.length + 1);
});

test('switched off, the display gets what it got before there were times of day, whatever else is set', () => {
  assert.deepEqual(forDisplay(withTimes((next) => {
    Object.assign(next.scenes, { enabled: false, nightLight: 30, now: { scene: 'night', until: null } });
    next.modules.clock_1.seen.night = false;
  })), display);
});

test('every change that the wall can show is another state, the order of the keys is none', () => {
  const change = (path, value) => {
    const next = structuredClone(tree);
    const keys = path.split('.');
    keys.slice(0, -1).reduce((part, key) => part[key], next)[keys.at(-1)] = value;
    return forDisplay(next).shown;
  };
  const states = [
    change('theme.accentColor', '#FF8BC0'), change('system.timeFormat', '12h'), change('festive.birthday.enabled', false), change('layouts.landscape.gap', 15),
    change('modules.rotator_weather_1.config.displayName', 'Großmutter'), change('modules.ha_1.config.entityCards.3.name', 'Küche'), change('layouts.portrait.places.0.h', 8),
  ];
  assert.equal(new Set([display.shown, ...states]).size, states.length + 1);
  const turned = { ...tree, layouts: { landscape: tree.layouts.landscape, portrait: tree.layouts.portrait }, modules: Object.fromEntries(Object.entries(tree.modules).reverse()) };
  assert.equal(forDisplay(turned).shown, display.shown);
  assert.deepEqual(Object.keys(forDisplay(turned).gridLayouts), ['portrait', 'landscape']);
});

test('the place of a part that is no longer there stays empty, also in a part that takes turns', () => {
  const { weather_1: gone, rotator_weather_1: goneToo, ...modules } = tree.modules;
  const isLeft = ({ id }) => id !== 'weather_1' && id !== 'rotator_weather_1';
  const layouts = structuredClone(tree.layouts);
  Object.values(layouts).forEach((layout) => { layout.places = layout.places.filter(isLeft); });
  const rotator = structuredClone(modules.rotator_1);
  rotator.config.pages = rotator.config.pages.filter(isLeft);
  const expected = forDisplay({ ...tree, modules: { ...modules, rotator_1: rotator }, layouts });
  assert.notDeepEqual(layouts, tree.layouts);
  assert.notDeepEqual(rotator, modules.rotator_1);
  assert.deepEqual(forDisplay({ ...tree, modules }), expected);
});

test('a type that the backend does not know goes through as it is stored', () => {
  const modules = { ...tree.modules, tide_1: { type: 'tide', config: { harbour: 'Bremerhaven' } } };
  const layouts = { ...tree.layouts, portrait: { gap: 8, places: [{ id: 'tide_1', x: 0, y: 0, w: 6, h: 4, align: 'stretch' }] } };
  assert.deepEqual(forDisplay({ ...tree, modules, layouts }).gridLayout.modules, [{ id: 'tide_1', x: 0, y: 0, w: 6, h: 4, align: 'stretch', type: 'tide', config: { harbour: 'Bremerhaven' } }]);
});
