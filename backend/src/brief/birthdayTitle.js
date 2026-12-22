// Whose birthday is it? "Bernd Geb 58", "Geb. Bernd", "Bernd 58. Geburtstag", "Geburtstag von Tante Rosi", "Bernd's birthday".
// Only a title that says nothing else is read: "Geburtstag Bernd vorbereiten" is something to do.

const { fold, tokensOf } = require('./text');

const AGE_OR_DATE = /^(?:(?:1[01]\d|\d{1,2})(?:st|nd|rd|th)?|(?:19|20)\d\d)$/;
const LINKS = ['von', 'of', 'hat'];
// Capitalised as well. "Geb." also stands for a building: "Wartung Geb. 12".
const NO_NAMES = ['happy', 'alles', 'gute', 'feier', 'party', 'fest', 'geschenk', 'geschenke', 'kuchen', 'torte', 'karte', 'einladung', 'essen', 'brunch',
  'grillen', 'restaurant', 'kino', 'zoo', 'kind', 'kinder', 'klasse', 'kita', 'schule', 'hort', 'verein', 'team', 'gift', 'cake', 'present', 'card', 'dinner', 'lunch',
  'kids', 'school', 'termin', 'treffen', 'meeting', 'umzug', 'raum', 'haus', 'halle', 'saal', 'zimmer', 'etage', 'nr', 'nummer', 'aufzug', 'strom', 'fenster', 'dach',
  'keller', 'garage', 'brandschutz', 'hausmeister', 'parkplatz', 'labor', 'werkstatt'].map(fold);
const NOUN_ENDING = /(?:.{4}ung|tion|heit|keit|schaft|tag|fest|feier|treffen|termin)$/;
const isName = ({ raw, word }) => /^\p{Lu}\p{L}*\p{Ll}/u.test(raw) && !NO_NAMES.includes(word) && !NOUN_ENDING.test(word);

// Every word becomes one letter, so the order of the words can be compared with the forms people use.
const letterOf = (token) => {
  const { word } = token;
  if (word === 'geb') return 'G';
  if (word === 'geburtstag' || word === 'birthday') return 'B';
  if (AGE_OR_DATE.test(word)) return 'A';
  if (LINKS.includes(word)) return 'L';
  if (word === 's') return 'S';
  if (/^\p{Lu}$/u.test(token.raw)) return 'I';
  return isName(token) ? 'N' : '-';
};
const NAME = 'N[NI]{0,3}';
const FORMS = [
  `^${NAME}S?L?A{0,3}[GB]A{0,3}$`, // "Bernd Geb 58"
  `^A?BL?${NAME}A?$`, // "58. Geburtstag von Bernd"
  `^GL?${NAME}A{0,3}$`, // "Geb. Bernd"
].map((form) => new RegExp(form));

// "Rosis Geburtstag": the name is Rosi, but Thomas is Thomas. Before "Geb" people write the name as it is.
const HIDDEN_GENITIVE = /^[NI]+A*B/;
const GENITIVES = ['omas', 'opas', 'mamas', 'papas'];

// -> null when the title is about something else, else { name }. The name is null when it cannot be told for sure.
const readBirthday = (title) => {
  const tokens = tokensOf(title);
  const letters = tokens.map(letterOf).join('');
  if (!FORMS.some((form) => form.test(letters))) return null;
  const { index, 0: { length } } = letters.match(NAME);
  const last = tokens[index + length - 1];
  const name = title.slice(tokens[index].start, last.end);
  if (/\s[-–]\s|[^\p{L}\p{M}\s.'’-]/u.test(name)) return null;
  const isGenitive = GENITIVES.includes(last.word) || (HIDDEN_GENITIVE.test(letters) && last.word.endsWith('s'));
  return { name: isGenitive ? null : name };
};

module.exports = { readBirthday };
