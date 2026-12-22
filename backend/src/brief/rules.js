// The word lists of services.context.rules. They come from an earlier version and are still read:
//   alwaysShow    - events with one of these words are always shown
//   neverShow     - events with one of these words are never shown
//   routineHints  - repeating events with one of these words are routine

const MAX_KEYWORDS = 100;

// Lower-case and strip diacritics so "Ärztin", "ärztin" and "Arztin" are the same, and so \b works for German text.
// "ß" is not a diacritic (NFD leaves it alone), so it is folded to "ss" explicitly: "Fußball" == "Fussball".
const normalizeText = (value) => `${value ?? ''}`
  .toLowerCase()
  .replace(/ß/g, 'ss')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

const normalizeKeywordList = (value) => {
  const source = Array.isArray(value) ? value : (typeof value === 'string' ? value.split(/\r?\n|,/) : []);
  const seen = new Set();
  const result = [];
  source.forEach((entry) => {
    const keyword = `${entry ?? ''}`.trim();
    const key = normalizeText(keyword);
    if (keyword.length >= 2 && keyword.length <= 60 && !seen.has(key) && result.length < MAX_KEYWORDS) {
      seen.add(key);
      result.push(keyword);
    }
  });
  return result;
};

const normalizeContextRules = (raw = {}) => {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    alwaysShow: normalizeKeywordList(source.alwaysShow),
    neverShow: normalizeKeywordList(source.neverShow),
    routineHints: normalizeKeywordList(source.routineHints),
  };
};

module.exports = { normalizeContextRules, normalizeText };
