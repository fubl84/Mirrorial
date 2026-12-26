import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOST_PAGES, addNewPage, addPage, ownerOf, putBack, setUpBefore, takeOut, typesForPages } from '../src/modules/turns/turns.js';
import { treeOf } from '../src/settings/sections.js';
import { contract } from './helpers/contract.js';

const { sections, moduleTypes } = contract('settings');
const tree = treeOf(sections);
const pagesOf = (now) => now.modules.rotator_1.config.pages.map(({ id }) => id);
const WEATHER = 'rotator_weather_1';

test('a part that takes turns cannot be one of its own pages', () => {
  assert.deepEqual(typesForPages(moduleTypes).sort(), Object.keys(moduleTypes).filter((type) => type !== 'module_rotator').sort());
});

test('a new page is a part of its own, with the settings that a new one has', () => {
  const next = addNewPage(tree, 'rotator_1', 'clock', moduleTypes);
  const added = pagesOf(next).at(-1);
  assert.equal(pagesOf(next).length, 3);
  assert.deepEqual(next.modules[added], { type: 'clock', config: moduleTypes.clock.config, seen: { morning: true, day: true, night: true } });
  assert.equal(ownerOf(next, added), 'rotator_1');
  assert.equal(pagesOf(tree).length, 2, 'the settings of before stay as they were');
  assert.equal(MOST_PAGES, 3);
});

test('a new weather begins at home, within a kilometre, and goes away like any other that nobody has touched', () => {
  const next = addNewPage(tree, 'rotator_1', 'weather', moduleTypes);
  const added = pagesOf(next).at(-1);
  assert.deepEqual(next.modules[added].config, { displayName: '', location: 'Bremen, Deutschland', lat: 53.08, lon: 8.83 });
  assert.deepEqual(takeOut(next, 'rotator_1', added, moduleTypes), tree);
  const config = (change) => { const other = addNewPage(change(structuredClone(tree)), 'rotator_1', 'weather', moduleTypes); return other.modules[pagesOf(other).at(-1)].config; };
  assert.deepEqual(config((now) => { now.household.home.location = null; return now; }), moduleTypes.weather.config);
  assert.deepEqual(config((now) => { now.services.llm.privacyMode = 'local-only'; return now; }), moduleTypes.weather.config, 'nothing about the house goes out');
});

test('what somebody has set up stays when it is taken out, and can be put in again', () => {
  const without = takeOut(tree, 'rotator_1', WEATHER, moduleTypes);
  assert.deepEqual(pagesOf(without), pagesOf(tree).filter((id) => id !== WEATHER));
  assert.deepEqual(without.modules[WEATHER], tree.modules[WEATHER]);
  assert.deepEqual(setUpBefore(without), [WEATHER]);
  assert.deepEqual(pagesOf(addPage(without, 'rotator_1', WEATHER)).sort(), pagesOf(tree).sort());
});

test('a part that nobody has touched goes away with its place', () => {
  const next = addNewPage(tree, 'rotator_1', 'clock', moduleTypes);
  const added = pagesOf(next).at(-1);
  assert.deepEqual(takeOut(next, 'rotator_1', added, moduleTypes), tree);
});

test('a new part whose times somebody has changed stays set up', () => {
  const next = addNewPage(tree, 'rotator_1', 'clock', moduleTypes);
  const added = pagesOf(next).at(-1);
  next.modules[added] = { ...next.modules[added], seen: { morning: true, day: true, night: false } };
  assert.deepEqual(setUpBefore(takeOut(next, 'rotator_1', added, moduleTypes)), [added]);
});

test('"Keep" puts a page back where it was, also when the part itself is gone by now', () => {
  const without = takeOut(tree, 'rotator_1', WEATHER, moduleTypes);
  assert.deepEqual(putBack(without, tree, 'rotator_1', WEATHER), tree);
  const { [WEATHER]: gone, ...modules } = without.modules;
  assert.ok(gone);
  assert.deepEqual(putBack({ ...without, modules }, tree, 'rotator_1', WEATHER).modules[WEATHER], tree.modules[WEATHER]);
});
