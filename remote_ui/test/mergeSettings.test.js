import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSettings, takeTheirs } from '../src/settings/mergeSettings.js';
import { getAt, setAt } from '../src/settings/paths.js';
import { treeOf } from '../src/settings/sections.js';
import { contract } from './helpers/contract.js';

// One choice of a person can be stored at several places. Two devices change it, and never is half of it from here and half
// from there.

const tree = treeOf(contract('settings').sections);
const MEMBERS = '/household/members';
const HOME = '/household/home';
const BINS = 'calendar_source_3';
const ROLE = `/household/calendarRoles/${BINS}`;
const WEATHER = '/modules/weather_1';
const STANDS = '/layouts/portrait/places/weather_1';

const change = (changes, from = tree) => Object.entries(changes).reduce((now, [path, value]) => setAt(now, path, value), from);
const keysIn = (both) => [...new Set(both.map(({ key }) => key))];
// Answers every question the same way. -> what is saved then
const answer = ({ merged, both }, whose, theirs) => (whose === 'mine' ? merged : both.reduce((now, { path }) => takeTheirs(now, theirs, path), merged));

const spotOf = (address, number) => ({ [`${HOME}/address`]: address, [`${HOME}/location`]: number && { latitude: number, longitude: number, address } });

test('an address never gets the spot of another one, when the mirror found the old one in the meantime', () => {
  const saved = change(spotOf('Am Ufer 3', null));
  const { merged, both } = mergeSettings(saved, change(spotOf('Schulgasse 1', null), saved), change(spotOf('Am Ufer 3', 53), saved));
  assert.deepEqual(both, []);
  assert.deepEqual(getAt(merged, HOME), getAt(change(spotOf('Schulgasse 1', null), saved), HOME));
});

test('the spot that the mirror found for the address that was typed here is no change of somebody else', () => {
  const { merged, both } = mergeSettings(tree, change(spotOf('Am Ufer 3', null)), change(spotOf('Am Ufer 3', 53)));
  assert.deepEqual(both, []);
  assert.equal(getAt(merged, `${HOME}/location/latitude`), 53);
});

test('two addresses are one question, and the answer brings its spot along', () => {
  const [mine, theirs] = [change(spotOf('Am Ufer 3', 1)), change(spotOf('Schulgasse 1', 2))];
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['people/home address']);
  assert.deepEqual(getAt(answer(found, 'mine', theirs), HOME), getAt(mine, HOME));
  assert.deepEqual(getAt(answer(found, 'theirs', theirs), HOME), getAt(theirs, HOME));
});

test('two spots of the same address are no question', () => {
  const { address } = getAt(tree, HOME);
  const [mine, theirs] = [change(spotOf(address, 1)), change(spotOf(address, 2))];
  assert.deepEqual(mergeSettings(tree, mine, theirs), { merged: mine, both: [] });
});

test('the town of the weather and its coordinates are one question', () => {
  const town = (location, number) => change({ [`${WEATHER}/config/location`]: location, [`${WEATHER}/config/lat`]: number, [`${WEATHER}/config/lon`]: number });
  const [mine, theirs] = [town('Delmenhorst', 1), town('Bremerhaven', 2)];
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['mirror/weather_1 place']);
  for (const [whose, side] of Object.entries({ mine, theirs })) assert.deepEqual(getAt(answer(found, whose, theirs), WEATHER), getAt(side, WEATHER));
});

test('whose a calendar is, is one question about the people and the kind', () => {
  const owned = (id, role) => change({ [`${MEMBERS}/${id}/calendarIds`]: [...getAt(tree, `${MEMBERS}/${id}/calendarIds`), BINS], [ROLE]: { role, info: null, work: false, mayLeave: false } });
  const ownerIn = (now) => [getAt(now, ROLE), now.household.members.map(({ calendarIds }) => calendarIds.includes(BINS))];
  const [mine, theirs] = [owned('member_3', 'person'), owned('member_4', 'person')];
  const everybody = change({ [ROLE]: { role: 'shared', info: null, work: false, mayLeave: false } });
  for (const other of [theirs, everybody]) {
    const found = mergeSettings(tree, mine, other);
    assert.deepEqual(keysIn(found.both), [`people/${BINS} owner`]);
    assert.deepEqual(ownerIn(answer(found, 'mine', other)), ownerIn(mine));
    assert.deepEqual(ownerIn(answer(found, 'theirs', other)), ownerIn(other));
  }
});

