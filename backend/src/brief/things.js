// Things to take along: what a person typed into a rule, what stands in the notes of an entry, and both together.
//   Thing = { name, evidence: 'user' | 'notes' }

const { hasPhrase, words } = require('./text');

const MOST_FROM_NOTES = 3;

// "Helm, Snacks (Obst, Nüsse) und 1,5 l Wasser" -> three things. "Geschenk für Karl und Eva" is one, and "Vor- und
// Nachspeise" too.
const BETWEEN = /[;\n](?![^(]*\))|(?:,(?!\d)|(?<!\d),)(?![^(]*\))/;
const AND = /(?<!-|(?:^|\s)(?:für|fuer|for|mit|with)\s.*)\s+(?:und|and|&|\+)\s+(?![^(]*\))/;
const splitThings = (text) => text.split(BETWEEN)
  .flatMap((part) => part.split(AND))
  .map((part) => part.replace(/^\s*[-*•]\s+/, '').trim())
  .filter(Boolean);

// People type "Bitte Noten mitnehmen!" into the field for things to take. The card says "mitnehmen" itself.
const ASKED_BEFORE = /^(?:(?:bitte|please)\s+)?(?:(?:mitnehmen|mitbringen|einpacken|bring|take|pack|remember)(?:\s+along)?(?:\s*:\s*|\s+)|nicht vergessen\s*:\s*|(?:do not|don['’]t) forget\s+|denk(?:t|e)? (?:bitte )?(?:an\s+|d(?:a)?ran\s*[:,]\s*))?/i;
const ASKED_BEHIND = /\s+(?:(?:bitte|please)\s+)?(?:mitnehmen|mitbringen|mitgeben|einpacken|nicht vergessen)$|\s+(?:bitte|please)$/i;
const typedThings = (text) => splitThings(text)
  .map((part) => part.replace(/[\s.!]+$/, '').replace(ASKED_BEFORE, '').replace(ASKED_BEHIND, '').trim())
  .filter(Boolean);

// "Handtuch" and "ein Handtuch" are the same.
const keyOf = ({ name }) => words(name).join(' ').replace(/^(?:der|die|das|den|ein|eine|einen|the|a|an) /, '') || name;
const once = (things) => things.filter((thing, index) => things.findIndex((other) => keyOf(other) === keyOf(thing)) === index);
// "2 große Handtücher" says "Handtücher" as well.
const isSaidIn = (things) => (thing) => things.some((other) => other !== thing && hasPhrase(other.name, keyOf(thing)));

// What the family typed comes first and is never cut. Nothing is there twice: of "Kuchen" in the rule and "Kuchen (ohne
// Nüsse)" in the notes the one that says more stays.
const joinThings = (...lists) => {
  const [typed, noted] = ['user', 'notes'].map((evidence) => once(lists.flat().filter((thing) => thing.evidence === evidence)));
  const more = noted.filter((thing) => !isSaidIn([...typed, ...noted])(thing)).slice(0, MOST_FROM_NOTES);
  return [...typed.filter((thing) => !isSaidIn(more)(thing)), ...more];
};

module.exports = { joinThings, splitThings, typedThings };
