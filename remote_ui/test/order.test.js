import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeForKey, placeOf, stepAside } from '../src/components/homeassistant/order.js';

// Three rows of 60 pixels with a gap of 10, and a tall one between them.
const ROWS = [
  { top: 0, height: 60, space: 70 },
  { top: 70, height: 60, space: 70 },
  { top: 140, height: 140, space: 150 },
  { top: 290, height: 60, space: 70 },
];

test('a row changes places with its neighbour when its edge is over the middle of it', () => {
  assert.equal(placeOf(ROWS, 0, 0), 0);
  assert.equal(placeOf(ROWS, 0, 39), 0);
  assert.equal(placeOf(ROWS, 0, 41), 1);
  assert.equal(placeOf(ROWS, 0, 151), 2);
  assert.equal(placeOf(ROWS, 3, -79), 3);
  assert.equal(placeOf(ROWS, 3, -81), 2);
});

test('a row that is dragged far out of the list is the first or the last', () => {
  assert.equal(placeOf(ROWS, 1, 5000), 3);
  assert.equal(placeOf(ROWS, 1, -5000), 0);
});

test('the rows between the old and the new place step aside by the dragged one', () => {
  assert.deepEqual([1, 2, 3].map((index) => stepAside(ROWS, 0, 2, index)), [-70, -70, 0]);
  assert.deepEqual([0, 1, 3].map((index) => stepAside(ROWS, 2, 1, index)), [0, 150, 0]);
  assert.deepEqual([0, 2, 3].map((index) => stepAside(ROWS, 1, 1, index)), [0, 0, 0]);
});

test('the arrow keys, Home and End lead to a place in the list', () => {
  assert.equal(placeForKey('ArrowUp', 2, 4), 1);
  assert.equal(placeForKey('ArrowUp', 0, 4), 0);
  assert.equal(placeForKey('ArrowDown', 3, 4), 3);
  assert.equal(placeForKey('Home', 2, 4), 0);
  assert.equal(placeForKey('End', 0, 4), 3);
  assert.equal(placeForKey('Tab', 1, 4), null);
});
