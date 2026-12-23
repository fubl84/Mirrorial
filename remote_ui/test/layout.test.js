import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { GRID, add, drop, moveBy, moveTo, overlaps, place, push, resize, setSize, swap, tidy } from '../src/pages/mirror/layout.js';
import { READY_MADE, arrange } from '../src/pages/mirror/readyMade.js';
import { contract } from './helpers/contract.js';

// Where the parts stand on the mirror. The rules are held over many random layouts: never a new overlap, never outside.

const rules = createRequire(import.meta.url)('../../backend/src/settings/moduleTypes.js');
const { moduleTypes } = contract('settings');
const TYPES = Object.keys(moduleTypes);
const SIDES = Object.keys(GRID);

// The same numbers in every run.
const randomFrom = (seed) => {
  let state = seed;
  return (from, to) => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0;
    return from + ((state ^ (state >>> 13)) >>> 0) % (to - from + 1);
  };
};
const least = () => ({ w: 3, h: 3 });
const isInside = ({ x, y, w, h }, { columns, rows }) => x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= columns && y + h <= rows;
const boxAt = (number, { columns, rows }) => {
  const [w, h] = [number(1, columns), number(1, Math.ceil(rows / 2))];
  return { x: number(0, columns - w), y: number(0, rows - h), w, h };
};
// Some are full, some have room. With `isWild` the parts can lie on each other, as in a layout of earlier versions.
const layoutFrom = (number, grid, isWild) => {
  const places = [];
  for (let tries = number(1, 40); tries > 0; tries -= 1) {
    const next = { id: `part_${places.length}`, ...boxAt(number, grid), align: 'start' };
    if (isWild ? places.length < 8 : !overlaps([...places, next]).length) places.push(next);
  }
  return places.length ? places : [{ id: 'part_0', ...boxAt(number, grid), align: 'start' }];
};
const cases = ({ isWild = false, count = 3000 } = {}) => Array.from({ length: count }, (_, seed) => {
  const number = randomFrom(seed + 1);
  const side = SIDES[seed % 2];
  const places = layoutFrom(number, GRID[side], isWild);
  const one = places[number(0, places.length - 1)].id;
  return { seed, number, side, grid: GRID[side], places, one, other: places.find(({ id }) => id !== one)?.id };
});
// `places` can be null: then nothing changes.
const check = (after, before, grid, what) => {
  if (!after) return;
  assert.deepEqual(after.filter((each) => !isInside(each, grid)), [], `${what}: outside`);
  assert.ok(overlaps(after).length <= overlaps(before).length, `${what}: a new overlap`);
  assert.deepEqual(after.slice(0, before.length).map(({ id, align }) => [id, align]), before.map(({ id, align }) => [id, align]), `${what}: other parts`);
};

test('the grid is the one that the mirror stores', () => {
  assert.deepEqual(GRID, rules.GRID);
});

for (const isWild of [false, true]) {
  test(`nothing ever lies on something else or hangs outside, whatever somebody does${isWild ? ', also when two parts lay on each other before' : ''}`, () => {
    for (const { seed, number, grid, places, one, other } of cases({ isWild })) {
      const at = { x: number(-3, grid.columns), y: number(-3, grid.rows) };
      const over = other && number(0, 1) ? { id: other, isMiddle: number(0, 1) === 1 } : null;
      const by = { x: number(-4, 4), y: number(-4, 4) };
      const part = places.find(({ id }) => id === one);
      const [dw, dh] = [number(-9, 9), number(-9, 9)];
      const results = {
        place: place(places, one, at, grid, 2),
        push: push(places, one, at, grid),
        drop: drop(places, one, at, over, grid).places,
        moveBy: moveBy(places, one, by, grid).places,
        moveTo: moveTo(places, one, at, grid).places,
        'resize to the right and down': resize(places, one, { ...part, w: part.w + dw, h: part.h + dh }, grid, least),
        'resize to the left and up': resize(places, one, { ...part, x: part.x - dw, w: part.w + dw, y: part.y - dh, h: part.h + dh }, grid, least),
        setSize: setSize(places, one, { w: number(1, grid.columns), h: number(1, grid.rows) }, grid, least),
        add: add(places, { id: 'new', w: 12, h: 9, align: 'stretch' }, grid, least),
        ...(other ? { swap: swap(places, one, other) } : {}),
      };
      for (const [what, after] of Object.entries(results)) check(after, places, grid, `${what}, layout ${seed}`);
    }
  });
}

