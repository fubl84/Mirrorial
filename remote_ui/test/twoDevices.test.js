import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addNewPage, addPage, takeOut } from '../src/modules/turns/turns.js';
import { moveBy, GRID } from '../src/pages/mirror/layout.js';
import { SIDES, hangUp, pagesOf, placesAt, takeOff, throwAway, withPlaces } from '../src/pages/mirror/parts.js';
import { mergeSettings, takeTheirs } from '../src/settings/mergeSettings.js';
import { setAt } from '../src/settings/paths.js';
import { treeOf } from '../src/settings/sections.js';
import { contract } from './helpers/contract.js';

// Two devices do something with the tiles of the mirror at the same time. Whatever it is, and however the questions about it
// are answered: every place and every slide has its tile, or the mirror cannot store it and the page cannot show it.

const { sections, moduleTypes } = contract('settings');
const tree = treeOf(sections);
const [WEATHER, SLIDES, SLIDE] = ['weather_1', 'rotator_1', 'rotator_weather_1'];

const off = (id, ...sides) => (now) => sides.reduce((next, side) => (next.modules[id] ? takeOff(next, moduleTypes, side, id) : next), now);
const move = (side, id, step) => (now) => {
  const { kind, places } = moveBy(placesAt(now, side), id, { x: 0, y: 0, ...step }, GRID[side]);
  assert.notEqual(kind, 'none');
  return withPlaces(now, side, places);
};
const both = (...steps) => (now) => steps.reduce((next, step) => step(next), now);
const forGood = (id) => both(off(id, ...SIDES), (now) => throwAway(now, id));
const out = (now) => takeOut(now, SLIDES, SLIDE, moduleTypes);

const ACTIONS = {
  'moves the weather': move('portrait', WEATHER, { y: 1 }),
  'takes the weather off one side': off(WEATHER, 'landscape'),
  'takes the weather off the mirror': off(WEATHER, ...SIDES),
  'moves the weather and takes it off the other side': both(move('portrait', WEATHER, { y: 1 }), off(WEATHER, 'landscape')),
  'removes the weather for good': forGood(WEATHER),
  'puts the weather into the slides': both(off(WEATHER, ...SIDES), (now) => addPage(now, SLIDES, WEATHER)),
  'gives the weather a name': (now) => setAt(now, `/modules/${WEATHER}/config/displayName`, 'Draußen'),
  'shows the weather at night': (now) => setAt(now, `/modules/${WEATHER}/seen/night`, true),
  'hides the slide in the morning': (now) => setAt(now, `/modules/${SLIDE}/seen/morning`, false),
  'takes a slide out': out,
  'removes a slide for good': both(out, (now) => throwAway(now, SLIDE)),
  'hangs a slide up as a tile': both(out, (now) => hangUp(now, moduleTypes, 'landscape', SLIDE) ?? now),
  'gives a slide a name': (now) => setAt(now, `/modules/${SLIDE}/config/displayName`, 'Oma'),
  'adds a slide': (now) => addNewPage(now, SLIDES, 'clock', moduleTypes),
  'removes the slides for good': forGood(SLIDES),
};

const lost = (now) => [
  ...SIDES.flatMap((side) => placesAt(now, side).map(({ id }) => id)),
  ...Object.keys(now.modules).flatMap((id) => pagesOf(now, id).map((page) => page.id)),
].filter((id) => !now.modules[id]);

// Every way to answer all the questions, one after the other. -> [[what was said, the tree]]
const answered = ({ merged, both: open }, theirs) => [...new Set(open.map(({ key }) => key))].reduce((ways, key) => ways.flatMap(([said, now]) => [
  [[...said, `${key}: mine`], now],
  [[...said, `${key}: theirs`], open.filter((each) => each.key === key).reduce((next, { path }) => takeTheirs(next, theirs, path), now)],
]), [[[], merged]]);

for (const [here, mine] of Object.entries(ACTIONS)) {
  test(`this device ${here}, and nothing is lost on the way`, () => {
    for (const [there, others] of Object.entries(ACTIONS)) {
      const theirs = others(tree);
      const found = mergeSettings(tree, mine(tree), theirs);
      for (const [said, now] of answered(found, theirs)) assert.deepEqual(lost(now), [], `the other one ${there}. ${said.join(', ') || 'No question'}`);
    }
  });
}
