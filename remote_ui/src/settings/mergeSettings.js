// Puts together what was changed on this page and what another device has saved, by what is one choice for a person.
//
// The mirror can store one choice at several places: an address and its spot on the map, the people and the kind of a
// calendar, where all the parts stand, a part and its place. Half of one and half of another would be a third one that nobody
// has chosen. So the person is asked once, and gets one of the two whole.

import { differences, typeAt } from './changes.js';
import { THINGS, homeOf } from './homes.js';
import { isSame, mergeChanges } from './merge.js';
import { bringBack, getAt, idOf, inOrder, isListWithIds, isObject, setAt, weave } from './paths.js';

const STANDS = /^\/layouts\/([^/]+)\/places\/[^/]+\/[xywh]$/;
const AI = /^\/services\/llm\/(provider|model)$/; // a model of one service is none of another one
const ADDRESSES = ['address', 'work', 'school'];
const AT_SEVERAL_PLACES = [...ADDRESSES, 'place', 'owner', 'stands', 'model'];

const changesIn = (saved, now) => differences(saved, now).map(({ path, kind }) => {
  const [, side] = path.match(STANDS) ?? [];
  const home = homeOf(path, typeAt(now, path) ?? typeAt(saved, path));
  const own = (side && { key: `stands ${side}`, label: 'stands' }) || (AI.test(path) && { key: 'model', label: 'model' }) || (home.label === 'order' && { key: path });
  return { ...home, ...own, path: path.replace(/(\/location)\/.+$/, '$1'), kind };
});

// What one side removed and the other side changed: a question about everything that went with it. When it was removed on the
// other device, what was changed here is only worth something together with it. When it was removed here, it cannot stand at the
// place that it got there.
//   there  the settings of the side that did not remove it
//   -> [[key, { gone, paths }]]
const removals = (changes, others, there, both, areOthersHere) => {
  const below = (list, thing) => list.filter(({ address }) => address === thing || address.startsWith(`${thing}/`));
  // Lists are together already. What the other side put into a tile stays in it, but a new place of the tile goes with it.
  const withIt = (thing) => (areOthersHere ? ({ label }) => label !== 'order' : ({ address, label, kind }) => address === thing && THINGS.includes(label) && kind === 'added');
  const removed = changes
    .filter(({ label, kind }) => THINGS.includes(label) && kind === 'removed')
    .filter(({ path, address }) => both.includes(path) || below(others, address).length > 0)
    .filter(({ address }) => !changes.some((each) => each.kind === 'added' && each.address === address)); // it only stands somewhere else
  return [...new Set(removed.map(({ address }) => address))].flatMap((address) => {
    // A tile goes together with its places, and the other side can have taken it from one of them as well. The shortest path is
    // the tile itself.
    const [gone] = removed.filter((each) => each.address === address && getAt(there, each.path) !== undefined).map(({ path }) => path).sort((a, b) => a.length - b.length);
    if (!gone) return [];
    const away = below(changes, address).filter(({ kind }) => kind === 'removed');
    return [[`gone ${address}`, { gone, paths: [...new Set([...away, ...below(others, address).filter(withIt(address))].map(({ path }) => path))] }]];
  });
};

// The same address on both sides is no question, one of them can only know its spot. And the mirror looks up the spot of an
// address that somebody typed, which is no change of the other device.
//   -> the spot, or undefined when there are two addresses
const spotWithoutQuestion = (had, has, there) => {
  if (has.address === there.address) return has.location ?? there.location;
  return there.address === had.address ? has.location : undefined;
};

// What a new thing has before somebody chooses something.
const isNothing = (value) => value === '' || value === 'auto' || value === null || value === undefined || (Array.isArray(value) && !value.length);
const startOf = (mine, theirs) => {
  if (isSame(mine, theirs) || isNothing(mine)) return mine;
  if (isNothing(theirs)) return theirs;
  return isObject(mine) && isObject(theirs) ? startOfNew(mine, theirs) : undefined;
};
const startOfNew = (mine, theirs) => Object.fromEntries(Object.keys(theirs).map((key) => [key, startOf(mine[key], theirs[key])]).filter(([, value]) => value !== undefined));

