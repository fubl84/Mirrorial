import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createSettings } from '../src/settings/createSettings.js';
import { getAt } from '../src/settings/paths.js';
import { contract } from './helpers/contract.js';
import { createSteps } from '../src/pages/mirror/steps.js';
import { hangBack, hangUp, hangUpNew, placesAt, rowsAt, setUpBefore, sideOf, takeOff, throwAway, withFirstParts } from '../src/pages/mirror/parts.js';

// Undo and redo of the Mirror page, and what happens to the settings of a part that is taken off. Without a browser.

const FONT = '/theme/fontSizeBase';
const GAP = '/layouts/portrait/gap';
const PRE = '/modules/clock_1/config/format24h';
const NAME = '/household/members/member_4/name';

// Two devices with one mirror.
let stored;
const api = {
  get: async () => structuredClone(stored),
  put: async (_, body) => {
    Object.entries(body).forEach(([name, { value }]) => { stored.sections[name] = { value, revision: `${stored.sections[name].revision}+` }; });
    return { sections: Object.fromEntries(Object.keys(body).map((name) => [name, stored.sections[name]])), newest: 9 };
  },
};
const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
let settings;
let steps;
let time;
beforeEach(async () => {
  stored = structuredClone(contract('settings'));
  time = 0;
  settings = createSettings({ api, storage });
  steps = createSteps(settings, () => time);
  await settings.load();
});
const at = (path) => getAt(settings.get().draft, path);
const set = (path, value, after = 5000) => {
  time += after;
  settings.set(path, value);
};
const count = () => [steps.get().done.length, steps.get().undone.length];

test('a step back and forward again, in the order in which it was done', () => {
  const [font, gap] = [at(FONT), at(GAP)];
  set(FONT, 22);
  set(GAP, 18);
  steps.undo();
  assert.deepEqual([at(FONT), at(GAP), count()], [22, gap, [1, 1]]);
  steps.undo();
  assert.deepEqual([at(FONT), at(GAP), count()], [font, gap, [0, 2]]);
  assert.equal(steps.undo(), null);
  assert.deepEqual(settings.get().changes, []);
  steps.redo();
  assert.deepEqual([at(FONT), at(GAP), count()], [22, gap, [1, 1]]);
  set(GAP, 20);
  assert.deepEqual(count(), [2, 0], 'something new ends the way forward');
});

test('letters that are typed one after the other are one step, two moves in a row are two', () => {
  set(FONT, 1, 100);
  set(FONT, 17, 100);
  assert.deepEqual(count(), [1, 0]);
  steps.begin();
  set(FONT, 19, 100);
  assert.deepEqual(count(), [2, 0]);
  steps.undo();
  assert.equal(at(FONT), 17);
});

test('other pages are no steps here', () => {
  set(NAME, 'Benno');
  assert.deepEqual(count(), [0, 0]);
});

test('what another device has saved in the meantime stays', async () => {
  set(FONT, 22);
  stored.sections.mirror = { value: { ...stored.sections.mirror.value, theme: { ...stored.sections.mirror.value.theme, primaryColor: '#123456' } }, revision: 'other' };
  await settings.load();
  assert.deepEqual([at('/theme/primaryColor'), at(FONT), count()], ['#123456', 22, [1, 0]]);
  steps.undo();
  assert.deepEqual([at('/theme/primaryColor'), at(FONT)], ['#123456', contract('settings').sections.mirror.value.theme.fontSizeBase]);
});

test('the steps end with a save and with Discard', async () => {
  set(FONT, 22);
  await settings.save();
  assert.equal(settings.get().save.step, 'saved');
  assert.deepEqual(count(), [0, 0]);
  set(FONT, 23);
  settings.discard();
  assert.deepEqual(count(), [0, 0]);
});

const { moduleTypes } = contract('settings');
const family = () => settings.get().draft;

