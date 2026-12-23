// The mirror gives its settings in sections, and every setting keeps its place in the one tree of all settings. So the page
// lays the sections over each other, works on one tree, and cuts them out again for the save. Which setting is in which
// section, the answer of the mirror says itself.

import { isObject } from './paths.js';
import { isSame } from './merge.js';

const lay = (under, over) => (isObject(under) && isObject(over)
  ? Object.fromEntries([...new Set([...Object.keys(under), ...Object.keys(over)])].map((key) => [key, key in over ? lay(under[key], over[key]) : under[key]]))
  : over);
//   sections  { name: { revision, value } }
export const treeOf = (sections) => Object.values(sections).reduce((tree, { value }) => lay(tree, value), {});

// `services` and `services.travel` are in several sections, so of them only the own keys are taken.
const cut = (tree, value, others) => Object.fromEntries(Object.keys(value).map((key) => {
  const sharing = others.map((other) => other[key]).filter(isObject);
  return [key, isObject(value[key]) && sharing.length ? cut(tree[key], value[key], sharing) : tree[key]];
}));
export const sectionOf = (sections, name, tree) => cut(tree, sections[name].value, Object.keys(sections).filter((other) => other !== name).map((other) => sections[other].value));

// -> what PUT /api/settings gets: the sections that `tree` changes, with the revisions that they are based on
export const changedSections = (sections, tree) => Object.fromEntries(Object.entries(sections)
  .map(([name, { revision, value }]) => [name, { revision, value: sectionOf(sections, name, tree) }, value])
  .filter(([, { value }, before]) => !isSame(before, value)));
