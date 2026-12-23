import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { STANDARD_COLORS, ownColors } from '../src/components/homeassistant/tileColors.js';
import { TILE_ICONS } from '../src/components/homeassistant/tileIcons.js';
import {
  addTile, changeTile, contentOf, fittingSize, moveTile, nameOf, removeTile, restoreTile, withTiles,
} from '../src/components/homeassistant/tiles.js';

const icons = Object.keys(TILE_ICONS);
const tileOf = (tile) => ({ name: '', color: '', ...tile });
const { contents } = JSON.parse(fs.readFileSync(new URL('../../display_app/test/ha_tiles.json', import.meta.url), 'utf8'));
// As GET /api/states of Home Assistant arrives here through backend/index.js.
const thingOf = (id, { state, attributes }) => ({
  id, name: attributes.friendly_name || id, state, domain: id.split('.')[0], unit: attributes.unit_of_measurement ?? null, deviceClass: attributes.device_class ?? null,
});

for (const { what, tile, state, says } of contents) {
  test(`the preview says the same as the mirror: ${what}`, () => {
    const content = contentOf(tileOf(tile), thingOf(tile.entityId, state), icons);
    if (!says) {
      assert.equal(content, null);
      return;
    }
    const { standard, ...rest } = says;
    assert.deepEqual(content, { ...rest, colors: STANDARD_COLORS[standard] });
  });
}

test('a colour of its own goes over the standard, a broken one does not', () => {
  const light = { id: 'light.hall', name: 'Hall', state: 'on', domain: 'light' };
  assert.deepEqual(contentOf(tileOf({ entityId: 'light.hall', color: '#3b82f6' }), light, icons).colors, ownColors('#3b82f6', 'on'));
  assert.deepEqual(contentOf(tileOf({ entityId: 'light.hall', color: 'blue' }), light, icons).colors, STANDARD_COLORS.on);
});

test('a tile without an answer from Home Assistant still has a name', () => {
  assert.equal(contentOf(tileOf({ entityId: 'light.hall' }), undefined, icons), null);
  assert.equal(nameOf(tileOf({ entityId: 'light.hall' })), 'light.hall');
  assert.equal(nameOf(tileOf({ entityId: 'light.hall', name: 'Hall' })), 'Hall');
  assert.equal(nameOf(tileOf({ entityId: 'light.hall', name: '  ' }), { name: 'Hall ceiling light' }), 'Hall ceiling light', 'blanks are no name');
});

const tiles = ['a.1', 'b.2', 'c.3'].map((entityId) => tileOf({ entityId, icon: 'auto', displayType: 'small' }));
const order = (list) => list.map(({ entityId }) => entityId).join(' ');

test('moving a tile keeps all others in their order', () => {
  assert.equal(order(moveTile(tiles, 'a.1', 1)), 'b.2 a.1 c.3');
  assert.equal(order(moveTile(tiles, 'a.1', 2)), 'b.2 c.3 a.1');
  assert.equal(order(moveTile(tiles, 'c.3', 0)), 'c.3 a.1 b.2');
  assert.equal(order(moveTile(tiles, 'b.2', 1)), 'a.1 b.2 c.3');
  assert.equal(order(moveTile(tiles, 'a.1', 99)), 'b.2 c.3 a.1', 'not further than the end');
  assert.equal(order(moveTile(tiles, 'c.3', -1)), 'c.3 a.1 b.2', 'not further than the start');
  assert.equal(order(moveTile(tiles, 'x.9', 0)), 'a.1 b.2 c.3');
  assert.equal(order(tiles), 'a.1 b.2 c.3', 'the old list stays as it was');
});

test('a removed tile comes back to its place with all its choices, and only once', () => {
  const named = changeTile(tiles, 'b.2', { name: 'Kitchen', color: '#3b82f6' });
  const without = removeTile(named, 'b.2');
  assert.equal(order(without), 'a.1 c.3');
  assert.deepEqual(restoreTile(without, named[1], 1), named);
  assert.deepEqual(restoreTile(named, named[1], 1), named);
  assert.equal(order(restoreTile([], named[1], 1)), 'b.2', 'also when the others are gone by now');
});

test('an empty name and an empty colour lead back to the standard', () => {
  const named = changeTile(tiles, 'a.1', { name: 'Hall', color: '#3b82f6' });
  assert.deepEqual(named[0], { ...tiles[0], name: 'Hall', color: '#3b82f6' });
  assert.deepEqual(changeTile(named, 'a.1', { name: '', color: '' }), tiles);
});

test('a new tile stands at the end, in a size that fits what it shows', () => {
  const added = (id, domain) => addTile(tiles, { id, domain }).at(-1);
  assert.deepEqual(added('light.hall', 'light'), tileOf({ entityId: 'light.hall', icon: 'auto', displayType: 'small' }));
  assert.equal(added('sensor.power', 'sensor').displayType, 'medium');
  assert.equal(added('climate.bath', 'climate').displayType, 'large');
  assert.equal(addTile(tiles, { id: 'a.1', domain: 'a' }), tiles, 'nothing is there twice');
});

test('the settings hold the list of ids beside the tiles, as older versions of the display read it', () => {
  assert.deepEqual(withTiles({ url: 'http://ha.local', entityCards: [], entities: ['old.1'] }, tiles), { url: 'http://ha.local', entityCards: tiles, entities: ['a.1', 'b.2', 'c.3'] });
});

test('a long text gets smaller, but never too small', () => {
  const look = { size: 10, room: 54, atLeast: 7 };
  assert.equal(fittingSize(4, look), 10);
  assert.ok(Math.abs(fittingSize(12, look) - 7.5) < 0.001);
  assert.equal(fittingSize(40, look), 7);
  assert.equal(fittingSize(0, look), 10);
});
