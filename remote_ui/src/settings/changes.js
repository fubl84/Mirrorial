// What differs between two copies of the settings, in the way a person sees it: a place with its name and its coordinates is
// one change, and a new part that stands on the mirror is one too.

import { THINGS, homeOf } from './homes.js';
import { idOf, isListWithIds, isObject, pathTo } from './paths.js';
import { isMoved, isSame } from './merge.js';

const kindOf = (before, now) => (before === undefined && 'added') || (now === undefined && 'removed') || 'changed';

// -> [{ path, kind }]. It does not look into what was added or removed as a whole.
export const differences = (before, now, path = '') => {
  if (isSame(before, now)) return [];
  if (isObject(before) && isObject(now)) {
    return [...new Set([...Object.keys(before), ...Object.keys(now)])].flatMap((key) => differences(before[key], now[key], `${path}${pathTo(key)}`));
  }
  if (isListWithIds(before) && isListWithIds(now)) {
    const [old, next] = [before, now].map((list) => new Map(list.map((item) => [idOf(item), item])));
    const inside = [...new Set([...next.keys(), ...old.keys()])].flatMap((id) => differences(old.get(id), next.get(id), `${path}${pathTo(id)}`));
    return isMoved(before, now) ? [...inside, { path, kind: 'changed' }] : inside;
  }
  return [{ path, kind: kindOf(before, now) }];
};

export const typeAt = (tree, path) => (path.startsWith('/modules/') ? tree?.modules?.[path.split('/')[2]]?.type : undefined);

// Puts together what belongs to one setting.
//   changes  [{ path, kind, module?, name? }], from here or from the states that the mirror keeps
//   -> [{ ...homeOf(path), path, kind, name, module, isThing }]
export const groupChanges = (changes) => {
  const groups = new Map();
  changes.forEach(({ path, kind, module, name }) => {
    const home = homeOf(path, module || undefined);
    const isThing = THINGS.includes(home.label);
    const key = isThing ? `${home.key} ${kind}` : home.key;
    if (!groups.has(key)) groups.set(key, { ...home, path, kind, name, module, isThing });
  });
  // What somebody set in a new part goes with the part.
  const isNew = new Set([...groups.values()].filter(({ isThing, kind }) => isThing && kind === 'added').map(({ address }) => address));
  // The new clock is what somebody did, and what moved to make room for it comes after. What no page has comes last.
  const place = ({ address, isThing, rank }) => (isThing ? 0 : (address ? 1 : 2)) * 1000 + rank;
  return [...groups.values()].filter(({ address, isThing }) => isThing || !isNew.has(address)).sort((a, b) => place(a) - place(b));
};

// How many things that is about: a tile that was moved and got larger is one.
//   changes  of groupChanges()
export const countThings = (changes) => new Set(changes.map(({ address, key, thing }) => (thing ? address : key))).size;

export const listChanges = (before, now) => groupChanges(
  differences(before, now).map((change) => ({ ...change, module: typeAt(now, change.path) ?? typeAt(before, change.path) })),
);

const namesOfParts = (modules = {}) => Object.values(modules).flatMap(({ config }) => [
  ...[...(config?.entityCards ?? []), ...(config?.things ?? [])].map(({ entityId, name }) => [entityId, name]),
  ...(config?.items ?? []).map(({ id, label }) => [id, label]),
]);
// -> { id: name } of the people, places, bins, calendars, tiles and ways, '' for one without a name. The names of the parts are words
// of the page.
export const namesIn = ({ household, sources, modules } = {}) => Object.fromEntries([
  ...[...(household?.members ?? []), ...(household?.savedPlaces ?? []), ...(household?.bins ?? []), ...(sources ?? [])].map(({ id, name }) => [id, name]),
  ...namesOfParts(modules),
]);
