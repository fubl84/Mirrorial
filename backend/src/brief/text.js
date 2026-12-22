// Comparing the words of calendar titles.

const { normalizeText: fold } = require('./rules');

const JOINING = ['und', 'and'];

const TOKEN = /[\p{L}\p{N}\p{M}]+/gu;

// Every word with its place in the text: `raw` as written, `word` for comparing.
const tokensOf = (text) => Array.from(`${text ?? ''}`.matchAll(TOKEN), ({ 0: raw, index }) => (
  { raw, word: fold(raw), start: index, end: index + raw.length }
));

const words = (text) => tokensOf(text).map((token) => token.word);

// Whole words only: "Physio" is not in "Physiotherapeutenkongress".
const hasPhrase = (text, phrase) => {
  const wanted = words(phrase);
  return wanted.length > 0 && ` ${words(text).join(' ')} `.includes(` ${wanted.join(' ')} `);
};

// The folded text, each gap as one space, and for each of its letters the place in the text it comes from. One more place
// at the end, so at[to] is where a range ends.
const foldWithPlaces = (text) => {
  let flat = '';
  let index = 0;
  const at = [];
  for (const letter of text) {
    const plain = /\s/.test(letter) ? ' ' : (letter < '\x80' ? letter.toLowerCase() : fold(letter));
    if (plain !== ' ' || !flat.endsWith(' ')) {
      flat += plain;
      at.push(...Array(plain.length).fill(index));
    }
    index += letter.length;
  }
  return { flat, at: [...at, text.length] };
};

// What people do, and so no family name: "Ballett", "Swimming". `word` is folded.
const ACTIVITY = new RegExp(`(?:${['ung', 'tion', 'heit', 'keit', 'tag', 'fest', 'feier', 'termin', 'kurs', 'stunde', 'spiel', 'turnier', 'unterricht', 'abend', 'arzt', 'gymnastik', 'ball', 'reise', 'flug', 'fahrt', 'probe', 'zeit',
  'schule', 'party', 'essen', 'fruhstuck', 'projekt', 'ing', '(?<!s)en', 'ern'].join('|')})$|^(?:${['ballett?', 'yoga', 'judo', 'karate', 'chor', 'choir', 'flote', 'flute', 'klavier', 'piano', 'gitarre', 'guitar', 'geige', 'violin', 'tennis', 'golf', 'hockey', 'sport',
  'gym', 'physio\\w*', 'logo\\w*', 'ergo\\w*', 'friseur\\w*', 'hairdresser', 'dentist', 'doctor', 'kino', 'cinema', 'theater', 'theatre', 'konzert', 'concert', 'kita', 'nursery', 'school', 'trip', 'urlaub', 'vacation', 'holiday',
  'besuch', 'visit', 'call', 'exam', 'class', 'lesson', 'match', 'game', 'practice', 'work', 'arbeit', 'office', 'lunch', 'dinner', 'brunch', 'breakfast', 'birthday', 'appointment', 'pickup', 'interview', 'workshop', 'camp',
  'kindergarten'].join('|')})$`);
const isActivity = (word) => ACTIVITY.test(word);

module.exports = { JOINING, fold, foldWithPlaces, hasPhrase, isActivity, tokensOf, words };
