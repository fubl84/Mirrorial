import './helpers/zone.js';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { SIGNS } from '../../backend/src/notes/text.mjs';
import { firstModule } from '../src/modules/firstModule.js';
import { endOf, sentAt, signatureOf } from '../src/pages/home/noteWords.js';
import { GRID } from '../src/pages/mirror/layout.js';
import { isShown, placeFor, placesAt, withPlaces } from '../src/pages/mirror/parts.js';
import { treeOf } from '../src/settings/sections.js';
import { TEXTS } from '../src/texts/index.js';
import { contract } from './helpers/contract.js';

// The notes on Home: what is said about their time, and where their tile could go. How they are written and sent is in
// test/pages/notes.test.js.

const { shortNameOf } = createRequire(import.meta.url)('../../backend/src/brief/who.js');
const { moduleTypes, sections } = contract('settings');
const { en, de } = TEXTS;
const at = (text) => new Date(`2026-03-${text}`);

test('the end and the beginning of a note, as somebody would say it', () => {
  const now = at('18T17:42');
  const said = (until, from = now) => [en, de].map(({ home, format }) => home.write.until(endOf(until, format, from)));
  assert.deepEqual(said(at('18T18:12')), ['On the mirror until 18:12.', 'Auf dem Spiegel bis 18:12 Uhr.']);
  assert.deepEqual(said(at('19T00:00')), ['On the mirror until midnight.', 'Auf dem Spiegel bis Mitternacht.']);
  assert.deepEqual(said(at('19T20:00')), ['On the mirror until tomorrow at 20:00.', 'Auf dem Spiegel bis morgen um 20:00 Uhr.']);
  assert.deepEqual(said(at('19T20:00'), at('18T23:59')), ['On the mirror until tomorrow at 20:00.', 'Auf dem Spiegel bis morgen um 20:00 Uhr.']);
  assert.deepEqual(said(at('19T00:15'), at('18T23:45'))[0], 'On the mirror until 00:15.', 'in half an hour nobody says tomorrow');

  const line = (name, sent, until) => [en, de].map(({ home, format }) => home.write.line(name, sent && sentAt(sent, format, now), until && endOf(until, format, now)));
  assert.deepEqual(line('Ben', at('18T06:48'), at('19T00:00')), ['Ben, 06:48. Until midnight.', 'Ben, 06:48 Uhr. Bis Mitternacht.']);
  assert.deepEqual(line('Ben', at('17T21:48'), at('18T20:00')), ['Ben, yesterday at 21:48. Until 20:00.', 'Ben, gestern um 21:48 Uhr. Bis 20:00 Uhr.']);
  assert.deepEqual(line('', at('17T21:48'), at('18T20:00')), ['Yesterday at 21:48. Until 20:00.', 'Gestern um 21:48 Uhr. Bis 20:00 Uhr.']);
  assert.deepEqual(line('Ben', null, null), ['Ben.', 'Ben.'], 'before the mirror knows the time');
});

test('the name below a note is the one that the mirror writes', () => {
  for (const member of [{ name: 'Lena Lindenweg', nickname: 'Leni, Mama' }, { name: ' Jonas  Lindenweg', nickname: '' }, { name: 'Mia' }, { name: 'Ben', nickname: ' , ' }, { name: '', nickname: '' }]) {
    assert.equal(signatureOf(member), shortNameOf(member), JSON.stringify(member));
  }
});

test('every sign has a name in both languages', () => {
  for (const { home } of [en, de]) assert.deepEqual(Object.keys(home.write.signs), SIGNS);
});

const family = treeOf(sections);
const withModules = (tree, modules) => ({ ...tree, modules: { ...tree.modules, ...modules } });
const rotator = (pages) => ({ type: 'module_rotator', config: { ...moduleTypes.module_rotator.config, pages: pages.map((id) => ({ id, align: 'stretch' })) } });
const clock = firstModule(family, 'clock', moduleTypes);
// A side on which nothing can be any smaller.
const full = (tree, side, types) => {
  const { columns, rows } = GRID[side];
  const [parts, places] = [{}, []];
  types.forEach((type, index) => {
    const id = `full_${index}`;
    parts[id] = type === 'module_rotator' ? rotator(['page_0']) : { type: 'calendar', config: moduleTypes.calendar.config };
    places.push({ id, x: index * (columns / types.length), y: 0, w: columns / types.length, h: rows, align: 'stretch' });
  });
  return withPlaces(withModules(tree, { ...parts, page_0: clock }), side, places);
};
const mustBeWide = (side) => ({ ...moduleTypes, calendar: { ...moduleTypes.calendar, smallest: { ...moduleTypes.calendar.smallest, [side]: { w: 1, h: GRID[side].rows } } }, module_rotator: { ...moduleTypes.module_rotator, smallest: { ...moduleTypes.module_rotator.smallest, [side]: { w: 1, h: GRID[side].rows } } } });

test('a note gets a place in the free room, without a change of anything else', () => {
  const tree = withPlaces(withModules(family, { clock_9: clock }), 'portrait', [{ id: 'clock_9', x: 0, y: 0, w: 24, h: 10, align: 'start' }]);
  assert.equal(isShown(tree, 'portrait', 'notes'), false);
  const place = placeFor(tree, moduleTypes, 'portrait', 'notes');
  assert.equal(place.how, 'free');
  assert.deepEqual(placesAt(place.tree, 'portrait')[0], placesAt(tree, 'portrait')[0]);
  assert.deepEqual([place.tree.modules[place.id].type, isShown(place.tree, 'portrait', 'notes'), isShown(place.tree, 'landscape', 'notes')], ['notes', true, false]);
});

test('on a mirror that is full the others move closer together, and it says so', () => {
  const place = placeFor(family, moduleTypes, 'portrait', 'notes');
  assert.equal(place.how, 'closer');
  assert.deepEqual(placesAt(place.tree, 'portrait').map(({ id }) => id).filter((id) => id !== place.id), placesAt(family, 'portrait').map(({ id }) => id), 'and all of them are still there');
});

test('a tile for the notes that hangs only on the other side is the same one', () => {
  const other = withPlaces(withModules(family, { notes_1: { type: 'notes', config: {} } }), 'landscape', [{ id: 'notes_1', x: 0, y: 0, w: 15, h: 7, align: 'stretch' }]);
  const place = placeFor(other, moduleTypes, 'portrait', 'notes');
  assert.equal(place.id, 'notes_1');
  assert.equal(Object.values(place.tree.modules).filter(({ type }) => type === 'notes').length, 1);
});

test('where nothing gets any smaller a note takes turns with the slides, and without them there is no place', () => {
  const tight = mustBeWide('portrait');
  const slides = full(family, 'portrait', ['calendar', 'module_rotator']);
  const place = placeFor(slides, tight, 'portrait', 'notes');
  assert.deepEqual([place.how, place.id], ['turns', 'full_1']);
  assert.ok(isShown(place.tree, 'portrait', 'notes'));
  assert.deepEqual(placesAt(place.tree, 'portrait'), placesAt(slides, 'portrait'));

  const three = withModules(slides, { full_1: rotator(['page_0', 'page_1', 'page_2']), page_1: clock, page_2: clock });
  assert.equal(placeFor(three, tight, 'portrait', 'notes'), null, 'there are three slides already');
  assert.equal(placeFor(full(family, 'portrait', ['calendar', 'calendar']), tight, 'portrait', 'notes'), null);
});