test('a part that is taken off keeps its settings, and can be hung up again', () => {
  set(PRE, false);
  const { saved } = settings.get();
  settings.change((tree) => takeOff(tree, moduleTypes, 'portrait', 'clock_1'));
  assert.equal(at('/layouts/portrait/places/clock_1'), undefined);
  assert.equal(at(PRE), false);
  assert.deepEqual(rowsAt(saved, family(), 'portrait').find(({ id }) => id === 'clock_1'), { id: 'clock_1', isRemoved: true });
  settings.change((tree) => hangBack(tree, saved, moduleTypes, 'portrait', 'clock_1'));
  assert.deepEqual(placesAt(family(), 'portrait').find(({ id }) => id === 'clock_1'), placesAt(saved, 'portrait').find(({ id }) => id === 'clock_1'));
});

test('a part that is taken off and kept after all leaves nothing to save', () => {
  const { saved } = settings.get();
  for (const { id } of placesAt(saved, 'portrait')) {
    settings.change((tree) => takeOff(tree, moduleTypes, 'portrait', id));
    settings.change((tree) => hangBack(tree, saved, moduleTypes, 'portrait', id));
    assert.deepEqual(settings.get().changes, [], id);
  }
});

test('what is set up is offered again, and thrown away only when somebody says so', () => {
  settings.change((tree) => ['portrait', 'landscape'].reduce((next, side) => takeOff(next, moduleTypes, side, 'ha_1'), tree));
  const kept = setUpBefore(family(), 'portrait').find(({ id }) => id === 'ha_1');
  assert.deepEqual(kept, { id: 'ha_1', type: 'home_assistant', isElsewhere: false });
  const back = hangUp(family(), moduleTypes, 'portrait', 'ha_1');
  assert.ok(placesAt(back, 'portrait').some(({ id }) => id === 'ha_1'));
  assert.equal(throwAway(family(), 'ha_1').modules.ha_1, undefined);
});

test('a new part that nobody has set anything in goes completely when it is taken off again', () => {
  settings.change((tree) => takeOff(tree, moduleTypes, 'portrait', 'ha_1'));
  const { tree, id } = hangUpNew(family(), moduleTypes, 'portrait', 'clock');
  assert.equal(tree.modules[id].type, 'clock');
  assert.deepEqual(takeOff(tree, moduleTypes, 'portrait', id), family());
});

test('a new part whose times somebody has changed stays set up when it is taken off', () => {
  const { tree, id } = hangUpNew(family(), moduleTypes, 'portrait', 'clock');
  assert.deepEqual(tree.modules[id].seen, moduleTypes.clock.seen);
  const changed = { ...tree, modules: { ...tree.modules, [id]: { ...tree.modules[id], seen: { ...tree.modules[id].seen, night: false } } } };
  assert.ok(setUpBefore(takeOff(changed, moduleTypes, 'portrait', id), 'portrait').some((each) => each.id === id));
});

test('the arrow takes back a time of day and the switch of a tile', () => {
  const [START, SEEN] = ['/scenes/starts/night', '/modules/calendar_1/seen/morning'];
  set(START, '22:00');
  set(SEEN, true);
  steps.undo();
  assert.deepEqual([at(START), at(SEEN), count()], ['22:00', false, [1, 1]]);
  steps.undo();
  assert.deepEqual([at(START), at(SEEN)], ['21:30', false]);
});

test('an empty mirror begins with the clock, the weather, the brief and the calendar', () => {
  const empty = { ...family(), modules: {}, layouts: { ...family().layouts, portrait: { ...family().layouts.portrait, places: [] }, landscape: { ...family().layouts.landscape, places: [] } } };
  const next = withFirstParts(empty, moduleTypes, 'landscape');
  assert.deepEqual(placesAt(next, 'landscape').map(({ id }) => next.modules[id].type), ['clock', 'weather', 'daily_brief', 'calendar']);
});

test('a page of a part that takes turns is seen where that part hangs', () => {
  const rotator = Object.keys(family().modules).find((id) => family().modules[id].type === 'module_rotator');
  const [page] = family().modules[rotator].config.pages;
  assert.equal(sideOf(family(), page.id, 'landscape'), sideOf(family(), rotator, 'landscape'));
  assert.ok(!setUpBefore(family(), 'portrait').some(({ id }) => id === page.id));
});
