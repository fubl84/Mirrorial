// Whether the words that a model copied from an entry mean what the model says they mean. Pure.
//
// A quote is found in the text as it was sent, where people are M1 or P1. What goes on from here are the words of the
// calendar behind it, never those of the model.

const { foldWithPlaces } = require('./text');

const fold = (text) => foldWithPlaces(text).flat.trim();

const SHORTEST = 3; // letters of a quote
const isLetterOrDigit = (letter) => letter !== undefined && /[\p{L}\d]/u.test(letter);
const EDGES = /^[\s"'„“”»«.,;:!?()*•–-]+|[\s"'„“”»«.,;:!?(*•–-]+$/g;

// Where the quote stands as whole words: "Eis" is not in "Reis". -> [{ from, to }]
const placesOf = (text, quote) => {
  const { flat, at } = foldWithPlaces(text);
  const wanted = fold(`${quote}`.replace(EDGES, ''));
  const places = [];
  if (wanted.length < SHORTEST) return places;
  for (let from = flat.indexOf(wanted); from >= 0; from = flat.indexOf(wanted, from + 1)) {
    const to = from + wanted.length;
    if (!isLetterOrDigit(flat[from - 1]) && !isLetterOrDigit(flat[to])) places.push({ from: at[from], to: at[to] });
  }
  return places;
};

// ---- sentences ----

// "z. B.", "ca.", "am 3. Mai" and "am 13.3. um 7" do not end a sentence.
const NO_END = /(?:^|[\s(.])(?:\p{L}|ca|bzw|usw|evtl|ggf|inkl|nr|tel|str|min|std|max|approx|incl|dr|prof)$|(?:^|[^\d:.])\d{1,2}(?:\.(?:0?[1-9]|1[0-2]))?$/iu;

// [{ from, to, isAfterGap }]: every line and every sentence of it. isAfterGap: an empty line is in front.
const sentencesOf = (text) => {
  const sentences = [];
  let from = 0;
  let isAfterGap = false;
  const add = (to) => {
    if (text.slice(from, to).trim()) sentences.push({ from, to, isAfterGap });
  };
  for (const { 0: end, index } of text.matchAll(/[.!?;]+(?=\s|$|\p{Lu})|\s*\n\s*/gu)) {
    if (end !== '.' || !NO_END.test(text.slice(from, index))) {
      add(index);
      isAfterGap = /\n\s*\n/.test(end);
      from = index + end.length;
    }
  }
  add(text.length);
  return sentences;
};

const BULLET = /^\s*(?:[-*•–+]|\d{1,2}[.)])\s/;
const LONGEST_ITEM = 4; // words

// The sentence around a quote: { before, after, whole, heading, isQuestion }. heading: the line above a list, like "Bitte mitbringen:".
const sentenceAround = (text, { from, to }) => {
  const sentences = sentencesOf(text);
  const index = sentences.findIndex((sentence) => sentence.from <= from && to <= sentence.to);
  if (index < 0) return null;
  const textOf = (sentence) => text.slice(sentence.from, sentence.to);
  const isItem = (sentence) => !sentence.isAfterGap && (BULLET.test(textOf(sentence)) || fold(textOf(sentence)).split(' ').length <= LONGEST_ITEM);
  let above = index;
  while (above > 0 && isItem(sentences[above]) && !/:\s*$/.test(textOf(sentences[above]))) above -= 1;
  const heading = above < index && /:\s*$/.test(textOf(sentences[above])) ? textOf(sentences[above]) : '';
  const own = sentences[index];
  return { before: text.slice(own.from, from), after: text.slice(to, own.to), whole: textOf(own), heading, isQuestion: text[own.to] === '?' };
};

// The part of the sentence between two commas in which the quote stands, and its neighbours, the nearest one first.
const CLAUSE_ENDS = /[,()]|:(?=\s|$)|\s[–-]\s/;
const clausesAround = ({ before, whole, after }) => {
  const clauses = whole.split(CLAUSE_ENDS);
  const index = before.split(CLAUSE_ENDS).length - 1;
  const last = clauses.length - after.split(CLAUSE_ENDS).length;
  return { own: clauses.slice(index, last + 1).join(','), before: clauses.slice(0, index).reverse(), after: clauses.slice(last + 1) };
};

// ---- another day, or only perhaps ----

const DAYS = [['sunday', 'sonntag'], ['monday', 'montag'], ['tuesday', 'dienstag'], ['wednesday', 'mittwoch'], ['thursday', 'donnerstag'], ['friday', 'freitag'], ['saturday', 'samstag', 'sonnabend']];
const MONTHS = ['januar', 'februar', 'marz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember'];
const ENGLISH_MONTHS = ['january', 'february', 'march', 'april', 'may(?= \\d)', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const OTHER_TIME = /\b(?:vortag|vorabend|gestern|ubermorgen|(?:tag|abend) (?:davor|vorher|zuvor)|(?:day|evening|night) before|yesterday|tomorrow|(?:nachste|letzte|kommende|vorige)[mnrs]?|next (?!to\b)|last (?:time|week|year|month)|fruher (?=muss|hat|war|gab)|ersten? (?:mal|stunde|termin)|first (?:time|lesson))\b|(?<!\b(?:am|guten|jeden|diesen|fruhen) )\bmorgen\b/;

// Whether a folded text speaks of another day than that of the entry.
//   when  { day, repeats } of the entry
const isOtherDay = (text, { day, repeats }) => {
  const [year, month, date] = day.split('-').map(Number);
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  const isOtherDate = (d, m) => repeats || Number(d) !== date || Number(m) !== month;
  return OTHER_TIME.test(text)
    || DAYS.some((names, index) => index !== weekday && names.some((name) => text.includes(name)))
    || [...text.matchAll(/(?<![\d.:])(\d{1,2})\. ?(0?[1-9]|1[0-2])(?:\.(?!\d\d? ?uhr)|(?= (?:um|ab|at)\b))/g)].some(([, d, m]) => isOtherDate(d, m))
    || [...text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)].some(([, y, m, d]) => Number(y) !== year || isOtherDate(d, m))
    || [MONTHS, ENGLISH_MONTHS].some((names) => names.some((name, index) => (
      [...text.matchAll(new RegExp(`(?:\\b(\\d{1,2})(?:\\.|th|st|nd|rd)? )?\\b${name}\\b(?: (\\d{1,2})(?![\\d:.]))?`, 'g'))].some(([, before, behind]) => isOtherDate(before ?? behind ?? date, index + 1)))));
};

// "Bei Regen", "wenn möglich": true only for some, or only perhaps.
const PERHAPS = /\b(?:falls|wenn|sofern|sonst|eventuell|evtl|vielleicht|moglicherweise|optional|freiwillig|bei (?:regen|sonne|schnee|gutem|schonem|schlechtem)|if|unless|in case|maybe|perhaps|otherwise|weather permitting)\b/;
// Those who help come earlier and bring other things than the guests.
const HELPERS = /\b(?:helfer\w*|trainer\w*|betreuer\w*|orga|organisator\w*|aufbauteam|helpers?|volunteers?|coach(?:es)?|organi[sz]ers?)\b/;
const isUncertain = (text) => PERHAPS.test(text) || HELPERS.test(text);

// ---- things to take ----

// "Badesachen nicht vergessen" asks for them and denies nothing.
const plainly = (text) => fold(text)
  .replace(/\bnicht (?:zu )?vergessen\b|\b(?:do not|don['’]t|never) forget\b/g, 'mitbringen')
  .replace(/\bverg(?:iss|esst|essen sie)\b(.*?) nicht\b/g, 'mitbringen$1');

const ASKS = new RegExp(['mit(?:zu)?(?:bringen|nehmen|geben)', 'ein(?:zu)?packen', 'dabei ?haben', '\\bdenk(?:t|e|en)?\\b.*\\b(?:dr)?an\\b', '\\bnimm\\b', '\\bnehm(?:t|en sie)\\b.*\\bmit\\b', '\\bpack(?:t|en|e)?\\b',
  '\\b(?:bitte|alle|jede[rs]?|ihr|sie)\\b.*\\bbring(?:t|en|e)\\b', '\\bbring(?:t|en|e)\\b.*\\b(?:bitte|alle|jede[rs]?|sie)\\b', '\\bbring\\b(?!-)', '\\b(?:everyone|everybody|each child|each|please)\\b.*\\bbrings?\\b', '\\bremember\\b',
  '\\btake\\b(?! (?:place|part|care|off|turns|(?:the|a|an|your) (?:bus|train|tram|taxi|cab|metro|subway|break|seat|look|picture)|exit))'].join('|'));

const DENIES = new RegExp(['\\b(?:kein\\w*|nicht|nichts|nix|nie|niemals|ohne|unnotig|verboten|no|not|never|none|nothing|without|instead|already|forbidden|prohibited|cannot|weder|untersagt|verzicht\\w*|vermeide\\w*|avoid|weglassen|erledigt|vergessen|forgot|ubern(?:immt|ehmen|ommen))\\b', 'n[\'’]t\\b', '\\b(?:hause|daheim) (?:ge)?lassen\\b',
  '\\b(?:schon|bereits) (?:da|vorhanden|besorgt|gekauft|organisiert|eingepackt|im|in|bei)\\b', '\\b(?:an)?statt (?!und\\b|am\\b|um\\b|im\\b|in\\b|ab\\b|bei\\b)\\w'].join('|'));

// Somebody else takes care of it, or it is there.
const OTHERS_ASK = /^(?!.*\b(?:bitte|please)\b)(?:.*\b(?:will|wird|wollen|mochten?|kann)\b.*\b(?:mitbringen|mitnehmen|einpacken)\b|(?!.*\b(?:alle|jede[rs]?|ihr|wir|man|kind(?:er)?|sie|m\d+)\b).*\b(?:soll|sollen|muss|mussen)\b.*\b(?:mitbringen|mitnehmen|einpacken)\b|.*\b(?!(?:you|we|everyone|everybody|all|they|kids|children|child|students|guests)\b)\w+(?: will|['’]ll| would| wants to| can| is going to) (?:\w+ )?(?:bring|take|pack)\b)/;
const STATES = /\b(?:ist|sind|war|wird|werden|gibt|hat|haben|steht|stehen|liegt|liegen|bringt|bringen|bringe|besorgt|besorgen|kummert|kummern|stellt|stellen|gestellt|macht|kauft|organisiert|vorhanden|is|are|was|will|has|have|there|brings|bringing|brought|provides?|provided|supplied|served|gets?)\b/;

const verdictOf = (clause) => {
  const text = plainly(clause);
  if (OTHERS_ASK.test(text)) return 'others';
  if (ASKS.test(text)) return 'asks';
  return STATES.test(text) ? 'others' : null;
};

// A list goes on without a verb of its own: "Oma bringt Kuchen, Saft und Obst mit", "Teller, Becher bitte mitbringen".
// "Nordeingang, bitte Teller mitbringen" is no list.
const verdictAround = (sentence) => {
  const { own, before, after } = clausesAround(sentence);
  const nearest = (clauses) => clauses.map((clause) => ({ clause, verdict: verdictOf(clause) })).find(({ verdict }) => verdict);
  const behind = nearest(before)?.verdict;
  const ahead = nearest(after);
  const isPolite = /\b(?:bitte|please)\b/.test(fold(own));
  const goesOn = ahead && (isPolite || !/^(?:bitte|please)\b/.test(fold(ahead.clause))) ? ahead.verdict : null;
  return verdictOf(own) || (isPolite ? goesOn || behind : behind || goesOn) || verdictOf(sentence.heading);
};

const ARTICLES = 'der|die|das|den|dem|des|ein|eine|einen|einem|einer|the|a|an|our|your|eure[mnrs]?|unser\\w*|ihre[mnrs]?|alle|all';
const BEHIND_PREPOSITION = new RegExp(`(?:^|[\\s(])(?:in|im|ins|am|auf|bei|beim|nach|vom|von|zum|zur|zu|aus|um|ab|bis|gegen|fur|mit|vor|seit|at|to|from|near|on|for|with|by|until|into|of|after|before) (?:(?:${ARTICLES}) )?$`);

// What the text says about the thing at this place: 'asks' = somebody has to take it along, 'denies' = not needed, or null.
// "Kuchen" is in "Kuchen ist schon da", too.
//   when  { day, repeats } of the entry
const askedFor = (text, place, when) => {
  const sentence = sentenceAround(text, place);
  if (!sentence) return null;
  const all = `${sentence.heading} ${sentence.whole}`;
  if (DENIES.test(plainly(all))) return 'denies';
  if (sentence.isQuestion || isUncertain(fold(all)) || isOtherDay(fold(all), when)) return null;
  // "Bitte Schuhe für die Halle mitbringen" asks for no hall, "Sportfest: bitte Schuhe mitbringen" for no sports day, and
  // "- Kuchen: Oma" is a list of who brings what.
  if (BEHIND_PREPOSITION.test(foldWithPlaces(sentence.before).flat) || (sentence.heading ? /^\s*[:(–-]/ : /^\s*:/).test(sentence.after)) return null;
  return verdictAround(sentence) === 'asks' ? 'asks' : null;
};

// ---- clock times ----

const CLOCK = /(?<![\d:.,])(?:\b(um|at) )?(\d{1,2})(?:([:.])(\d{2}))?(?:\s?(uhr|h|am|pm|a\.m\.?|p\.m\.?)(?![a-z])(?:\s?(\d{2})(?![\d:.]))?)?(?![\d:]|\.\d)/g;
const twoDigits = (number) => `${number}`.padStart(2, '0');

// "7:45", "7.45 Uhr", "7 Uhr 45", "um 7", "1:30 pm" -> ['07:45', ...]. "8.10." without a word in front is a date.
const clockTimesIn = (text) => [...fold(text).matchAll(CLOCK)].flatMap(([, preposition, hours, separator, minutes, unit = '', late]) => {
  if (!preposition && separator !== ':' && !unit && !(Number(minutes) > 12)) return [];
  const isPm = unit.startsWith('p');
  const hour = isPm ? (Number(hours) % 12) + 12 : Number(hours);
  const minute = Number(minutes ?? late ?? 0);
  return hour < 24 && minute < 60 ? [`${twoDigits(hour)}:${twoDigits(minute)}`] : [];
});

const MEETS = /(?<!\b(?:be|zu))treff(?!er)|\bsammel(?:punkt|platz|stelle)|sammeln (?:uns|sich)|\bmeet(?:s|ing (?:point|time|place|at))?\b|\bgather|\bassembl|einfinden|eintreffen|\bda ?sein\b|\bvor ort\b|\bbe there\b|\barriv/;
const ONLY_A_TIME = /^(?:\s|\d|[:.]|uhr|um|ab|at|am|pm|h)*$/;
// The time at which people meet, 'HH:MM', or null.
//   when  { day, repeats } of the entry
const meetingTimeIn = (text, place, when) => {
  const times = clockTimesIn(text.slice(place.from, place.to));
  const sentence = sentenceAround(text, place);
  if (times.length !== 1 || !sentence) return null;
  const { own, before } = clausesAround(sentence);
  const clause = fold(ONLY_A_TIME.test(fold(own)) ? `${before[0] ?? sentence.heading},${own}` : own);
  const isVague = isUncertain(fold(`${sentence.heading} ${sentence.whole}`)) || /\b(?:war|was|bisher|ursprunglich|oder|or|bis|until|till)\b/.test(clause);
  return MEETS.test(clause) && !DENIES.test(clause) && !isVague && !isOtherDay(fold(sentence.whole), when) ? times[0] : null;
};

// ---- outside ----

const INSIDE = /\b(?:drinnen|innen|halle|turnhalle|sporthalle|saal|aula|indoors?|inside|gym)\b/;
const isOutside = (text, place) => {
  const sentence = sentenceAround(text, place);
  if (!sentence) return false;
  const { own } = clausesAround(sentence);
  return !DENIES.test(fold(own)) && !INSIDE.test(fold(own)) && !PERHAPS.test(fold(sentence.whole));
};

module.exports = { DAYS, askedFor, clockTimesIn, fold, isOutside, meetingTimeIn, placesOf, verdictOf };
