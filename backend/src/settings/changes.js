// What is different between two states of the settings, for the list of the last changes.
//
//   -> [{ path, name, module }]   name: of the person, place, calendar or tile that it is about. module: the type of the
//                                 part. Both are '' when there is none. The page makes the words

const { isDeepStrictEqual } = require('node:util');
const { isObject } = require('../runtime/jsonStore');
const { idOf, nameInPath } = require('./schema');

const at = (part, key) => (Array.isArray(part) ? part.find((item) => idOf(item) === key) : part?.[key]);
const areThings = (list) => list.every((item) => idOf(item) !== undefined);
const union = (one, other) => [...new Set([...one, ...other])];

// Paths as lists of keys. A thing that is only on one side is one difference, and so is another order.
const differences = (before, after, keys = []) => {
  if (isDeepStrictEqual(before, after)) return [];
  const isList = Array.isArray(before) && Array.isArray(after) && areThings(before) && areThings(after);
  if (!isList && !(isObject(before) && isObject(after))) return [keys];
  const [old, now] = [before, after].map((part) => (isList ? part.map(idOf) : Object.keys(part)));
  const both = (names, others) => names.filter((name) => others.includes(name));
  const inside = union(old, now)
    // The spot on the map follows the address, and is no setting that somebody sees.
    .filter((key) => !(key === 'location' && before.address !== after.address))
    .flatMap((key) => (key === 'location' || !old.includes(key) || !now.includes(key)
      ? (isDeepStrictEqual(at(before, key), at(after, key)) ? [] : [[...keys, key]])
      : differences(at(before, key), at(after, key), [...keys, key])));
  return isList && !isDeepStrictEqual(both(old, now), both(now, old)) ? [keys, ...inside] : inside;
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
  });
  return name;
};

const moduleIn = ({ modules = {} }, [root, second, third, fourth]) => {
  if (root === 'modules') return modules[second]?.type || '';
  return root === 'layouts' && third === 'places' ? modules[fourth]?.type || '' : '';
};

//   calendarName  (number of a calendar) -> its name or ''
const describeChanges = (before, after, calendarName = () => '') => differences(before, after).map((keys) => ({
  path: `/${keys.map(nameInPath).join('/')}`,
  name: nameIn(after, keys, calendarName) || nameIn(before, keys, calendarName),
  module: moduleIn(after, keys) || moduleIn(before, keys),
}));

module.exports = { describeChanges };
