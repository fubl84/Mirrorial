// What the reader model gets to see of an entry. Pure.
//
//   - Nothing of a calendar of work, unless the family lets it leave the house. So no pupil, patient or client is in a request,
//     and no colleague.
//   - Members are written as M1, M2 ... and people with a form of address in front of their name as P1, P2 ...
//   - Links, mailboxes, phone numbers, codes and every number of five digits or more are cut out.
//
// Not covered: the bare first name of somebody else, as in "Party bei Karl" or "Tante Rosi". Only a list of all first names
// would find it, because the word after "Tante" may be any other as well.

const { JOINING, fold, foldWithPlaces, isActivity, tokensOf, words } = require('./text');

// A calendar of work stays in the house until somebody says that it may leave: for the model, and for whoever is asked about
// journeys and ways.
const staysInHouse = ({ work, mayLeave }) => work === true && mayLeave !== true;
const isReadable = (calendar) => !staysInHouse(calendar) && ['person', 'shared'].includes(calendar.role);

// ---- the text itself ----

const MARKS = { uml: '\u0308', acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', ring: '\u030a' };
const SIGNS = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', szlig: 'ß', ndash: '–', mdash: '–' };
const characterOf = (code) => (code > 31 && code < 0x110000 && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : ' ');

// The words of a note without its markup. "Frau&nbsp;<b>Kai</b>ser" hides a name from every pattern below.
const plainText = (text) => text
  .replace(/<(?:br|\/?p|\/?div|\/?li|\/?ul|\/?ol|\/?tr|\/?h\d)\b[^<>]{0,300}>/gi, '\n')
  .replace(/<\/?[a-z][^<>]{0,1000}>/gi, '')
  .replace(/&#(?:x([\da-f]{1,6})|(\d{1,7}));/gi, (_, hex, decimal) => characterOf(hex ? parseInt(hex, 16) : Number(decimal)))
  .replace(/&([a-z])(uml|acute|grave|circ|tilde|cedil|ring);/gi, (_, letter, mark) => `${letter}${MARKS[mark.toLowerCase()]}`)
  .replace(/&([a-z]{2,5});/gi, (all, name) => SIGNS[name.toLowerCase()] ?? all)
  .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '') // nobody sees them, also in the middle of a word
  .normalize('NFC');

// ---- what is cut out ----

const ENDINGS = 'de|com|org|net|eu|at|ch|li|lu|fr|it|nl|be|dk|se|pl|es|cz|uk|us|info|biz|io|me|tv|app|online|shop|site|link|live|cloud|hamburg|berlin|bayern|wien';
const GAP = '(?:[^\\S\\r\\n]|[/()_\\p{Pd}\\u2212])'; // between the digits of a phone number
const MAILBOX = '[^\\s<>@()\\[\\],;:|]{1,64}';

// [what, which part of the match: 0 = all of it]
const CUT = [
  [new RegExp(`${MAILBOX}@[\\p{L}\\d.-]{1,255}(?:\\?[^\\s<>]*)?`, 'gu')],
  [new RegExp(`${MAILBOX} {0,2}(?:@|[([{] ?(?:at|ät) ?[)\\]}]) {0,2}[\\p{L}\\d-]{1,63}(?:(?:\\.| ?[([{] ?(?:dot|punkt) ?[)\\]}] ?)[\\p{L}\\d-]{2,63}){1,4}`, 'giu')],
  [/(?<![\p{L}\d])(?:[a-z][a-z\d+.-]{1,20}:\/\/|www\.)[^\s<>"]*/giu],
  // The ending in small letters or in capitals: "einpacken.Es gibt" is no address.
  [new RegExp(`(?<![\\p{L}\\d.-])(?:[\\p{L}\\d-]{1,63}\\.){1,5}(?:(?:${ENDINGS}|${ENDINGS.toUpperCase()})(?![\\p{L}\\d])|\\p{L}{2,20}(?=\\/))(?::\\d{2,5})?(?:[/?#][^\\s<>"]*)?`, 'gu')],
  [/(?<![\d.])\d{1,3}(?:\.\d{1,3}){3}(?![\d.])(?::\d+)?(?:\/[^\s<>"]*)?/g],
  // A clock time in front of a phone number or behind it stays, and a date.
  [new RegExp(`\\+?(?<!\\d)(?<!\\d[:.])(?!20\\d\\d-\\d\\d-\\d\\d(?!\\d))\\d(?:${GAP}{0,3}\\d){5,}(?![:.]?\\d)`, 'gu')],
  [/(?<![\d.])(?:\+\d{1,3}|0\d{2,4})(?:\.\d{2,9})+(?!\d)/g],
  [/(?<![\d.])(?!\d\d\.\d\d\.(?:20)?\d\d(?!\d|\.\d))0\d(?:\.\d{2,4}){2,}(?!\d)/g],
  [new RegExp(`(?:tel|telefon|fon|handy|mobil|mobile|phone|fax|ruf|whatsapp|durchwahl)(?:[ -]?(?:nummer|nr|number|no))?[\\s.:#-]{0,4}(\\+?\\d(?:\\d|${GAP}){2,}\\d)(?![:.]?\\d)`, 'giu'), 1],
  [/\d{5,}/g],
  // Up to the next comma, because it may have more than one word.
  [/(?:passwor[td]|kennwort|passcode|passphrase|zugangsdaten|(?<!\p{L})pwd?)(?!\p{L})(?: (?:f(?:ü|ue)r|for|zum|zur)(?: [^\s:=]+){1,4}?(?= ?[:=]))?\s*(?:ist|lautet|is)?\s*[:=]?\s*([^\s<>]{3,}[^\n,;.]*)/giu, 1],
  [/(?:wlan|wi-?fi)\s*[:=]\s*([^\s<>]{3,}[^\n,;.]*)/giu, 1],
  [/(?:(?<!\p{L})(?:pin|tan|pnr|code)|t(?:ü|ue)rcode|meeting[ -]id|schl(?:ü|ue)ssel(?:box|safe|tresor|kasten)|safe|tresor|zahlenschloss|alarm(?:anlage)?)(?!\p{L})\s*(?:ist|lautet|is)?\s*[:=#]?\s*([\p{L}\d-]*\d[\p{L}\d-]*(?: \d{1,4}(?![\d:.]))*)(?![\p{L}\d]|[:.]\d)/giu, 1],
  [/(?<![\p{L}\d])[BCDFGHJKLMNPQRSTVWXZ]{5,}(?![\p{L}\d])/gu], // nobody can say such a word
];

// "Bestätigungscode: QX7RT2". The word behind such a label is a code when it has a digit or is written in capitals only,
// and behind "...code:" in any case.
const LABELLED = new RegExp('(?<label>(?:(?:best(?:ä|ae)tigung|buchung|reservierung|auftrag|ticket|kunden|vorgang|mitglied|vertrag|rechnung|sendung|(?:zugangs|zutritts|haust(?:ü|ue)r|abhol|freigabe|gutschein)(?=code))s?[ -]?(?:code|nummer|nr|id|referenz)?'
  + '|(?:booking|confirmation|reservation|reference|order|ticket|member(?:ship)?|customer|tracking|access|entry|door)(?: ?(?:code|number|no|id|ref(?:erence)?))?|record locator|filekey|airbnb|pnr|ref|code))'
  + '(?![\\p{L}\\d])\\.?(?: (?:ist|lautet|is)(?!\\p{L}))?(?<sign>[\\s:#=("\'„“»\\p{Pd}]{0,5})(?<code>[\\p{L}\\d-]{2,}(?: [\\p{Lu}\\d]{2,4}(?![\\p{L}\\d]))*)', 'giu');
const labelledRanges = (text) => [...text.matchAll(LABELLED)].filter(({ groups: { label, sign, code } }) => (
  code.length > 3 && (/\d/.test(code) || /^[A-Z ]{5,}$/.test(code) || (/code$/i.test(label) && /[:#=]/.test(sign)))
)).map((match) => ({ from: match.index + match[0].length - match.groups.code.length, to: match.index + match[0].length, stand: '' }));
// A code without a label: capitals and digits, or letters and digits that take turns.
const MIXED = /(?<![\p{L}\d-])(?:(?=[A-Z-]*\d)(?=[\d-]*[A-Z])[A-Z\d-]{5,}|(?=[\p{L}-]*\d)(?=[\p{L}\d-]*\p{L}-?\d)(?=[\p{L}\d-]*\d-?\p{L})[\p{L}\d-]{6,})(?![\p{L}\d-])/gu;

const rangesOf = (text, pattern, part = 0) => [...text.matchAll(pattern)].filter((match) => match[part]).map((match) => {
  const from = match.index + (part ? match[0].lastIndexOf(match[part]) : 0);
  return { from, to: from + match[part].length, stand: '' };
});

const cutRanges = (text) => [...[...CUT, [MIXED]].flatMap(([pattern, part]) => rangesOf(text, pattern, part)), ...labelledRanges(text)];

// ---- names ----

const SEVERAL = new Set(['herren', 'familien', 'eheleute', 'ehepaar', 'dres']); // "Familien Kaiser und Winter"
const SHORT_FORMS = new Set(['fr', 'hr', 'hrn', 'fam', 'mr', 'mrs', 'ms', 'miss', 'dr', 'dres', 'prof', 'dipl']); // may have a full stop
const FORMS_OF_ADDRESS = new Set([...SEVERAL, ...SHORT_FORMS, 'frau', 'herr', 'herrn', 'fraulein', 'familie', 'family', 'mister', 'madame', 'mme', 'monsieur', 'signora', 'signor', 'senora', 'senor', 'sir', 'lady',
  'professor', 'professorin', 'doktor', 'doktorin', 'pastor', 'pastorin', 'pfarrer', 'pfarrerin']);
const DEGREES = new Set(['med', 'dent', 'vet', 'phil', 'rer', 'nat', 'jur', 'ing', 'psych', 'pad', 'habil', 'mag', 'hc', 'h', 'c']);
const PARTICLES = new Set(['von', 'van', 'vom', 'zu', 'zum', 'zur', 'de', 'der', 'den', 'des', 'die', 'das', 'da', 'di', 'del', 'la', 'le', 'el', 'al', 'und', 'and', 'the', 'of']);
const NO_NAMES = new Set([...JOINING, 'bitte', 'please', 'wir', 'we', 'ich', 'i', 'danke', 'thanks']); // "Karten für meine Frau. Bitte abholen"
const isCapital = ({ raw }) => /^\p{Lu}/u.test(raw);

// Who is named with a form of address: [{ from, to, tokens, form }]. "Frau Dr. med. Anna Kaiser-Vogt" -> "Anna Kaiser-Vogt".
// Three words, because the family name may be the last of them. Better a word too many than a name.
const addressedIn = (text) => {
  const tokens = tokensOf(text);
  const gap = (index) => text.slice(tokens[index - 1].end, tokens[index]?.start);
  // "Fr" without a full stop is Friday as well.
  const isForm = (index) => FORMS_OF_ADDRESS.has(tokens[index]?.word) && (tokens[index].word !== 'fr' || text[tokens[index].end] === '.');
  const isBeside = (index) => index < tokens.length && /^[\s.\p{Pd}_*:("'’„“”‚‘»«\p{Extended_Pictographic}\ufe0f]*$/u.test(gap(index));
  const isWord = (index) => /^\p{L}/u.test(tokens[index].raw) && !isForm(index) && !NO_NAMES.has(tokens[index].word);

  // From this word on: the tokens of one name, or null.
  const nameFrom = (start, form) => {
    let first = start;
    const isNext = (index) => (index === start ? index < tokens.length : isBeside(index));
    while (isNext(first) && (DEGREES.has(tokens[first].word) || (PARTICLES.has(tokens[first].word) && !JOINING.includes(tokens[first].word)))) first += 1;
    if (!isNext(first) || !isWord(first)) return null;
    // "Familie grillt" is no name, "familie kaiser" is one.
    if (['familie', 'family'].includes(form.word) && isCapital(form) && !isCapital(tokens[first])) return null;
    const isTitleCase = isCapital(tokens[first]);
    let last = first;
    let more = isTitleCase ? 2 : 1;
    for (let next = first + 1; next < tokens.length; next += 1) {
      const isInitial = tokens[next - 1].raw.length === 1;
      if (/^['’/-]$/.test(gap(next)) || (isInitial && /^\.? ?-?$/.test(gap(next)))) {
        last = next;
      } else if (/^\.? +$/.test(gap(next)) && more > 0 && isWord(next) && (!isTitleCase || isCapital(tokens[next]) || PARTICLES.has(tokens[next].word))) {
        // A "von" is no word of its own.
        if (!PARTICLES.has(tokens[next].word)) {
          more -= 1;
          last = next;
        }
      } else {
        break;
      }
    }
    return tokens.slice(first, last + 1);
  };

  return tokens.flatMap((form, index) => {
    if (!isForm(index)) return [];
    const names = isBeside(index + 1) ? [nameFrom(index + 1, form)] : [];
    if (SEVERAL.has(form.word) && names[0]) {
      const next = tokens.indexOf(names[0].at(-1)) + 1;
      const isJoined = next < tokens.length && (JOINING.includes(tokens[next].word) || /^ ?[&+,/] ?$/.test(gap(next)));
      if (isJoined) names.push(nameFrom(JOINING.includes(tokens[next].word) ? next + 1 : next, form));
    }
    return names.filter(Boolean).map((own) => ({ from: own[0].start, to: own.at(-1).end, tokens: own, form: form.word }));
  });
};

// Letters that fold() leaves alone because they are no letter with a mark. Each one stays one letter.
const ALIKE = { ł: 'l', đ: 'd', ð: 'd', ı: 'i', ø: 'ö', œ: 'ö', æ: 'ä', Ł: 'L', Đ: 'D', Ð: 'D', Ø: 'Ö', Œ: 'Ö', Æ: 'Ä' };
const withPlainLetters = (text) => text.replace(/[łđðıøœæŁĐÐØŒÆ]/g, (letter) => ALIKE[letter]);

// "Jürgen" is also written "Juergen", and the other way round.
const spellingsOf = (written) => {
  const name = withPlainLetters(written.normalize('NFC'));
  const long = fold(name.replace(/[äöü]/gi, (letter) => `${letter}e`));
  const short = fold(name).replace(/([aou])e/g, '$1');
  return [...new Set([fold(name), long, ...(short.length > 3 ? [short] : [])])];
};

// Words that begin like a name and are none: nobody is called "Samstag".
const ORDINARY = ['januar', 'samstag', 'sammel', 'samml', 'samt', 'donnerstag', 'tomat', 'tombola', 'tomorrow', 'benzin', 'benut', 'benot', 'benef', 'benach', 'benehm', 'maxim',
  'miami', 'time', 'timing', 'leopard', 'evakuier', 'evaluat', 'inaktiv', 'utensil', 'kaiser', 'piano', 'learn', 'leave', 'leaving', 'lease', 'leasing', 'leader', 'league', 'leather', 'artikel', 'dank', 'danach',
  'dann', 'daneben', 'dance', 'dancing', 'markt', 'marke', 'markier', 'market', 'theor', 'theat', 'annahm', 'frankreich', 'frankfurt', 'franzos', 'monat', 'monaco', 'patient', 'person', 'christ', 'willkomm', 'finden',
  'final', 'finanz', 'finger', 'finish', 'maybe', 'mail', 'rosen', 'robot', 'flohmarkt', 'florist', 'hansestadt', 'marine', 'marinier', 'martini', 'nikolaus', 'kaffee', 'katze', 'katalog'];

const LONGEST_WORD = 40;
const isLetter = (letter) => letter !== undefined && /\p{L}/u.test(letter);

// Where a name stands in a text, also with a genitive s, in capitals, and as a part of a longer word: "Lenas",
// "Lena-Party", "PartyLena", "Lenageburtstag", "partylena".
//   inWords  also in a longer word: at its beginning, at its end with four letters, anywhere with five. A shorter one is a
//            part of too many words ("üben", "langsam", "mitbringen"), so it has to follow something like "geburtstag"
const placesOf = (name, { text, flat, at }, { inWords }) => {
  const found = [];
  for (let from = flat.indexOf(name); from >= 0; from = flat.indexOf(name, from + 1)) {
    const to = from + name.length;
    const isHump = (index) => /\p{Lu}/u.test(text[at[index]]) && (/\p{Ll}/u.test(text[at[index - 1]]) || /^\p{Lu}\p{Ll}/u.test(text.slice(at[index])));
    let before = 0; // letters of the word in front of the name
    while (before < LONGEST_WORD && isLetter(flat[from - before - 1])) before += 1;
    const begins = before === 0 || isHump(from);
    const ends = !isLetter(flat[to]) || (flat[to] === 's' && !isLetter(flat[to + 1])) || isHump(to);
    const isOrdinary = () => ORDINARY.some((word) => word.length > name.length && flat.startsWith(word, from));
    const isPart = inWords && (begins ? name.length > 2 && !isOrdinary() : (before > 2 && name.length > (ends ? 3 : 4)) || (ends && isActivity(flat.slice(from - before, from).replace(/s$/, ''))));
    let end = to;
    while (/\d/.test(flat[end])) end += 1; // "Mia2015" must not become "M32015"
    if ((begins && ends) || isPart) found.push({ from: at[from], to: at[end] });
  }
  return found;
};

// ---- the mask ----

// Of ranges that overlap the first one stays. What the others cover beyond it is still covered.
const withoutOverlaps = (ranges, length) => {
  const taken = new Uint8Array(length);
  return ranges.flatMap((range) => {
    const free = [];
    for (let index = range.from; index < range.to; index += 1) {
      if (taken[index]) continue;
      if (free.at(-1)?.to === index) free.at(-1).to += 1;
      else free.push({ ...range, from: index, to: index + 1 });
      taken[index] = 1;
    }
    return free;
  });
};

// The text as it is sent, and the way back. original(from, to) -> the words of the calendar behind a part of it, without
// their markup, or null when something was cut out in between.
const rewrite = (text, ranges) => {
  const pieces = [];
  let sent = '';
  let done = 0;
  const add = (piece, words) => {
    pieces.push({ ...piece, sentFrom: sent.length });
    sent += words;
  };
  [...ranges].sort((a, b) => a.from - b.from).forEach(({ from, to, stand, isName }) => {
    if (from > done) add({ from: done, to: from }, text.slice(done, from));
    add({ from, to, isCut: !isName, isName }, stand);
    done = to;
  });
  if (done < text.length) add({ from: done, to: text.length }, text.slice(done));

  const original = (from, to) => {
    const inside = pieces.filter(({ sentFrom }, index) => {
      const sentTo = pieces[index + 1]?.sentFrom ?? sent.length;
      return sentFrom < to && sentTo > from ? true : sentFrom === sentTo && sentFrom > from && sentFrom < to;
    });
    if (!inside.length || inside.some(({ isCut }) => isCut)) return null;
    const [first, last] = [inside[0], inside.at(-1)];
    return text.slice(first.isName ? first.from : first.from + from - first.sentFrom, last.isName ? last.to : last.from + to - last.sentFrom);
  };
  return { text: sent, original };
};

// members        of the household, in their order: the first one is M1
// calendarTexts  what else is in the calendars. "Frau Kaiser" in one entry says that "Kaiser" is a name in the others
//   -> mask({ title, notes, location }) -> { title: { text, original }, ... }
const createMask = (members, calendarTexts = []) => {
  // names: spelling of one word -> { stand, inWords, owners: stands of the members with this family name }
  const learn = (names, word, meaning) => spellingsOf(word).forEach((spelling) => {
    if (spelling.length > 1 && !names.has(spelling)) names.set(spelling, meaning);
  });
  // "Frau Kaisers Hund" is about Frau Kaiser.
  const learnStranger = (names, { raw }, stand) => [raw, ...(raw.length > 4 && /s$/i.test(raw) ? [raw.slice(0, -1)] : [])]
    .forEach((word) => learn(names, word, { stand, inWords: false }));

  let strangers = 0;
  const standFor = (names, { word }) => {
    const known = names.get(word)?.stand;
    if (known?.startsWith('P')) return known;
    strangers += 1;
    return `P${strangers}`;
  };

  const known = new Map();
  const nameWords = (name) => tokensOf(name).filter(({ word }) => !PARTICLES.has(word));
  const family = members.map(({ name }) => nameWords(name)).map((own) => (own.length > 1 ? own.at(-1) : null));
  members.forEach(({ name, nickname }, index) => {
    [...nameWords(name).filter(({ word }) => word !== family[index]?.word), ...nameWords(nickname)]
      .forEach(({ raw }) => learn(known, raw, { stand: `M${index + 1}`, inWords: true }));
  });
  // A family name alone may be anybody of the family.
  family.filter(Boolean).forEach((token) => learn(known, token.raw, {
    stand: standFor(known, token), inWords: true, owners: members.map((_, index) => `M${index + 1}`).filter((_, index) => family[index]?.word === token.word),
  }));
  calendarTexts.forEach((text) => addressedIn(plainText(text)).forEach(({ tokens: [first], form }) => {
    // "Familie Frühstück" must not hide every breakfast.
    if (isCapital(first) && !(['familie', 'family'].includes(form) && isActivity(first.word))) learnStranger(known, first, standFor(known, first));
  }));

  // "Frau Lena Bergmann" is Lena.
  const isMember = ({ tokens }) => tokens.length > 1 && members.some(({ name }) => tokens.every(({ word }) => words(name).includes(word)));

  // "Jonas Bergmann" and "Bergmann, Jonas" are one person. So is "Hans Peter von Berg".
  const isWithinName = (gap) => /^(?: |, ?|-)$/.test(gap) || (/^ [\p{L} ]+ $/u.test(gap) && words(gap).every((word) => PARTICLES.has(word) && !JOINING.includes(word)));
  const joinFullNames = (text, hits) => {
    const joined = [];
    [...hits].sort((a, b) => a.from - b.from || b.to - a.to).forEach((hit) => {
      const before = joined.at(-1);
      if (before && hit.to <= before.to) return;
      const isOne = before && hit.from > before.to && isWithinName(text.slice(before.to, hit.from))
        && (before.stand === hit.stand || hit.owners?.includes(before.stand) || before.owners?.includes(hit.stand));
      if (isOne) joined.pop();
      joined.push(isOne ? { ...(before.owners ? hit : before), from: before.from, to: hit.to } : hit);
    });
    return joined;
  };

  return (entry) => {
    const names = new Map(known);
    const fields = Object.entries(entry).map(([field, written]) => {
      const text = plainText(written);
      const addressed = addressedIn(text).filter((person) => !isMember(person)).map(({ from, to, tokens }) => {
        const stand = standFor(names, tokens[0]);
        tokens.filter(({ raw }) => raw.length > 2).forEach((token) => learnStranger(names, token, stand));
        return { from, to, stand, isName: true };
      });
      return { field, text, addressed };
    });
    return Object.fromEntries(fields.map(({ field, text, addressed }) => {
      const folded = { text, ...foldWithPlaces(withPlainLetters(text)) };
      const hits = [...names].flatMap(([name, meaning]) => placesOf(name, folded, meaning).map((place) => ({ ...meaning, ...place, isName: true })));
      // What is cut out goes first, then the forms of address.
      return [field, rewrite(text, withoutOverlaps([...cutRanges(text), ...addressed, ...joinFullNames(text, hits)], text.length))];
    }));
  };
};

module.exports = { createMask, isReadable, staysInHouse };