test('the AI service and its model are one question: a model of one service is none of another one', () => {
  const ai = (now) => [getAt(now, '/services/llm/provider'), getAt(now, '/services/llm/model')];
  const service = change({ '/services/llm/provider': 'openai', '/services/llm/model': 'gpt-6-luna' });
  const model = change({ '/services/llm/model': 'claude-sonnet-5-5' });
  for (const [mine, theirs] of [[service, model], [model, service]]) {
    const found = mergeSettings(tree, mine, theirs);
    assert.equal(keysIn(found.both).length, 1);
    assert.deepEqual([ai(answer(found, 'mine', theirs)), ai(answer(found, 'theirs', theirs))], [ai(mine), ai(theirs)]);
  }
});

test('two devices that move parts in the same layout are one question, and in two layouts none', () => {
  const [mine, theirs] = [change({ [`${STANDS}/x`]: 0 }), change({ [`${STANDS}/y`]: 9 })];
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['stands portrait']);
  assert.deepEqual(getAt(answer(found, 'mine', theirs), STANDS), getAt(mine, STANDS));
  assert.deepEqual(getAt(answer(found, 'theirs', theirs), STANDS), getAt(theirs, STANDS));
  const [side] = tree.layouts.landscape.places;
  assert.deepEqual(mergeSettings(tree, mine, change({ [`/layouts/landscape/places/${side.id}/y`]: side.y + 1 })).both, []);
});

test('a part that one side removed comes back with its place, or goes with everything', () => {
  const without = change({ [WEATHER]: undefined, [STANDS]: undefined, '/layouts/landscape/places/weather_1': undefined });
  const named = change({ [`${WEATHER}/config/displayName`]: 'Draußen' });
  for (const [mine, theirs] of [[named, without], [without, named]]) {
    const found = mergeSettings(tree, mine, theirs);
    assert.deepEqual(keysIn(found.both), ['gone mirror/weather_1']);
    assert.ok(found.both.every(({ gone }) => getAt(without, gone) === undefined && getAt(named, gone)));
    for (const [whose, side] of Object.entries({ mine, theirs })) assert.deepEqual(answer(found, whose, theirs), side);
  }
});

test('a part that went to the parts that take turns is not gone', () => {
  const turns = (pages) => ({ '/modules/turns_1': { type: 'module_rotator', config: { pages, rotationSeconds: 20, animation: 'blend' } } });
  const saved = change(turns([]));
  const theirs = change({ [STANDS]: undefined, ...turns([{ id: 'weather_1', align: 'start' }]) }, saved);
  const { merged, both } = mergeSettings(saved, change({ [`${WEATHER}/config/displayName`]: 'Draußen' }, saved), theirs);
  assert.deepEqual(both, []);
  assert.deepEqual(merged, change({ [`${WEATHER}/config/displayName`]: 'Draußen' }, theirs));
});

const [TILES, PLACE] = ['/modules/ha_1/config/entityCards', '/layouts/portrait/places/ha_1'];
const tiles = getAt(tree, TILES);

test('two orders are a question, and each answer keeps the tile that is new on the other device', () => {
  const theirs = change({ [TILES]: [...tiles.toReversed(), { ...tiles[0], entityId: 'light.neu' }] });
  const found = mergeSettings(tree, change({ [TILES]: [tiles[1], tiles[0], ...tiles.slice(2)] }), theirs);
  assert.deepEqual(keysIn(found.both), [TILES]);
  for (const whose of ['mine', 'theirs']) assert.ok(getAt(answer(found, whose, theirs), `${TILES}/light.neu`), whose);
});

test('a part that another device took off the mirror keeps its new tile when it comes back with another order', () => {
  const theirs = change({ [PLACE]: undefined, [TILES]: [...tiles, { ...tiles[0], entityId: 'light.neu' }] });
  const kept = answer(mergeSettings(tree, change({ [TILES]: tiles.toReversed() }), theirs), 'mine', theirs);
  assert.ok(getAt(kept, PLACE) && getAt(kept, `${TILES}/light.neu`));
});

test('a part that is kept after all has what both devices changed in it', () => {
  const theirs = change({ [`${WEATHER}/config/lat`]: 1, [`${WEATHER}/config/lon`]: 1 });
  const found = mergeSettings(tree, change({ [STANDS]: undefined, [`${WEATHER}/config/displayName`]: 'Draußen' }), theirs);
  assert.deepEqual(answer(found, 'theirs', theirs), change({ [`${WEATHER}/config/displayName`]: 'Draußen' }, theirs));
});

