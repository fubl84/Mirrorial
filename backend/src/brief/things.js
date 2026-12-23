// Things to take along: what a person typed into a rule, what stands in the notes of an entry, and both together.
//   Thing = { name, evidence: 'user' | 'notes' }

const { words } = require('./text');

const MOST_FROM_NOTES = 3;

// "Helm, Snacks (Obst, Nüsse) und 1,5 l Wasser" -> three things. Only the last two are joined by a word: "Geld für Eis und
// Karussell, Jacke" are two.
const splitThings = (text) => {
  const parts = text.split(/(?:[;\n]|,(?!\d)|(?<!\d),)(?![^(]*\))/);
  return [...parts.slice(0, -1), ...parts.at(-1).split(/\s+(?:und|and)\s+(?![^(]*\))/)]
    .map((part) => part.replace(/^\s*[-*•]\s+/, '').trim())
    .filter(Boolean);
};

// People type "Bitte Noten mitnehmen!" into the field for things to take. The card says "mitnehmen" itself.
const ASKED_BEFORE = /^(?:(?:bitte|please)\s+)?(?:(?:mitnehmen|mitbringen|einpacken|bring|take|pack|remember)(?:\s+along)?(?:\s*:\s*|\s+)|nicht vergessen\s*:\s*|(?:do not|don['’]t) forget\s+|denk(?:t|e)? (?:bitte )?an\s+)?/i;
const ASKED_BEHIND = /\s+(?:(?:bitte|please)\s+)?(?:mitnehmen|mitbringen|mitgeben|einpacken|nicht vergessen)$|\s+(?:bitte|please)$/i;
const typedThings = (text) => splitThings(text)
  .map((part) => part.replace(/[\s.!]+$/, '').replace(ASKED_BEFORE, '').replace(ASKED_BEHIND, '').trim())
  .filter(Boolean);

// "Handtuch" and "ein Handtuch" are the same.
const keyOf = ({ name }) => words(name).join(' ').replace(/^(?:der|die|das|den|ein|eine|einen|the|a|an) /, '');

// What the family typed comes first and stays complete. Nothing is there twice.
const joinThings = (...lists) => {
  const all = ['user', 'notes'].flatMap((evidence) => lists.flat().filter((thing) => thing.evidence === evidence));
  const once = all.filter((thing, index) => all.findIndex((other) => keyOf(other) === keyOf(thing)) === index);
  const typed = once.filter(({ evidence }) => evidence === 'user');
  return once.slice(0, typed.length + MOST_FROM_NOTES);
};

module.exports = { joinThings, splitThings, typedThings };
