import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeChanges } from '../src/settings/merge.js';

test('a tile that another tab added stays when the order was changed here', () => {
  const [hall, bath, kitchen] = ['light.hall', 'sensor.bath', 'light.kitchen'].map((entityId) => ({ entityId, icon: 'auto' }));
  const named = { ...hall, name: 'Hall' };
  assert.deepEqual(
    mergeChanges({ entityCards: [hall, bath] }, { entityCards: [bath, hall] }, { entityCards: [named, bath, kitchen] }),
    { entityCards: [bath, named, kitchen] },
  );
});
