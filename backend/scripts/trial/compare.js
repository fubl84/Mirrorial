// What a freely written card says more, less or other than the card it was made from. German cards only.
//
// The words are compared, not their meaning. So a new word is reported even when it is harmless, and a person reads the list.

const { foldWithPlaces } = require('../../src/brief/text');

// Other words for what the software says with the first one.
const SAME = [
  ['los', 'losgehen', 'losfahren', 'loslaufen', 'aufbrechen', 'aufbruch', 'abfahren', 'losmussen'],
  ['mitnehmen', 'mitbringen', 'einpacken', 'dabeihaben', 'mitgeben', 'packen', 'nehmen'],
  ['treffen', 'treffpunkt', 'treff', 'trifft', 'treffzeit'],
  ['uberschneidet', 'uberschneidung', 'gleichzeitig', 'parallel', 'zeitgleich', 'kollidiert'],
  ['ubernimmt', 'ubernehmen'],
  ['ankunft', 'ankommen', 'kommt', 'an', 'zuruck'],
  ['regen', 'regnet'],
  ['rausstellen', 'raus', 'rausbringen', 'hinausstellen', 'rausmussen'],
  ['geburtstag', 'geburtstagskind'],
  ['neu', 'verschoben', 'verlegt', 'jetzt'],
  ['jetzt', 'sofort'],
  ['abend', 'abends'],
];
// Words without a claim.
const PLAIN = new Set(('der die das den dem des ein eine einen einem einer und oder auch noch dazu dann danach sowie mit fur bei beim im in ins am an auf zu zum zur sich es er sie ist sind hat haben wird werden geht gehen fahrt fahren '
  + 'steht stehen beginnt startet start findet dort uhr um gegen etwa ca circa ungefahr rund ab bis von seit statt nach aus vor min minute minuten stunde stunden alle beide wer kann der ihr wir uns man so wie').split(' '));
const DAYS = new Set(['heute', 'morgen', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag']);
const ROUGH = /(?:gegen|etwa|ca\.?|circa|ungefahr|rund)\s*$/;
const INSTEAD = /(?:statt|anstatt)\s*(?:um |von )?$/;
const UNTIL = /(?:bis|–|-)\s*(?:um |etwa |gegen )?$/;
const FROM = /(?:ab|von|seit|zwischen)\s*(?:um |etwa |gegen )?$/;

const CLOCK = /(?<![\d:.])(\d{1,2})(?:[:.](\d{2})(?: uhr)?| uhr(?: (\d{2})\b)?|(?= (?:bis|und) \d{1,2} uhr))(?![\d:])/g;
const MINUTES = /(\d+) min(?:uten|\.)?/g;

const stemOf = (word) => {
  const group = SAME.find((words) => words.includes(word));
  if (group) return group[0];
  return word.length > 5 ? word.replace(/(?:en|er|es|e|n|s)$/, '') : word;
};

// The claims of a text: { key, text }. The same key is the same claim. A time holds how it is meant.
const claimsIn = (text) => {
  const { flat, at } = foldWithPlaces(text);
  const claims = [];
  let rest = flat;
  const take = (pattern, read) => {
    rest = rest.replace(pattern, (...found) => {
      claims.push(read(...found));
      return ' '.repeat(found[0].length);
    });
  };
  take(CLOCK, (all, hours, minutes, late, index) => {
    const before = flat.slice(0, index);
    const time = `${hours.padStart(2, '0')}:${minutes ?? late ?? '00'}`;
    const role = (INSTEAD.test(before) && 'instead') || (UNTIL.test(before) && 'until') || ((FROM.test(before) || /^ bis /.test(flat.slice(index + all.length))) && 'from') || 'at';
    return { key: time, text: time, role, isRough: ROUGH.test(before) };
  });
  take(MINUTES, (all, number) => ({ key: `${Number(number)} min`, text: `${number} Min.` }));
  // "nach Berlin" is not "aus Berlin".
  [...text.matchAll(/\b(nach|aus) (\p{Lu}\p{L}+)/gu)].forEach(([all, way, place]) => claims.push({ key: `${way} ${foldWithPlaces(place).flat}`, text: all }));
  [...rest.matchAll(/[\p{L}\d]+/gu)].filter(([word]) => !PLAIN.has(word) && (word.length > 1 || /\d/.test(word)))
    .forEach(({ 0: word, index }) => claims.push({ key: stemOf(word), text: text.slice(at[index], at[index + word.length]) }));
  return claims;
};

const textOf = ({ text, more }) => [text, ...[].concat(more)].filter(Boolean).join(' · ');
const linesOf = ({ lines, note }) => [...lines.map(textOf), ...(note ? [note] : [])];
const PARTS = /\s·\s|[,;.](?=\s|$)|\s(?:und|dann)\s/;
const HOW = { at: '', from: 'ab ', until: 'bis ', instead: 'statt ' };
const said = ({ text, role, isRough }) => `${isRough ? 'gegen ' : ''}${HOW[role] ?? ''}${text}`;

// before, after  { lines: [{ text, more }], note }. more is a text or a list of clauses
//   -> { dropped: [text], added: [text], changed: [text] }
const compareCards = (before, after) => {
  const source = linesOf(before).map(claimsIn);
  const all = source.flat();
  const written = linesOf(after).map(claimsIn).flat();
  const isIn = (claims, { key }) => claims.some((claim) => claim.key === key);
  const once = (list) => [...new Set(list)];

  const changed = written.filter(({ role }) => role).flatMap((time) => {
    const same = all.filter(({ key }) => key === time.key);
    if (!same.length || same.some(({ role, isRough }) => role === time.role && isRough === time.isRough)) return [];
    return [`"${said(same[0])}" became "${said(time)}"`];
  });
  // What stands together must have stood together in one line of the original.
  linesOf(after).flatMap((line) => line.split(PARTS)).forEach((part) => {
    const known = claimsIn(part).filter((claim) => isIn(all, claim) && !DAYS.has(claim.key));
    const isOneLine = source.some((claims) => known.every((claim) => isIn(claims, claim)));
    if (known.length > 1 && !isOneLine) changed.push(`put together: "${part.trim()}"`);
  });
  return {
    dropped: once(all.filter((claim) => !isIn(written, claim)).map(said)),
    added: once(written.filter((claim) => !isIn(all, claim)).map(said)),
    changed: once(changed),
  };
};

module.exports = { compareCards };
