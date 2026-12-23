import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findThings, kindsOf, tokenState } from '../src/components/homeassistant/things.js';

const THINGS = [
  { id: 'light.kitchen', name: 'Küche Deckenlampe' },
  { id: 'sensor.bedroom', name: 'Climate Bedroom', deviceClass: 'temperature' },
  { id: 'sensor.bath', name: 'Bath', deviceClass: 'humidity' },
  { id: 'water_heater.cellar', name: 'Boiler' },
];
const found = (text, kind) => findThings(THINGS, text, kind).map(({ id }) => id);

test('the search looks at the name, the id and the class, in any order of the words', () => {
  assert.equal(found('').length, 4);
  assert.deepEqual(found('kuche'), ['light.kitchen']);
  assert.deepEqual(found('KÜCHE'), ['light.kitchen']);
  assert.deepEqual(found('temperature bedroom'), ['sensor.bedroom']);
  assert.deepEqual(found('sensor.ba'), ['sensor.bath']);
  assert.deepEqual(found('bedroom humidity'), []);
});

test('a kind limits the search', () => {
  assert.deepEqual(found('', 'sensor'), ['sensor.bedroom', 'sensor.bath']);
  assert.deepEqual(found('kuche', 'sensor'), []);
});

test('the kinds have names and counts, the usual ones first', () => {
  assert.deepEqual(kindsOf(THINGS), [
    { id: 'sensor', label: 'Sensors', count: 2 },
    { id: 'light', label: 'Lights', count: 1 },
    { id: 'water_heater', label: 'Water heater', count: 1 },
  ]);
});

test('a stored token counts only for the address that it was saved with', () => {
  const saved = { url: 'http://home.example:8123', tokenConfigured: true };
  assert.equal(tokenState(saved, { url: 'http://home.example:8123/', token: '' }), 'stored');
  assert.equal(tokenState(saved, { url: 'http://other.example:8123', token: '' }), 'missing');
  assert.equal(tokenState(saved, { url: 'http://other.example:8123', token: 'new' }), 'typed');
  assert.equal(tokenState(saved, { url: 'not an address', token: '' }), 'missing');
  assert.equal(tokenState({ url: '', tokenConfigured: false }, { url: '', token: '' }), 'missing');
});
