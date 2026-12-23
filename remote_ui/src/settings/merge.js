// Two copies of the settings can change at the same time: this page, and another tab or an answer to a question.
// Only what was changed on this page goes over what the backend has.

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export const isSame = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSame(item, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => isSame(a[key], b[key]));
  }
  return Object.is(a, b);
};

// A list of people, places, modules or tiles has ids, a list of words is its own id.
const idOf = (item) => (isObject(item) ? item.id ?? item.entityId : item);
const isListWithIds = (list) => Array.isArray(list) && list.every((item) => ['string', 'number'].includes(typeof idOf(item)));

const mergeLists = (saved, draft, stored) => {
  const find = (list, item) => list.find((other) => idOf(other) === idOf(item));
  // What another tab deleted is gone, unless it was changed here.
  const own = draft
    .filter((item) => find(stored, item) !== undefined || !isSame(find(saved, item), item))
    .map((item) => mergeChanges(find(saved, item), item, find(stored, item)));
  const added = stored.filter((item) => find(saved, item) === undefined && find(draft, item) === undefined);
  return [...own, ...added];
};

//   saved   what this page got from the backend
//   draft   what is on the page now
//   stored  what the backend has now
export const mergeChanges = (saved, draft, stored) => {
  if (isSame(saved, draft)) return stored;
  if (isSame(saved, stored)) return draft;
  if ([saved, draft, stored].every(isObject)) {
    const isDeletedHere = (key) => key in saved && !(key in draft);
    return Object.fromEntries([...new Set([...Object.keys(stored), ...Object.keys(draft)])]
      .filter((key) => !isDeletedHere(key))
      .map((key) => [key, mergeChanges(saved[key], draft[key], stored[key])])
      .filter(([, value]) => value !== undefined));
  }
  if ([saved, draft, stored].every(isListWithIds)) return mergeLists(saved, draft, stored);
  return draft;
};
