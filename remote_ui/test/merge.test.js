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

test('a field that both sides changed is named, and stays as it is here', () => {
  assert.deepEqual(mergeChanges({ name: 'Ben', age: 1 }, { name: 'Benni', age: 1 }, { name: 'Benjamin', age: 2 }), { merged: { name: 'Benni', age: 2 }, both: ['/name'] });
});

test('the same change on both sides is no question', () => {
  assert.deepEqual(mergeChanges({ name: 'Ben' }, { name: 'Benni' }, { name: 'Benni' }).both, []);
});

test('what one side removed and the other changed is a question, in both directions, and keeps its place', () => {
  const named = { ...hall, name: 'Hall' };
  assert.deepEqual(mergeChanges([hall, bath], [bath], [named, bath]).both, ['/light.hall']);
  assert.deepEqual(mergeChanges([hall, bath], [named, bath], [bath]), { merged: [named, bath], both: ['/light.hall'] });
});

test('what nobody else touched can be removed without a question', () => {
  assert.deepEqual(mergeChanges([hall, bath], [bath], [hall, bath, kitchen]), { merged: [bath, kitchen], both: [] });
});

test('two new orders are a question', () => {
  assert.deepEqual(mergeChanges([hall, bath, kitchen], [bath, hall, kitchen], [kitchen, hall, bath]), { merged: [bath, hall, kitchen], both: [''] });
});

test('something new stays where it was put, on both sides', () => {
  const [desk, door] = ['light.desk', 'lock.door'].map((entityId) => ({ entityId }));
  assert.deepEqual(mergeChanges([hall, bath], [hall, desk, bath], [door, hall, bath]).merged, [door, hall, desk, bath]);
});
