// Two copies of the settings can change at the same time: this page, and another device or an answer to a question.
// Only what was changed on this page goes over what the mirror has.

import { idOf, inOrder, isListWithIds, isObject, pathTo, weave } from './paths.js';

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

const mergeObjects = (saved, draft, stored, path, both) => Object.fromEntries([...new Set([...Object.keys(stored), ...Object.keys(draft)])]
  .map((key) => [key, merge(saved[key], draft[key], stored[key], `${path}${pathTo(key)}`, both)])
  .filter(([, value]) => value !== undefined));

const mergeLists = (saved, draft, stored, path, both) => {
  const [had, has, there] = [saved, draft, stored].map((list) => new Map(list.map((item) => [idOf(item), item])));
  const merged = [...new Set([...has.keys(), ...there.keys()])]
    .map((id) => merge(had.get(id), has.get(id), there.get(id), `${path}${pathTo(id)}`, both))
    .filter((item) => item !== undefined);
  const [mine, theirs] = [[draft, stored], [stored, draft]].map(([first, second]) => inOrder(merged, weave(first.map(idOf), second.map(idOf))));
  if (!isMoved(saved, draft)) return theirs;
  if (isMoved(saved, stored) && isMoved(mine, theirs)) both.push(path);
  return mine;
};

const merge = (saved, draft, stored, path, both) => {
  if (isSame(saved, draft)) return stored;
  if (isSame(saved, stored) || isSame(draft, stored)) return draft;
  if ([saved, draft, stored].every(isObject)) return mergeObjects(saved, draft, stored, path, both);
  if ([saved, draft, stored].every(isListWithIds)) return mergeLists(saved, draft, stored, path, both);
  both.push(path);
  return draft;
};

//   saved   what this page got from the mirror
//   draft   what is on the page now
//   stored  what the mirror has now
// -> { merged, both: [path] }. `both` is what was changed here and there. It stays as it is here.
export const mergeChanges = (saved, draft, stored) => {
  const both = [];
  return { merged: merge(saved, draft, stored, '', both), both };
};
