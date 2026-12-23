import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endOf, isChosen, nameOfWay, newWay, placesIn, problemOfWay, questionOf, usualMode, withEnd } from '../src/modules/ways/ways.js';
import { treeOf } from '../src/settings/sections.js';
import { TEXTS } from '../src/texts/index.js';
import { contract } from './helpers/contract.js';

const tree = treeOf(contract('settings').sections);
const { en, de } = TEXTS;
const places = placesIn(tree, en);
const way = (from, to, mode = 'car') => newWay('way_1', { from, to, mode });
const HOME = { type: 'home' };

test('a way can begin and end at every place that the mirror knows', () => {
  const named = Object.fromEntries(places.map(({ key, name }) => [key, name]));
  assert.equal(named.home, 'Our home');
  assert.equal(named['member_work member_1'], 'Jonas: Work');
  assert.equal(named['member_school member_3'], 'Mia: School or nursery');
  assert.equal(named['saved_place place_1'], 'Schwimmbad');
  assert.equal(named.home_airport, 'Airport');
  assert.equal(new Set(Object.keys(named)).size, places.length);
});

test('an end keeps all four of its values, and another one leaves nothing of it behind', () => {
  const custom = { type: 'custom', id: '', label: 'Oma', address: 'Lindenweg 4, Bremen' };
  const before = way(HOME, custom);
  assert.deepEqual(endOf(before, 'to'), custom);
  assert.deepEqual(endOf(withEnd(before, 'to', { type: 'member_work', id: 'member_1' }), 'to'), { type: 'member_work', id: 'member_1', label: '', address: '' });
  assert.deepEqual(endOf(before, 'from'), { type: 'home', id: '', label: '', address: '' });
});

test('a new way has exactly the settings of the ones that the mirror has', () => {
  assert.deepEqual(Object.keys(way(HOME, HOME)).sort(), Object.keys(tree.modules.travel_1.config.items[0]).sort());
});

test('a way is chosen when both ends are, and another address needs one', () => {
  assert.equal(isChosen(null), false);
  assert.equal(isChosen(HOME), true);
  assert.equal(isChosen({ type: 'custom', address: '' }), false);
  assert.equal(isChosen({ type: 'custom', address: 'Lindenweg 4, Bremen' }), true);
});

test('without a name of its own a way has the one of its goal', () => {
  assert.equal(nameOfWay(way(HOME, { type: 'member_work', id: 'member_1' }), places, en), 'Jonas: Work');
  assert.equal(nameOfWay({ ...way(HOME, HOME), label: ' Büro ' }, places, en), 'Büro');
  assert.equal(nameOfWay(way(HOME, { type: 'custom', address: 'Lindenweg 4' }), places, en), 'Lindenweg 4');
  assert.equal(nameOfWay(way(HOME, { type: 'saved_place', id: 'gone' }), places, en), en.modules.ways.gone);
});

test('a new way goes as the person usually does, or else the family', () => {
  const with1 = (mode, travelMode = 'bike') => ({ household: { travelMode, members: [{ id: 'member_1', commute: { mode } }] } });
  assert.equal(usualMode(with1('walk'), { id: 'member_1' }), 'walk');
  assert.equal(usualMode(with1('train'), { id: 'member_1' }), 'public_transport');
  assert.equal(usualMode(with1('auto'), { id: 'member_1' }), 'bike');
  assert.equal(usualMode(with1('auto', ''), { id: 'member_1' }), 'car');
  assert.equal(usualMode(with1('walk', ''), {}), 'car');
});

test('a name and a way that is not shown lead to no new question', () => {
  const ways = [{ ...way(HOME, HOME), label: 'A' }, { ...way(HOME, HOME), id: 'way_2', enabled: false }];
  assert.deepEqual(questionOf(ways), questionOf([{ ...ways[0], label: 'B' }]));
  assert.notDeepEqual(questionOf(ways), questionOf([{ ...ways[0], mode: 'bike' }]));
});

test('every reason has a sentence in both languages, and leads to where it can be put right', () => {
  const work = way(HOME, { type: 'member_work', id: 'member_1' });
  const problem = (code, more = {}, texts = en, of = work, known = places) => problemOfWay(of, { code, service: 'google_routes', durationMinutes: null, ...more }, known, texts);
  // As in the head of backend/src/travel/items.js
  for (const texts of [en, de]) {
    for (const code of ['no_from', 'no_to', 'unknown_from', 'unknown_to', 'no_transit', 'auth', 'limit', 'network', 'format', 'not_found']) {
      const { text } = problem(code, {}, texts);
      assert.ok(text.length > 10 && !/undefined/.test(text), `${code}: ${text}`);
    }
  }
  assert.equal(problem(''), null);
  assert.deepEqual(problem('unknown_to'), { text: en.modules.ways.problems.unknown_to(), page: 'people/member_1', button: 'To Jonas: Work' });
  assert.equal(problem('auth').page, 'connections/googleRoutes');
  assert.equal(problem('auth', { service: 'openrouteservice' }).page, 'connections/openRouteService');
  assert.equal(problem('not_found').page, undefined);
  assert.match(problem('auth', { durationMinutes: 12 }).text, /refuses the key\. The time is an estimate\.$/);
  assert.equal(problem('unknown_to', {}, en, way(HOME, { type: 'custom', address: 'x' })).page, undefined, 'another address is entered in the row itself');
  // The mirror answers from what is saved.
  assert.equal(problem('no_to').text, 'The time comes after you save.');
  const empty = places.map((place) => ({ ...place, address: '' }));
  assert.equal(problem('no_to', {}, en, work, empty).text, 'The goal has no address yet.');
});
