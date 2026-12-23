// Two copies of the settings can change at the same time: this page, and another device or an answer to a question.
// Only what was changed on this page goes over what the mirror has.

import { idOf, isListWithIds, isObject, pathTo } from './paths.js';

export const isSame = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSame(item, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => isSame(a[key], b[key]));
  }
  return Object.is(a, b);
};

// Whether the things that are in both lists stand in another order.
export const isMoved = (before, now) => {
  const [old, next] = [before.map(idOf), now.map(idOf)];
  return !isSame(old.filter((id) => next.includes(id)), next.filter((id) => old.includes(id)));
};

// A spot on the map belongs together. Half of one and half of another would be a third one.
const isWhole = (path) => path.endsWith('/location');
// The mirror looks up the spot of an address that somebody typed. That is no change of its own.
const isLookedUp = (key, draft, stored) => key === 'location' && draft.location === null && draft.address !== undefined && draft.address === stored.address;

const mergeObjects = (saved, draft, stored, path, both) => Object.fromEntries([...new Set([...Object.keys(stored), ...Object.keys(draft)])]
  .map((key) => [key, isLookedUp(key, draft, stored) ? stored[key] : merge(saved[key], draft[key], stored[key], `${path}${pathTo(key)}`, both)])
  .filter(([, value]) => value !== undefined));

const mergeLists = (saved, draft, stored, path, both) => {
  const [had, has, there] = [saved, draft, stored].map((list) => new Map(list.map((item) => [idOf(item), item])));
  const inOrderOf = (first, second) => [...new Set([...first, ...second].map(idOf))].flatMap((id) => (merged.has(id) ? [merged.get(id)] : []));
  const merged = new Map([...new Set([...has.keys(), ...there.keys()])]
    .map((id) => [id, merge(had.get(id), has.get(id), there.get(id), `${path}${pathTo(id)}`, both)])
    .filter(([, item]) => item !== undefined));
  const mine = inOrderOf(draft, stored);
  const theirs = inOrderOf(stored, draft);
  if (!isMoved(saved, draft)) return theirs;
  if (isMoved(saved, stored) && isMoved(mine, theirs)) both.push({ path, mine, theirs });
  return mine;
};

const merge = (saved, draft, stored, path, both) => {
  if (isSame(saved, draft)) return stored;
  if (isSame(saved, stored) || isSame(draft, stored)) return draft;
  if ([saved, draft, stored].every(isObject) && !isWhole(path)) return mergeObjects(saved, draft, stored, path, both);
  if ([saved, draft, stored].every(isListWithIds)) return mergeLists(saved, draft, stored, path, both);
  both.push({ path, mine: draft, theirs: stored });
  return draft;
};

//   saved   what this page got from the mirror
//   draft   what is on the page now
//   stored  what the mirror has now
// -> { merged, both: [{ path, mine, theirs }] }. `both` is what was changed here and there, and stays as it is here until
//    somebody has decided. undefined means that it was removed.
export const mergeChanges = (saved, draft, stored) => {
  const both = [];
  return { merged: merge(saved, draft, stored, '', both), both };
};
