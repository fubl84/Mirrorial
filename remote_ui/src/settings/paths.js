// A path is the place of a setting in the tree of all settings, written as the mirror writes it in its answers:
// "/household/members/member_4/birthdate". In a list of things the id stands for the position, for a tile its entityId.

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// A list of people, places, parts or tiles has ids, a list of words is its own id.
export const idOf = (item) => (isObject(item) ? item.id ?? item.entityId : item);
export const isListWithIds = (list) => Array.isArray(list) && list.every((item) => ['string', 'number'].includes(typeof idOf(item)));

// An id can hold anything, so "/" and "~" in it are written differently, as in a JSON Pointer.
export const pathTo = (...parts) => parts.map((part) => `/${String(part).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('');
export const partsOf = (path) => path.split('/').slice(1).map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));

const isAt = (part) => (item) => String(idOf(item)) === part;
const stepInto = (tree, part) => (Array.isArray(tree) ? tree.find(isAt(part)) : tree?.[part]);
export const getAt = (tree, path) => partsOf(path).reduce(stepInto, tree);

const put = (tree, [part, ...rest], value) => {
  const next = rest.length ? put(stepInto(tree, part), rest, value) : value;
  if (Array.isArray(tree)) {
    if (next === undefined) return tree.filter((item) => !isAt(part)(item));
    return tree.some(isAt(part)) ? tree.map((item) => (isAt(part)(item) ? next : item)) : [...tree, next];
  }
  if (next === undefined) return Object.fromEntries(Object.entries(tree ?? {}).filter(([key]) => key !== part));
  return { ...tree, [part]: next };
};
// -> a new tree. What is not there yet is added, and undefined takes away.
export const setAt = (tree, path, value) => put(tree, partsOf(path), value);

// Brings back what was removed, at the place that it had in `from`.
export const bringBack = (tree, from, path) => {
  const parts = partsOf(path);
  const listPath = pathTo(...parts.slice(0, -1));
  const [list, old] = [getAt(tree, listPath), getAt(from, listPath)];
  if (!Array.isArray(list)) return setAt(tree, path, getAt(from, path));
  const before = old.slice(0, old.findIndex(isAt(parts.at(-1)))).map(idOf);
  const at = list.findLastIndex((item) => before.includes(idOf(item))) + 1;
  return setAt(tree, listPath, [...list.slice(0, at), getAt(from, path), ...list.slice(at)]);
};

// The rows of a list on the page: what is there now, and at its old place what is removed when somebody saves.
//   -> [{ id, value, isRemoved }]
export const rowsOf = (saved = [], draft = []) => {
  const removed = saved.filter((item) => !draft.some(isAt(String(idOf(item)))));
  const both = removed.reduce((list, item) => bringBack({ list }, { list: saved }, pathTo('list', idOf(item))).list, draft);
  return both.map((value) => ({ id: idOf(value), value, isRemoved: removed.includes(value) }));
};

// `crypto.randomUUID` is not there on a plain http:// address.
export const newId = (kind) => `${kind}_${[...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
