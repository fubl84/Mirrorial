// What a changed setting is called: "Ben: birthday. School 3b: colour".

import { namesIn } from './changes.js';

// The label of its field. The words stand with the page that shows it.
export const labelOf = ({ page, label }, texts) => texts[page]?.settings[label] ?? texts.shell.otherSetting;
const shortOf = ({ page, label }, texts) => texts[page]?.short?.[label] ?? texts.format.inSentence(labelOf({ page, label }, texts));

const partsIn = (tree, texts) => Object.entries(tree?.modules ?? {}).map(([id, { type }]) => [id, texts.modules.types[type]]);

// { id: name } of everything that a change can be about. What is gone in the draft still has its name in `saved`.
export const namesFor = ({ saved, draft, names }, texts) => ({
  ...names,
  ...Object.fromEntries([...partsIn(saved, texts), ...partsIn(draft, texts)]),
  ...namesIn(saved),
  ...Object.fromEntries(Object.entries(namesIn(draft)).filter(([, name]) => name)),
});

const nameOf = ({ page, thing, name, module }, names, texts) => name || names[thing] || texts.modules.types[module] || texts[page]?.names?.[thing] || '';

const thingText = (change, name, texts) => {
  const { added, removed, addedOrRemoved } = texts.shell.changes;
  return ({ added, removed }[change.kind] ?? addedOrRemoved)(name || labelOf(change, texts));
};
// One change alone, for a link to its field.
export const changeText = (change, names, texts) => {
  const name = nameOf(change, names, texts);
  if (change.isThing) return thingText(change, name, texts);
  return name ? `${name}: ${shortOf(change, texts)}` : labelOf(change, texts);
};

const byThing = (changes) => changes.reduce((groups, change) => {
  const key = `${change.address} ${change.isThing}`;
  return groups.set(key, [...(groups.get(key) ?? []), change]);
}, new Map());

//   changes  of groupChanges()
// -> one sentence for each thing: ['Ben: name, birthday', 'Mia is removed']
export const changeTexts = (changes, names, texts) => {
  const things = byThing(changes);
  return [...things.values()].flatMap((all) => {
    const name = nameOf(all[0], names, texts);
    if (all[0].isThing || !name) return all.map((change) => changeText(change, names, texts));
    return [`${name}: ${[...new Set(all.map((change) => shortOf(change, texts)))].join(', ')}`];
  });
};
