import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { addThings, canBeChecked, groupsOf, kindOf, removeThings } from '../src/modules/house/house.js';
import { TEXTS } from '../src/texts/index.js';

// What the form of the house check offers and changes. The mirror reads the same file for its own table.
const { kinds, others } = JSON.parse(readFileSync(new URL('../../display_app/test/house_kinds.json', import.meta.url), 'utf8'));
const thing = (id, deviceClass = null, name = id) => ({ id, name, deviceClass, state: 'off' });

test('the page knows the same kinds as the mirror', () => {
  for (const [domain, deviceClass, kind] of kinds) assert.equal(kindOf(thing(`${domain}.x`, deviceClass || null)), kind, `${domain} ${deviceClass}`);
  for (const [domain, deviceClass] of others) assert.equal(canBeChecked(thing(`${domain}.x`, deviceClass || null)), false, `${domain} ${deviceClass}`);
});

test('every kind but a device is in a group, and every group has a name', () => {
  for (const [domain, deviceClass, kind] of kinds) {
    const groups = groupsOf([thing(`${domain}.x`, deviceClass || null)], []);
    assert.equal(groups.length, kind === 'device' ? 0 : 1, `${domain} ${deviceClass}`);
    for (const { id } of groups) assert.ok(TEXTS.en.modules.house.groups[id] && TEXTS.de.modules.house.groups[id], id);
  }
});

test('a group has what the house has, and says what of it is chosen', () => {
  const house = [thing('binary_sensor.bad', 'window'), thing('binary_sensor.flur', 'motion'), thing('cover.dach', 'window'), thing('switch.herd'), thing('lock.tuer')];
  assert.deepEqual(groupsOf(house, ['cover.dach', 'lock.gone']).map(({ id, things, chosen }) => [id, things.map((each) => each.id), chosen]), [
    ['windows', ['binary_sensor.bad', 'cover.dach'], ['cover.dach']],
    ['locks', ['lock.tuer'], []],
  ]);
  assert.deepEqual(groupsOf(null, ['lock.tuer']), []);
});

test('what is taken out and put in again is as it was, and what is new stands at the end', () => {
  const saved = ['a', 'b', 'c', 'd'].map((id) => ({ entityId: `light.${id}`, name: id.toUpperCase() }));
  const less = removeThings(saved, ['light.b', 'light.d', 'light.unknown']);
  assert.deepEqual(less.map(({ name }) => name), ['A', 'C']);
  assert.deepEqual(addThings(less, saved, ['light.d', 'light.b']), saved);
  assert.deepEqual(addThings(less, saved, ['light.x', 'light.b', 'light.a']).map(({ entityId, name }) => [entityId, name]), [['light.a', 'A'], ['light.b', 'B'], ['light.c', 'C'], ['light.x', '']]);
  assert.deepEqual(addThings([], [], ['light.y', 'light.x']).map(({ entityId }) => entityId), ['light.y', 'light.x']);
  assert.deepEqual(addThings(saved, saved, ['light.a']), saved);
});

test('two hundred at once take no time', () => {
  const ids = Array.from({ length: 200 }, (_, at) => `light.lamp_${at}`);
  const saved = ids.map((entityId) => ({ entityId, name: '' }));
  const start = performance.now();
  assert.deepEqual(addThings(saved.slice(100), saved, ids), saved);
  assert.ok(performance.now() - start < 500);
});
