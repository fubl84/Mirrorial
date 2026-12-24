// What is different between two states of the settings, for the list of the last changes.
//
//   -> [{ path, kind, name, module }]   kind: 'added', 'removed' or 'changed'. name: of the person, place, calendar or tile that
//                                       it is about, of a rule of the brief its words. module: the type of the part. Both are '' when there is none. The page
//                                       makes the words

const { isDeepStrictEqual } = require('node:util');
const { isObject } = require('../runtime/jsonStore');
const { idOf, nameInPath } = require('./schema');

const at = (part, key) => (Array.isArray(part) ? part.find((item) => idOf(item) === key) : part?.[key]);
const areThings = (list) => list.every((item) => idOf(item) !== undefined);
const union = (one, other) => [...new Set([...one, ...other])];

// -> [{ keys, kind }], keys is the path as a list. A thing that is only on one side is one difference, and so is another order.
const differences = (before, after, keys = []) => {
  if (isDeepStrictEqual(before, after)) return [];
  const isList = Array.isArray(before) && Array.isArray(after) && areThings(before) && areThings(after);
  const own = { keys, kind: (before === undefined && 'added') || (after === undefined && 'removed') || 'changed' };
  if (!isList && !(isObject(before) && isObject(after))) return [own];
  const [old, now] = [before, after].map((part) => (isList ? part.map(idOf) : Object.keys(part)));
  const both = (names, others) => names.filter((name) => others.includes(name));
  const inside = union(old, now)
    // The spot on the map follows the address, and is no setting that somebody sees.
    .filter((key) => !(key === 'location' && before.address !== after.address))
    .flatMap((key) => {
      const found = differences(at(before, key), at(after, key), [...keys, key]);
      return key === 'location' && found.length ? [{ keys: [...keys, key], kind: 'changed' }] : found;
    });
  return isList && !isDeepStrictEqual(both(old, now), both(now, old)) ? [own, ...inside] : inside;
};

const nameIn = (tree, keys, calendarName) => {
  const [root, second, third, fourth] = keys;
  if (root === 'household' && second === 'home') return tree.household?.home?.label || '';
  if (root === 'household' && second === 'calendarRoles' && third) return calendarName(third);
  if (root === 'services' && second === 'calendars' && fourth) return calendarName(fourth);
  let [part, name] = [tree, ''];
  keys.forEach((key) => {
    const inList = Array.isArray(part);
    part = at(part, key);
    if (inList && typeof part?.name === 'string') name = part.name;
    if (inList && isObject(part?.match)) name = part.match.words?.join(', ') ?? part.match.title ?? '';
  });
  return name;
};

const moduleIn = ({ modules = {} }, [root, second, third, fourth]) => {
  if (root === 'modules') return modules[second]?.type || '';
  return root === 'layouts' && third === 'places' ? modules[fourth]?.type || '' : '';
};

//   calendarName  (number of a calendar) -> its name or ''
const describeChanges = (before, after, calendarName = () => '') => differences(before, after).map(({ keys, kind }) => ({
  path: `/${keys.map(nameInPath).join('/')}`,
  kind,
  name: nameIn(after, keys, calendarName) || nameIn(before, keys, calendarName),
  module: moduleIn(after, keys) || moduleIn(before, keys),
}));

// Two lists, one after the other, as one.
const joinChanges = (first, then) => {
  const later = new Map(then.map((change) => [change.path, change]));
  const kindOf = (old, now) => {
    if (old === 'added' && now === 'changed') return 'added';
    return old === 'removed' && now === 'added' ? 'changed' : now;
  };
  const joined = first.map((change) => {
    const next = later.get(change.path);
    later.delete(change.path);
    return next ? { ...next, kind: kindOf(change.kind, next.kind) } : change;
  });
  return [...joined, ...later.values()];
};

module.exports = { describeChanges, joinChanges };