test('a person who is gone on another device comes back with the calendar that was given here', () => {
  const theirs = change({ [`${MEMBERS}/member_3`]: undefined });
  const mine = change({ [`${MEMBERS}/member_3/calendarIds`]: ['calendar_source_2', BINS] });
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(found.both, [{ key: 'gone people/member_3', path: `${MEMBERS}/member_3`, gone: `${MEMBERS}/member_3` }]);
  assert.deepEqual(answer(found, 'mine', theirs), mine);
});

test('a part that was taken off the mirror here keeps the tile that another device put into it', () => {
  const theirs = change({ [TILES]: [{ ...tiles[0], entityId: 'light.neu' }, ...tiles.toReversed()] });
  const found = mergeSettings(tree, change({ [PLACE]: undefined }), theirs);
  assert.deepEqual(keysIn(found.both), ['gone mirror/ha_1']);
  const kept = answer(found, 'mine', theirs);
  assert.deepEqual([getAt(kept, TILES), getAt(kept, PLACE)], [getAt(theirs, TILES), undefined]);
});

test('a calendar that another device removed comes back with its owner and its colour', () => {
  // The mirror takes its number out of everything.
  const members = tree.household.members.map((member) => ({ ...member, calendarIds: member.calendarIds.filter((id) => id !== 'calendar_source_2') }));
  const theirs = change({ '/sources/calendar_source_2': undefined, [MEMBERS]: members, '/household/calendarRoles/calendar_source_2': undefined, '/services/calendars/colors/calendar_source_2': undefined });
  const mine = change({ '/sources/calendar_source_2/name': 'Schule' });
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['gone people/calendar_source_2']);
  assert.deepEqual(answer(found, 'mine', theirs), mine);
  assert.deepEqual(answer(found, 'theirs', theirs), theirs);
});

test('a calendar that is gone leaves no number behind, also when it got another owner here', () => {
  const theirs = change({ '/sources/calendar_source_2': undefined, '/household/calendarRoles/calendar_source_2': undefined, [`${MEMBERS}/member_3/calendarIds`]: [] });
  const mine = change({ [`${MEMBERS}/member_3/calendarIds`]: [], [`${MEMBERS}/member_4/calendarIds`]: ['calendar_source_5:ba083477', 'calendar_source_2'] });
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['gone people/calendar_source_2']);
  assert.deepEqual(answer(found, 'theirs', theirs), theirs);
  assert.deepEqual(answer(found, 'mine', theirs), mine);
});

test('the same thing removed on two devices is no question', () => {
  const without = change({ '/sources/calendar_source_2': undefined });
  const more = change({ '/household/calendarRoles/calendar_source_2': undefined }, without);
  assert.deepEqual(mergeSettings(tree, without, more), { merged: more, both: [] });
});

test('different words in one list come together without a question', () => {
  const TAGS = `${MEMBERS}/member_4/tags`;
  const { merged, both } = mergeSettings(tree, change({ [TAGS]: ['Keks'] }), change({ [TAGS]: ['Krümel'] }));
  assert.deepEqual([getAt(merged, TAGS).toSorted(), both], [['Keks', 'Krümel'], []]);
});

test('the same tile that both devices added is compared field by field, and only what both have filled in is a question', () => {
  const tile = (more) => ({ entityId: 'light.neu', displayType: 'medium', icon: 'auto', name: '', color: '', ...more });
  const [mine, theirs] = [change({ [TILES]: [tile({ name: 'Garten', color: '#22c55e' }), ...tiles] }), change({ [TILES]: [...tiles, tile({ name: 'Terrasse', icon: 'light' })] })];
  const found = mergeSettings(tree, mine, theirs);
  assert.deepEqual(found.both.map(({ path }) => path), [`${TILES}/light.neu/name`]);
  assert.deepEqual(getAt(answer(found, 'mine', theirs), TILES), [tile({ name: 'Garten', color: '#22c55e', icon: 'light' }), ...tiles]);
  assert.equal(getAt(answer(found, 'theirs', theirs), `${TILES}/light.neu/name`), 'Terrasse');
  assert.deepEqual(mergeSettings(tree, mine, mine), { merged: mine, both: [] });
});

test('a part that both devices hang up at another place is one question about where the parts stand', () => {
  const saved = change({ [PLACE]: undefined });
  const place = getAt(tree, PLACE);
  const [mine, theirs] = [change({ [PLACE]: place }, saved), change({ [PLACE]: { ...place, y: place.y + 1 } }, saved)];
  const found = mergeSettings(saved, mine, theirs);
  assert.deepEqual(keysIn(found.both), ['stands portrait']);
  for (const [whose, side] of Object.entries({ mine, theirs })) assert.deepEqual(getAt(answer(found, whose, theirs), PLACE), getAt(side, PLACE));
});
