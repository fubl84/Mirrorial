import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { MENU } from '../src/app/menu.js';
import { HOMES, homeOf, rowsFor } from '../src/settings/homes.js';
import { idOf, isListWithIds, isObject, pathTo } from '../src/settings/paths.js';
import { treeOf } from '../src/settings/sections.js';
import { TEXTS } from '../src/texts/index.js';
import { contract } from './helpers/contract.js';

// H1: every stored setting has a home. The settings come from the answer of a mirror. Every key is always in it, and
// backend/test/contract.test.js holds it to the code. The rules of the brief have routes of their own, but they are in the
// earlier states. The kinds of parts come from the mirror itself, so that a new one is missed here at once.

const { sections, secrets } = contract('settings');
const { moduleTypes } = createRequire(import.meta.url)('../../backend/src/settings/moduleTypes.js');
const { eventHintRules, rules } = contract('after').config.services.context;
const stored = treeOf({ ...sections, rules: { value: { services: { context: { eventHintRules, rules } } } } });
const tree = {
  ...stored,
  // This family has a calendar for its bins, and has entered none by hand.
  household: { ...stored.household, bins: [{ id: 'bin_1', name: 'Papier', color: '', first: '2026-03-20', everyWeeks: 2, moved: [{ from: '2026-04-03', to: '2026-04-04' }] }] },
  // A new part of every type has settings too.
  modules: {
    ...stored.modules,
    ...Object.fromEntries(Object.entries(moduleTypes).map(([type, { config }]) => [`new_${type}`, { type, config }])),
    house_1: { type: 'house_check', config: { things: [{ entityId: 'lock.haustuer', name: 'Haustür' }] } },
  },
};

const typeOf = (path) => tree.modules[path.split('/')[2]]?.type;
// -> every path. `isSetting` when it is no mere box around others. A list is one, because its order can change.
const walk = (value, path = '') => {
  const inside = isListWithIds(value) ? value.map((item) => [idOf(item), item]) : Object.entries(isObject(value) ? value : {});
  return [{ path, isSetting: !isObject(value) }, ...inside.flatMap(([key, item]) => walk(item, `${path}${pathTo(key)}`))];
};
const paths = [...walk(tree), ...Object.keys(secrets).map((name) => ({ path: `/secrets/${name}`, isSetting: true }))];
const rowsAt = (path) => rowsFor(path, path.startsWith('/modules/') ? typeOf(path) : '');

test('H1: every setting that the mirror stores has exactly one home', () => {
  const wrong = paths.filter(({ isSetting }) => isSetting).filter(({ path }) => rowsAt(path).length !== 1).map(({ path }) => `${rowsAt(path).length} homes: ${path}`);
  assert.deepEqual(wrong, []);
});

test('H1: every home is one of a setting that exists', () => {
  const used = new Set(paths.flatMap(({ path }) => rowsAt(path).map((row) => row.path)));
  assert.deepEqual(HOMES.map(([path]) => path).filter((path) => !used.has(path)), []);
});

test('every home is on a page of the menu and has a name in both languages', () => {
  for (const [path, address, label] of HOMES.filter(([, home]) => home !== null)) {
    const page = address.split('/')[0];
    assert.ok(MENU.some(({ id }) => id === page), path);
    for (const language of ['en', 'de']) assert.ok(TEXTS[language][page].settings[label], `${path}: ${label} in ${page}.${language}.js`);
  }
});

test('every kind of part has a name and a sentence about it in both languages', () => {
  for (const [type, language] of Object.keys(moduleTypes).flatMap((each) => [[each, 'en'], [each, 'de']])) {
    const { types, about } = TEXTS[language].modules;
    assert.ok(types[type] && about[type], `${type} in modules.${language}.js`);
  }
});

test('what a newer mirror stores for a part belongs to the part', () => {
  const { address, page, label } = homeOf('/modules/clock_1/config/newThing', 'clock');
  assert.deepEqual({ address, page, label }, { address: 'mirror/clock_1', page: 'mirror', label: 'other' });
  assert.notEqual(homeOf('/modules/clock_1/config/newThing', 'clock').key, homeOf('/modules/clock_1/config/otherThing', 'clock').key);
});

test('things that are ticked at once are one change, and a name belongs to its thing', () => {
  const things = '/modules/house_1/config/things';
  assert.equal(homeOf(`${things}/lock.haustuer`, 'house_check').key, homeOf(`${things}/light.flur`, 'house_check').key);
  const { address, thing, label } = homeOf(`${things}/lock.haustuer/name`, 'house_check');
  assert.deepEqual({ address, thing, label }, { address: 'mirror/house_1/lock.haustuer', thing: 'lock.haustuer', label: 'name' });
});

test('what is one setting for a person has one home', () => {
  const keyOf = (path, type) => homeOf(path, type).key;
  assert.equal(keyOf('/modules/weather_1/config/lat', 'weather'), keyOf('/modules/weather_1/config/location', 'weather'));
  assert.equal(keyOf('/household/members/member_4/places/school/location'), keyOf('/household/members/member_4/places/school/address'));
  assert.notEqual(keyOf('/household/members/member_4/name'), keyOf('/household/members/member_3/name'));
  const { address, page, thing, label } = homeOf('/household/members/member_4/birthdate');
  assert.deepEqual({ address, page, thing, label }, { address: 'people/member_4', page: 'people', thing: 'member_4', label: 'birthday' });
  // An id can have a slash in it.
  assert.equal(homeOf('/services/calendars/colors/a~1b').thing, 'a/b');
});