test('changing places twice is doing nothing', () => {
  for (const { seed, places, one, other } of cases()) {
    if (other) assert.deepEqual(swap(swap(places, one, other), one, other), places, `layout ${seed}`);
  }
});

test('Tidy up leaves no overlap at all, keeps every part, and changes nothing that is fine', () => {
  for (const { seed, grid, places } of cases({ isWild: true })) {
    const after = tidy(places, grid);
    assert.deepEqual(overlaps(after), [], `layout ${seed}`);
    check(after, places, grid, `layout ${seed}`);
  }
  for (const { places, grid } of cases({ count: 200 })) assert.deepEqual(tidy(places, grid), places);
  const crowd = Array.from({ length: 90 }, (_, index) => ({ id: `part_${index}`, x: 0, y: 0, w: 24, h: 48, align: 'start' }));
  assert.deepEqual([overlaps(tidy(crowd, GRID.portrait)), tidy(crowd, GRID.portrait).every((each) => isInside(each, GRID.portrait))], [[], true]);
});

test('Tidy up of the layout that overlapped in earlier versions keeps its order', () => {
  const at = (id, x, y, w, h) => ({ id, x, y, w, h, align: 'stretch' });
  const focus = [at('clock', 0, 0, 12, 12), at('weather', 12, 0, 12, 18), at('brief', 0, 12, 24, 18), at('calendar', 0, 30, 12, 18), at('ha', 12, 30, 12, 18)];
  assert.deepEqual(overlaps(focus), [['weather', 'brief']]);
  assert.deepEqual(tidy(focus, GRID.portrait).map(({ id, x, y, w, h }) => [id, x, y, w, h]), [
    ['clock', 0, 0, 12, 11], ['weather', 12, 0, 12, 16], ['brief', 0, 16, 24, 16], ['calendar', 0, 32, 12, 16], ['ha', 12, 32, 12, 16],
  ]);
});

const family = contract('settings').sections.mirror.value;
const { places } = family.layouts.portrait;
const boxOf = (list, id) => {
  const { x, y, w, h } = list.find((each) => each.id === id);
  return [x, y, w, h];
};
const familyLeast = (id) => moduleTypes[family.modules[id].type].smallest.portrait;

test('a part that is let go in the middle of another one changes places with it', () => {
  const result = drop(places, 'weather_1', { x: 1, y: 10 }, { id: 'ha_1', isMiddle: true }, GRID.portrait);
  assert.deepEqual([result.kind, result.other, boxOf(result.places, 'weather_1'), boxOf(result.places, 'ha_1')], ['swap', 'ha_1', [0, 9, 12, 10], [12, 0, 12, 12]]);
});

test('two parts below each other change places and keep their sizes', () => {
  const after = swap(places, 'clock_1', 'ha_1');
  assert.deepEqual([boxOf(after, 'ha_1'), boxOf(after, 'clock_1')], [[0, 0, 12, 10], [0, 10, 12, 9]]);
});

test('with room below, a part goes in between and the ones below go down', () => {
  const some = places.filter(({ id }) => ['clock_1', 'ha_1', 'travel_1'].includes(id));
  const result = drop(some, 'travel_1', { x: 0, y: 6 }, { id: 'clock_1', isMiddle: false }, GRID.portrait);
  assert.deepEqual([result.kind, boxOf(result.places, 'travel_1'), boxOf(result.places, 'clock_1'), boxOf(result.places, 'ha_1')], ['push', [0, 6, 12, 7], [0, 13, 12, 9], [0, 22, 12, 10]]);
});

test('where nothing fits it goes back', () => {
  const full = [{ id: 'a', x: 0, y: 0, w: 24, h: 40, align: 'start' }, { id: 'b', x: 0, y: 40, w: 24, h: 8, align: 'start' }];
  assert.deepEqual(drop(full, 'a', { x: 0, y: 8 }, null, GRID.portrait), { kind: 'none', places: full });
});

test('a part a little beside a gap goes into it', () => {
  const gap = places.filter(({ id }) => id !== 'ha_1');
  const result = drop([...gap, { id: 'new', x: 0, y: 40, w: 12, h: 10, align: 'start' }], 'new', { x: 1, y: 8 }, null, GRID.portrait);
  assert.deepEqual([result.kind, boxOf(result.places, 'new')], ['place', [0, 9, 12, 10]]);
});

