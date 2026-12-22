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

module.exports = { JOINING, fold, hasPhrase, tokensOf, words };
