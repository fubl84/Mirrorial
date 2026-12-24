import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countThings, groupChanges, listChanges } from '../src/settings/changes.js';
import { bringBack, getAt, rowsOf, setAt } from '../src/settings/paths.js';
import { changedSections, treeOf } from '../src/settings/sections.js';
import { changeTexts, inOneLine, namesFor } from '../src/settings/words.js';
import { TEXTS } from '../src/texts/index.js';
import { contract, revisionOf } from './helpers/contract.js';

const { sections } = contract('settings');
const tree = treeOf(sections);
const BEN = '/household/members/member_4';
const wordsOf = (draft, language = 'en') => changeTexts(listChanges(tree, draft), namesFor({ saved: tree, draft, names: {} }, TEXTS[language]), TEXTS[language]);

test('the sections come out of the tree as they went in', () => {
  assert.deepEqual(changedSections(sections, tree), {});
  // Opening and saving changes nothing, not even the order of the names.
  for (const { revision, value } of Object.values(sections)) assert.equal(revisionOf(value), revision);
});

test('only the section of a changed setting is sent, whole and with its revision', () => {
  const sent = changedSections(sections, setAt(tree, '/services/travel/homeAirport', 'BRE'));
  assert.deepEqual(Object.keys(sent), ['people']);
  assert.equal(sent.people.revision, sections.people.revision);
  assert.deepEqual(sent.people.value, setAt(sections.people.value, '/services/travel/homeAirport', 'BRE'));
});

test('something removed goes back to its old place', () => {
  const without = setAt(tree, '/household/members/member_2', undefined);
  assert.deepEqual(without.household.members.map(({ name }) => name), ['Jonas', 'Mia', 'Ben']);
  assert.deepEqual(rowsOf(tree.household.members, without.household.members).map(({ id, isRemoved }) => [id, isRemoved]), [['member_1', false], ['member_2', true], ['member_3', false], ['member_4', false]]);
  assert.deepEqual(bringBack(without, tree, '/household/members/member_2'), tree);
});

test('a path finds a tile by its entity and a name with a slash in it', () => {
  assert.equal(getAt(tree, '/modules/ha_1/config/entityCards/light.flur_eg/name'), 'Flur');
  const colored = setAt(tree, '/services/calendars/colors/a~1b', '#ef4444');
  assert.equal(colored.services.calendars.colors['a/b'], '#ef4444');
});

test('changes are named as a person would name them', () => {
  const two = setAt(setAt(tree, `${BEN}/birthdate`, '2021-05-05'), '/services/calendars/colors/calendar_source_2', '#ef4444');
  assert.deepEqual(wordsOf(two), ['Ben: birthday', 'Schule 3b: colour']);
  assert.deepEqual(wordsOf(two, 'de'), ['Ben: Geburtstag', 'Schule 3b: Farbe']);
  assert.deepEqual(wordsOf(setAt(tree, '/theme/fontSizeBase', 20)), ['Text size']);
  assert.deepEqual(wordsOf(setAt(tree, '/modules/weather_1/config/lat', 1)), ['Weather: place']);
  assert.deepEqual(wordsOf(setAt(tree, '/services/travel/homeAirport', 'BRE')), ['Stops near us: airport']);
  assert.deepEqual(wordsOf(setAt(tree, BEN, undefined)), ['Removed: Ben']);
});

test('a new thing is one change, whatever is already set in it', () => {
  const ben = getAt(tree, BEN);
  assert.deepEqual(wordsOf(setAt(tree, '/household/members/member_9', { ...ben, id: 'member_9', name: 'Ida' })), ['New: Ida']);
  const calendar = setAt(tree, '/sources/calendar_source_9', { id: 'calendar_source_9', type: 'ics', name: 'Chor', enabled: true, ownerEmails: [] });
  assert.deepEqual(wordsOf(setAt(calendar, '/services/calendars/colors/calendar_source_9', '#ef4444')), ['New: Chor']);
});