test('the arrow keys go through free space, then change places, and stop at the edge', () => {
  const some = places.filter(({ id }) => ['clock_1', 'travel_1'].includes(id));
  const step = (list, x, y) => moveBy(list, 'travel_1', { x, y }, GRID.portrait);
  const up = step(some, 0, -4);
  assert.deepEqual([up.kind, boxOf(up.places, 'travel_1')], ['place', [12, 8, 12, 7]]);
  const left = step(up.places, -4, 0);
  assert.deepEqual([left.kind, left.other], ['swap', 'clock_1']);
  assert.deepEqual(step(up.places, 1, 0), { kind: 'none', places: up.places });
  const near = moveBy([{ ...some[0], y: 2 }, { ...some[1], x: 0, y: 14 }], 'travel_1', { x: 0, y: -4 }, GRID.portrait);
  assert.deepEqual([near.kind, boxOf(near.places, 'travel_1')], ['place', [0, 11, 12, 7]], 'as far as there is room');
});

test('an edge stops at the next part, at the smallest size, and pushes down where there is room', () => {
  const part = places.find(({ id }) => id === 'weather_1');
  const pull = (list, change) => boxOf(resize(list, 'weather_1', { ...part, ...change }, GRID.portrait, familyLeast), 'weather_1');
  assert.deepEqual(pull(places, { h: 20 }), [12, 0, 12, 12], 'the mirror is full');
  assert.deepEqual(pull(places, { w: 2, h: 1 }), [12, 0, 6, 4]);
  assert.deepEqual(pull(places, { x: 5, w: 19 }), [12, 0, 12, 12]);
  const some = places.filter(({ id }) => ['clock_1', 'weather_1', 'travel_1'].includes(id));
  const after = resize(some, 'weather_1', { ...part, h: 20 }, GRID.portrait, familyLeast);
  assert.deepEqual([boxOf(after, 'weather_1'), boxOf(after, 'travel_1')], [[12, 0, 12, 20], [12, 20, 12, 7]]);
});

test('on a full mirror another size and a new part still find room: all others get a little lower', () => {
  const large = setSize(places, 'weather_1', { w: 12, h: 18 }, GRID.portrait, familyLeast);
  assert.ok(boxOf(large, 'weather_1')[3] > 12);
  assert.deepEqual(overlaps(large), []);
  const more = add(places, { id: 'new', w: 12, h: 9, align: 'start' }, GRID.portrait, (id) => (id === 'new' ? { w: 6, h: 4 } : familyLeast(id)));
  assert.deepEqual([more.length, overlaps(more)], [places.length + 1, []]);
  // Until nobody could read it any more.
  let list = places;
  let count = 0;
  while (list) {
    count += 1;
    assert.ok(count < 40);
    list = add(list, { id: `new_${count}`, w: 24, h: 12, align: 'start' }, GRID.portrait, (id) => (id.startsWith('new') ? { w: 10, h: 5 } : familyLeast(id)));
  }
  assert.ok(count > 1);
});

test('no ready-made layout has an overlap, a gap or a part outside, for any parts', () => {
  for (const name of READY_MADE) {
    for (let seed = 1; seed < 400; seed += 1) {
      const number = randomFrom(seed);
      const side = SIDES[seed % 2];
      const parts = Array.from({ length: number(1, 14) }, (_, index) => ({ id: `${TYPES[number(0, TYPES.length - 1)]}-${index}`, x: 0, y: 0, w: 1, h: 1, align: 'start' }));
      const after = arrange(name, side, parts, (id) => id.split('-')[0]);
      check(after, parts, GRID[side], `${name}, ${seed}`);
      assert.deepEqual(overlaps(after), []);
      assert.equal(after.reduce((sum, { w, h }) => sum + w * h, 0), GRID[side].columns * GRID[side].rows, `${name}, ${seed}: the whole mirror is used`);
    }
  }
});

test('the ready-made layouts of the family can be read, on both sides', () => {
  for (const name of READY_MADE) {
    for (const side of SIDES) {
      const typeOf = (id) => family.modules[id].type;
      const small = arrange(name, side, family.layouts[side].places, typeOf).filter(({ id, w, h }) => w < moduleTypes[typeOf(id)].smallest[side].w || h < moduleTypes[typeOf(id)].smallest[side].h);
      assert.deepEqual(small, [], `${name}, ${side}`);
    }
  }
});