// The same tile can be new on both sides. Then they are compared field by field, and what only one side has filled in is no
// question.
//   -> `saved` with these things in it, as they were before somebody chose something
const withNewOnBoth = (saved, draft, stored) => {
  if (saved === undefined) return isObject(draft) && isObject(stored) ? startOfNew(draft, stored) : undefined;
  const all = [saved, draft, stored];
  if (all.every(isObject)) {
    const keys = [...new Set([...Object.keys(saved), ...Object.keys(stored)])];
    return Object.fromEntries(keys.map((key) => [key, withNewOnBoth(saved[key], draft[key], stored[key])]).filter(([, value]) => value !== undefined));
  }
  if (!all.every(isListWithIds)) return saved;
  const [had, here, there] = all.map((list) => new Map(list.map((item) => [idOf(item), item])));
  const items = [...new Set([...had.keys(), ...there.keys()])].map((id) => withNewOnBoth(had.get(id), here.get(id), there.get(id))).filter((item) => item !== undefined);
  return inOrder(items, weave([...had.keys()], [...there.keys()]));
};

//   -> { merged, both: [{ key, path, gone? }] }
//      both  what somebody has to decide. All with one `key` are one question, and everything in it stays as it is here until
//            then. `gone` is the path of the thing that one side removed
export const mergeSettings = (before, draft, stored) => {
  const saved = withNewOnBoth(before, draft, stored);
  const { merged, both } = mergeChanges(saved, draft, stored);
  const [mine, theirs] = [changesIn(saved, draft), changesIn(saved, stored)];
  const gone = new Map([...removals(mine, theirs, stored, both, false), ...removals(theirs, mine, draft, both, true)]);
  const isInGone = new Set([...gone.values()].flatMap(({ paths }) => paths));

  const choices = new Map();
  [mine, theirs].forEach((changes) => changes.filter(({ path }) => !isInGone.has(path)).forEach(({ key, label, path }) => {
    if (!choices.has(key)) choices.set(key, { label, paths: new Set(), sides: new Set() });
    choices.get(key).paths.add(path);
    choices.get(key).sides.add(changes);
  }));

  const asked = [];
  let result = merged;
  const askAbout = (key, paths, more) => paths.map((path) => ({ key, path, ...more })).filter((each) => isOpen(each, draft, stored)).forEach((each) => {
    asked.push(each);
    result = bringBack(result, draft, each.path);
  });
  gone.forEach(({ paths, gone: thing }, key) => askAbout(key, paths, { gone: thing }));
  choices.forEach(({ label, paths: all, sides }, key) => {
    const paths = [...all];
    if (!paths.some((path) => both.includes(path)) && !(sides.size === 2 && AT_SEVERAL_PLACES.includes(label))) return;
    // Only the order is asked about.
    if (label === 'order') {
      asked.push({ key, path: key });
      return;
    }
    const place = ADDRESSES.includes(label) && paths[0].replace(/\/[^/]+$/, '');
    const spot = place ? spotWithoutQuestion(...[saved, draft, stored].map((tree) => getAt(tree, place))) : undefined;
    if (spot === undefined) askAbout(key, paths);
    else result = setAt(result, `${place}/location`, spot);
  });
  return { merged: result, both: asked };
};

// Whether a question is still one. It is none when both have the same by now, or both have removed the thing.
export const isOpen = ({ path, gone }, draft, saved) => !isSame(getAt(draft, path), getAt(saved, path))
  && !(gone && getAt(draft, gone) === undefined && getAt(saved, gone) === undefined);

// Takes what the other device has. In a list with another order, what was added here stays.
export const takeTheirs = (draft, saved, path) => {
  if (homeOf(path, typeAt(saved, path)).label !== 'order') return bringBack(draft, saved, path);
  const [mine, theirs] = [draft, saved].map((tree) => getAt(tree, path));
  return setAt(draft, path, inOrder(mine, weave(theirs.map(idOf), mine.map(idOf))));
};