test('one tile that is moved and gets larger is one thing, and a new one stands before what made room for it', () => {
  const SPOT = '/layouts/portrait/places/weather_1';
  const moved = setAt(setAt(setAt(tree, `${SPOT}/x`, 7), `${SPOT}/y`, 9), `${SPOT}/w`, 6);
  assert.equal(countThings(listChanges(tree, moved)), 1);
  const places = '/layouts/portrait/places';
  const withClock = setAt(setAt(moved, '/modules/clock_9', { type: 'clock', config: { showSeconds: false } }), places, [...getAt(moved, places), { id: 'clock_9', x: 0, y: 40, w: 4, h: 4, align: 'stretch' }]);
  assert.deepEqual(wordsOf(withClock), ['New: Clock', 'Weather: moved, size']);
  assert.equal(countThings(listChanges(tree, withClock)), 2);
  // Settings of a whole page have no thing, so each of them counts.
  assert.equal(countThings(listChanges(tree, setAt(setAt(tree, '/theme/fontSizeBase', 20), '/theme/accentColor', '#123456'))), 2);
});

test('whose a calendar was and is says so of the people too, and a question in the middle needs no full stop', () => {
  const texts = TEXTS.de;
  const words = changeTexts(groupChanges([
    { path: '/household/members/member_1/calendarIds', kind: 'changed', name: 'Lena', module: '' },
    { path: '/household/calendarRoles/nobody', kind: 'added', name: '', module: '' },
    { path: '/services/calendars/colors/nobody', kind: 'added', name: '', module: '' },
    { path: '/system/backendUrl', kind: 'changed', name: '', module: '' },
    { path: '/services/context/tripLookaheadDays', kind: 'changed', name: '', module: '' },
    { path: '/services/context/eventHintRules/answer-1', kind: 'added', name: 'Schwimmen', module: '' },
  ]), {}, texts);
  assert.deepEqual(words, ['Schwimmen: Regel', 'Lena: Kalender', 'Wem gehört er?', 'Farbe', 'Eine andere Einstellung']);
  assert.equal(inOneLine(words), 'Schwimmen: Regel. Lena: Kalender. Wem gehört er? Farbe. Eine andere Einstellung');
});

test('Christmas keeps its capital letter in the middle of an English sentence', () => {
  assert.deepEqual(wordsOf(setAt(tree, '/festive/christmas/enabled', !tree.festive.christmas.enabled)), ['Celebrations: Christmas on the mirror']);
});

test('a place and its spot on the map are one change', () => {
  const moved = setAt(setAt(tree, '/household/home/address', 'Am Ufer 3'), '/household/home/location', null);
  assert.equal(listChanges(tree, moved).length, 1);
});

test('a tile is called as on the mirror: the name that somebody gave it, else the one of Home Assistant, and its id only as the last word', () => {
  const TILE = '/modules/ha_1/config/entityCards/light.neu';
  const add = (name) => setAt(tree, '/modules/ha_1/config/entityCards', [...getAt(tree, '/modules/ha_1/config/entityCards'), { entityId: 'light.neu', name, icon: 'auto', color: '', displayType: 'medium' }]);
  const nameOf = (draft, names) => namesFor({ saved: tree, draft, names }, TEXTS.en)['light.neu'];
  assert.equal(nameOf(add('Terrasse'), { 'light.neu': 'Licht Terrasse Süd' }), 'Terrasse');
  assert.equal(nameOf(add(''), { 'light.neu': 'Licht Terrasse Süd' }), 'Licht Terrasse Süd');
  assert.equal(nameOf(add(''), {}), 'light.neu');
  assert.equal(nameOf(setAt(add('Terrasse'), TILE, undefined), { 'light.neu': 'Licht Terrasse Süd' }), 'Licht Terrasse Süd');
});

test('a calendar without a name of its own is called as at Google', () => {
  const draft = setAt(tree, '/sources/calendar_source_3/name', '');
  const saved = draft;
  assert.equal(namesFor({ saved, draft, names: { calendar_source_3: 'Abfuhr' } }, TEXTS.en).calendar_source_3, 'Abfuhr');
});
