// What a changed setting is called: "Ben: birthday. School 3b: colour".

import { namesIn } from './changes.js';

// The label of its field. The words stand with the page that shows it.
export const labelOf = ({ page, label }, texts) => texts[page]?.settings[label] ?? texts.shell.otherSetting;
const shortOf = ({ page, label }, texts) => texts[page]?.short?.[label] ?? texts.format.inSentence(labelOf({ page, label }, texts));

const partsIn = (tree, texts) => Object.entries(tree?.modules ?? {}).map(([id, { type }]) => [id, texts.modules.types[type]]);

const named = (names) => Object.fromEntries(Object.entries(names).filter(([, name]) => name));
// The last word for a tile that nobody has given a name, while Home Assistant is silent.
const idsOfTiles = ({ modules = {} } = {}) => Object.fromEntries(Object.values(modules).flatMap(({ config }) => [...(config?.entityCards ?? []), ...(config?.things ?? [])]).map(({ entityId }) => [entityId, entityId]));

// { id: name } of everything that a change can be about. What is gone in the draft still has its name in `saved`. A name that
// somebody gave here wins over the one that a thing has in Home Assistant or at Google.
export const namesFor = ({ saved, draft, names }, texts) => ({
  ...idsOfTiles(saved),
  ...idsOfTiles(draft),
  ...named(names),
  ...Object.fromEntries([...partsIn(saved, texts), ...partsIn(draft, texts)]),
  ...named(namesIn(saved)),
  ...named(namesIn(draft)),
});

const nameOf = ({ page, thing, name, module }, names, texts) => name || names[thing] || texts.modules.types[module] || texts[page]?.names?.[thing] || '';

const thingText = (change, name, texts) => {
  const what = name || labelOf(change, texts);
  return texts.shell.changes[change.kind]?.(what) ?? what;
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

//   sentences  of changeTexts(). One of them can be a question: "Whose is it?"
export const inOneLine = (sentences) => sentences.map((sentence, index) => (index === sentences.length - 1 || /[.?!]$/.test(sentence) ? sentence : `${sentence}.`)).join(' ');

//   changes  of groupChanges()
// -> one sentence for each thing: ['Ben: name, birthday', 'Mia is removed']
export const changeTexts = (changes, names, texts) => {
  const things = byThing(changes);
  const sentences = [...things.values()].flatMap((all) => {
    const name = nameOf(all[0], names, texts);
    if (all[0].isThing || !name) return all.map((change) => changeText(change, names, texts));
    return [`${name}: ${[...new Set(all.map((change) => shortOf(change, texts)))].join(', ')}`];
  });
  return [...new Set(sentences)];
};
