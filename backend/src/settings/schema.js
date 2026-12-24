// Says for every setting what it is when nobody has chosen it, and what it can be. settings/sections.js is made of these.
//
//   Rule = {
//     isKind(value)          whether it is this kind of thing at all
//     read(value)            what a file holds -> the setting. What is missing or of another kind becomes the usual value. A
//                            value that is only odd stays as it is: nobody but the family changes a setting
//     problems(value, path)  what somebody sends -> [{ path, code, value }], empty when it can be stored just like that
//   }
//   A group() can also take its settings out of a larger tree, cut(tree), and lay them into one, paste(tree, value).

const { isDeepStrictEqual } = require('node:util');
const { isObject } = require('../runtime/jsonStore');

const MOST_CHARACTERS = 500;

const has = (value, name) => Object.prototype.hasOwnProperty.call(value, name);
const nameInPath = (name) => `${name}`.replaceAll('~', '~0').replaceAll('/', '~1');
const idOf = (item) => item?.id ?? item?.entityId;

const leaf = (usual, isKind, codeOf = () => null) => ({
  isKind,
  read: (value) => (isKind(value) ? value : usual),
  problems: (value, path) => {
    const code = isKind(value) ? codeOf(value) : 'wrong_type';
    return code ? [{ path, code, value }] : [];
  },
});

const flag = (usual) => leaf(usual, (value) => typeof value === 'boolean');

const number = (usual, { from, to, isWhole = true }) => leaf(usual, Number.isFinite, (value) => (
  value < from || value > to || (isWhole && !Number.isInteger(value)) ? 'out_of_range' : null
));

//   isNeeded  a thing without it is not finished, for example a person without a name
const text = (usual = '', { most = MOST_CHARACTERS, isNeeded = false, isReadable = () => true } = {}) => leaf(usual, (value) => typeof value === 'string', (value) => {
  if (isNeeded && !value.trim()) return 'missing';
  if ([...value].length > most) return 'too_long';
  return isReadable(value) ? null : 'unreadable';
});

const choice = (usual, options) => leaf(usual, (value) => typeof value === typeof usual, (value) => (options.includes(value) ? null : 'not_a_choice'));

// null stands for "nobody knows".
const maybe = (rule) => ({
  isKind: (value) => value === null || rule.isKind(value),
  read: (value) => (rule.isKind(value) ? rule.read(value) : null),
  problems: (value, path) => (value === null ? [] : rule.problems(value, path)),
});

// In a path the id of a thing stands for its position.
//   isOnce  no text stands in it twice. For things their id says so anyway
const list = (item, { most = Infinity, isOnce = false } = {}) => ({
  isKind: Array.isArray,
  read: (value) => (Array.isArray(value) ? value.filter(item.isKind).map(item.read) : []),
  problems: (value, path) => {
    if (!Array.isArray(value)) return [{ path, code: 'wrong_type', value }];
    const ids = value.map(idOf);
    const names = isOnce ? value : ids;
    return [
      ...(value.length > most ? [{ path, code: 'out_of_range', value }] : []),
      ...value.flatMap((each, index) => {
        const own = `${path}/${nameInPath(ids[index] || index)}`;
        const isAgain = names[index] !== undefined && names.indexOf(names[index]) < index;
        return [...(isAgain ? [{ path: own, code: 'twice', value: names[index] }] : []), ...item.problems(each, own)];
      }),
    ];
  },
});

const table = (item) => ({
  isKind: isObject,
  read: (value) => Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter(([, each]) => item.isKind(each)).map(([key, each]) => [key, item.read(each)])),
  problems: (value, path) => (isObject(value)
    ? Object.entries(value).flatMap(([key, each]) => item.problems(each, `${path}/${nameInPath(key)}`))
    : [{ path, code: 'wrong_type', value }]),
});

//   also  (value, path) -> problems between the fields. Asked when all of them are there
const group = (fields, { also = () => [] } = {}) => {
  const names = Object.keys(fields);
  const read = (value) => Object.fromEntries(names.map((name) => [name, fields[name].read(isObject(value) ? value[name] : undefined)]));
  return {
    isKind: isObject,
    read,
    problems: (value, path = '') => {
      if (!isObject(value)) return [{ path, code: 'wrong_type', value }];
      const found = [
        ...names.flatMap((name) => (has(value, name) ? fields[name].problems(value[name], `${path}/${name}`) : [{ path: `${path}/${name}`, code: 'missing' }])),
        ...Object.keys(value).filter((name) => !has(fields, name)).map((name) => ({ path: `${path}/${nameInPath(name)}`, code: 'unknown', value: value[name] })),
      ];
      const isWhole = found.every(({ code }) => !['missing', 'wrong_type'].includes(code));
      if (!isWhole) return found;
      const isNew = (problem) => !found.some((each) => each.path === problem.path);
      return [...found, ...also(value, path).filter(isNew)];
    },
    cut: read,
    // What the group does not know stays: another section, or something that a newer version has written.
    paste: (tree, value) => ({
      ...(isObject(tree) ? tree : {}),
      ...Object.fromEntries(names.map((name) => [name, fields[name].paste ? fields[name].paste(tree?.[name], value[name]) : value[name]])),
    }),
  };
};

// What is stored may be odd, from an older version or an edit by hand. It must not stop somebody who changes something else.
//   -> [{ path, code }]
const newProblems = (rule, value, stored) => {
  const known = rule.problems(stored, '');
  return rule.problems(value, '')
    .filter((problem) => !known.some((other) => isDeepStrictEqual(other, problem)))
    .map(({ path, code }) => ({ path, code }));
};

module.exports = { choice, flag, group, idOf, leaf, list, maybe, nameInPath, newProblems, number, table, text };
