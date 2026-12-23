// Which entries a rule is about. The mirror decides in the same way (backend/src/brief/entryRules.js), here it is for
// showing it before something is saved.

const fold = (text) => `${text ?? ''}`.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const wordsIn = (text) => ` ${(fold(text).match(/[\p{L}\p{N}]+/gu) || []).join(' ')} `;
const hasWords = (text, phrase) => wordsIn(phrase).trim() !== '' && wordsIn(text).includes(wordsIn(phrase));
const isSameText = (a, b) => fold(a) === fold(b);

export const entryMatch = ({ id, title, start }) => ({ scope: 'entry', id, title, start });
export const seriesMatch = ({ id, recurringEventId, title }) => ({ scope: 'series', uid: recurringEventId || id, title });
// A title may hold a comma itself. For the mirror only the words count.
export const wordsOfTitle = (title) => title.replaceAll(',', ' ').replace(/\s+/g, ' ').trim();
export const wordsMatch = (text) => ({ scope: 'words', words: text.split(',').map((words) => words.trim()).filter(Boolean) });

const HITS = {
  entry: (match, event) => match.id === event.id || (isSameText(match.title, event.title) && Date.parse(match.start) === Date.parse(event.start)),
  series: (match, event) => match.uid === (event.recurringEventId || event.id) || (event.isRecurring && isSameText(match.title, event.title)),
  words: ({ words }, event) => words.some((phrase) => hasWords(event.title, phrase)),
};
export const isHitBy = (match, event) => HITS[match.scope](match, event);

const SAME = {
  entry: (a, b) => a.id === b.id || (isSameText(a.title, b.title) && Date.parse(a.start) === Date.parse(b.start)),
  series: (a, b) => a.uid === b.uid || isSameText(a.title, b.title),
  words: (a, b) => [a, b].map(({ words }) => words.map(wordsIn).sort().join()).every((words, _, all) => words === all[0]),
};
const isSameMatch = (a, b) => a.scope === b.scope && SAME[a.scope](a, b);

// The keyword of a person is no rule of this page. It stands under People and calendars.
export const isOfPerson = ({ origin }) => origin === 'profile';
export const ruleFor = (rules, match) => rules.find((rule) => !isOfPerson(rule) && isSameMatch(rule.match, match));

export const newRuleId = () => `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

// An entry is about people, or it takes nobody's time, or it is hidden. A new answer takes the place of the old one.
export const answerWho = (says) => ({ people: undefined, nobody: undefined, hide: undefined, ...says });

// Fields that do something on the mirror. A note or a text from an earlier version alone does not.
const EFFECTS = ['people', 'nobody', 'hide', 'skip', 'pin', 'tentative', 'placeId', 'place', 'bring', 'remind', 'early', 'mode', 'outdoor', 'routine', 'journey'];
export const saysSomething = (rule) => EFFECTS.some((field) => rule[field] !== undefined);

// As in backend/src/config/entryRule.js
export const MAX_REMIND = 50;
const MAX_EARLY = 480;
export const isEarlyFine = (early) => early === undefined || (Number.isInteger(early) && early >= 0 && early <= MAX_EARLY);

// The next entry that a rule is about.
export const nextOf = ({ match }, events) => events
  .filter((event) => Date.parse(event.end || event.start) > Date.now() && isHitBy(match, event))
  .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];

// The entry that a line of the card is about: its key is "single:<id of the entry>". A warning and a working day have none.
export const eventOfLine = (events, { key }) => events.find(({ id }) => id === key.slice(key.indexOf(':') + 1)) || null;

// What the card leaves out because it is over is of less interest than what is still to come.
const OVER = ['has started', 'has left', 'has arrived', 'the day is over', 'the collection is over'];
export const isOver = ({ why }) => OVER.includes(why);
