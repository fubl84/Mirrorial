import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeChanges } from '../src/settings/merge.js';

const [hall, bath, kitchen] = ['light.hall', 'sensor.bath', 'light.kitchen'].map((entityId) => ({ entityId, icon: 'auto' }));

test('a tile that another tab added stays when the order was changed here', () => {
  const named = { ...hall, name: 'Hall' };
  assert.deepEqual(
    mergeChanges({ entityCards: [hall, bath] }, { entityCards: [bath, hall] }, { entityCards: [named, bath, kitchen] }),
    { merged: { entityCards: [bath, named, kitchen] }, both: [] },
  );
});

test('the order of another tab counts when nobody changed it here', () => {
  const named = { ...hall, name: 'Hall' };
  assert.deepEqual(mergeChanges([hall, bath, kitchen], [named, bath, kitchen], [kitchen, hall, bath]), { merged: [kitchen, named, bath], both: [] });
});

test('a field that both sides changed is asked about, and stays as it is here until then', () => {
  const both = mergeChanges({ name: 'Ben', age: 1 }, { name: 'Benni', age: 1 }, { name: 'Benjamin', age: 2 });
  assert.deepEqual(both, { merged: { name: 'Benni', age: 2 }, both: [{ path: '/name', mine: 'Benni', theirs: 'Benjamin' }] });
});

test('the same change on both sides is no question', () => {
  assert.deepEqual(mergeChanges({ name: 'Ben' }, { name: 'Benni' }, { name: 'Benni' }).both, []);
});

test('what one side removed and the other changed is a question, in both directions', () => {
  const named = { ...hall, name: 'Hall' };
  assert.deepEqual(mergeChanges([hall, bath], [bath], [named, bath]).both, [{ path: '/light.hall', mine: undefined, theirs: named }]);
  assert.deepEqual(mergeChanges([hall, bath], [named, bath], [bath]), { merged: [bath, named], both: [{ path: '/light.hall', mine: named, theirs: undefined }] });
});

test('what nobody else touched can be removed without a question', () => {
  assert.deepEqual(mergeChanges([hall, bath], [bath], [hall, bath, kitchen]), { merged: [bath, kitchen], both: [] });
});

test('two new orders are a question', () => {
  const { merged, both } = mergeChanges([hall, bath, kitchen], [bath, hall, kitchen], [kitchen, hall, bath]);
  assert.deepEqual(merged, [bath, hall, kitchen]);
  assert.deepEqual(both.map(({ path }) => path), ['']);
});

test('a spot on the map is never mixed from two places', () => {
  const [old, mine, theirs] = [1, 2, 3].map((number) => ({ latitude: number, longitude: number }));
  assert.deepEqual(mergeChanges({ location: old }, { location: { ...mine, longitude: 1 } }, { location: { ...theirs, latitude: 1 } }).merged, { location: { latitude: 2, longitude: 1 } });
});

test('the spot that the mirror looked up for an address that was typed here is no change of somebody else', () => {
  const spot = { latitude: 53, longitude: 8 };
  assert.deepEqual(
    mergeChanges({ address: '', location: null }, { address: 'Lindenweg 4', location: null }, { address: 'Lindenweg 4', location: spot }),
    { merged: { address: 'Lindenweg 4', location: spot }, both: [] },
  );
});
