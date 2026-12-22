// What the reader model gets to see of an entry. Pure.
//
//   - Nothing of a calendar that is marked as work, whatever the settings say. So no pupil, patient or client is in a
//     request, and no colleague.
//   - Members are written as M1, M2 ... and people with a form of address in front of their name as P1, P2 ...
//   - Links, mailboxes, phone numbers, codes and every number of five digits or more are cut out.
//
// Not covered: the bare first name of somebody else, as in "Party bei Karl" or "Tante Rosi". Only a list of all first names
// would find it, because the word after "Tante" may be any other as well.

const { JOINING, fold, foldWithPlaces, tokensOf, words } = require('./text');

const isReadable = ({ role, work }) => !work && (role === 'person' || role === 'shared');

// ---- what is cut out ----

// [what, what stands there instead, which part of the match: 0 = all of it]
const CUT = [
  [/<(?:br|\/?p|\/?div|\/?li|\/?ul|\/?ol|\/?tr|\/?h\d)\b[^<>]{0,300}>/gi, '\n'],
  [/<\/?[a-z][^<>]{0,1000}>/gi, ''],
  [/&(?:nbsp|#160|amp|quot|lt|gt|#39);/gi, ' '],
  [/[\p{L}\d._%+-]{1,64}@[\p{L}\d.-]{1,255}/gu, ''],
  [/(?<![\p{L}\d])(?:https?:\/\/|www\.)[^\s<>"']+/giu, ''],
  [/(?<![\p{L}\d.-])(?:[\p{L}\d-]{1,63}\.){1,5}(?:(?:de|com|org|net|eu|at|ch|info|io|uk|us|app)(?![\p{L}\d])|\p{L}{2,20}(?=\/))(?:\/[^\s<>"']*)?/giu, ''],
  // A clock time in front of a phone number or behind it stays.
  [/\+?(?<!\d)(?<!\d[:.])\d(?:[ \t/()–-]{0,3}\d){6,}(?![:.]?\d)/g, ''],
  [/(?<!\d)(?!\d\d\.\d\d\.20\d\d(?!\d))0\d{1,4}(?:\.\d{2,4}){2,}(?!\d)/g, ''],
  [/\b(?:tel|telefon|fon|handy|mobil|mobile|phone|fax|durchwahl)\b[.:]?\s*(?:(?:nr|no)\.?)?\s*[:]?\s*(\+?\d[\d \t/()–-]{2,}\d)(?![:.]?\d)/gi, '', 1],
  [/\d{5,}/g, ''],
  [/(?:passwor[td]|kennwort|passcode|zugangsdaten)\b\s*(?:ist|lautet|is)?\s*[:=]?\s*([^\s<>]{3,})/giu, '', 1],
  [/\b(?:pin|tan|pnr|code|t(?:ü|ue)rcode|meeting[ -]id)\b\s*(?:ist|lautet|is)?\s*[:=#]?\s*([\p{L}\d-]*\d[\p{L}\d-]*)/giu, '', 1],
];

// "Bestätigungscode: QX7RT2". The word behind such a label is a code when it has a digit or is written in capitals only.
const LABELLED = new RegExp('(?:(?:best(?:ä|ae)tigung|buchung|reservierung|auftrag|ticket|kunden|vorgang|mitglied|vertrag|rechnung|sendung|(?:zugangs|zutritts|haust(?:ü|ue)r|abhol|freigabe|gutschein)(?=code))s?[ -]?(?:code|nummer|nr|id)?'
  + '|(?:booking|confirmation|reservation|reference|order|ticket|member(?:ship)?|customer|tracking|access|entry|door)(?: ?(?:code|number|no|id|ref(?:erence)?))?|pnr|ref|code)'
  + '(?![\\p{L}\\d])\\.?(?: (?:ist|lautet|is)(?!\\p{L}))?\\s*[:#=]?\\s*([\\p{L}\\d-]{4,})', 'giu');
const isCode = (text) => /\d/.test(text) || /^[A-Z]{5,}$/.test(text);
// A code without a label: capitals and digits, or letters and digits that take turns.
const MIXED = /(?<![\p{L}\d-])(?:(?=[A-Z-]*\d)(?=[\d-]*[A-Z])[A-Z\d-]{5,}|(?=[\p{L}-]*\d)(?=[\p{L}\d-]*\p{L}-?\d)(?=[\p{L}\d-]*\d-?\p{L})[\p{L}\d-]{6,})(?![\p{L}\d-])/gu;

const rangesOf = (text, pattern, stand, part = 0) => [...text.matchAll(pattern)].map((match) => {
  const from = match.index + (part ? match[0].lastIndexOf(match[part]) : 0);
  return { from, to: from + match[part].length, stand, found: match[part] };
}).filter(({ found }) => found);

const cutRanges = (text) => [
  ...CUT.flatMap(([pattern, stand, part]) => rangesOf(text, pattern, stand, part)),
  ...rangesOf(text, LABELLED, '', 1).filter(({ found }) => isCode(found)),
  ...rangesOf(text, MIXED, ''),
];

// ---- names ----

const FORMS_OF_ADDRESS = new Set(['frau', 'herr', 'herrn', 'herren', 'fraulein', 'familie', 'family', 'mr', 'mrs', 'ms', 'miss', 'mister', 'madame', 'dr', 'prof', 'professor', 'professorin',
  'doktor', 'pastor', 'pastorin', 'pfarrer', 'pfarrerin']);
const SHORT_FORMS = new Set(['fr', 'hr', 'fam', 'hrn']); // only with a full stop: "Fr" is also Friday
const DEGREES = new Set(['med', 'dent', 'vet', 'phil', 'rer', 'nat', 'jur', 'ing', 'dipl', 'habil', 'mag', 'hc', 'h', 'c']);
const PARTICLES = new Set(['von', 'van', 'vom', 'zu', 'zum', 'zur', 'de', 'der', 'den', 'des', 'die', 'das', 'da', 'di', 'del', 'la', 'le', 'el', 'al', 'und', 'and', 'the', 'of']);
const isCapital = ({ raw }) => /^\p{Lu}/u.test(raw);

// Who is named with a form of address: [{ from, to, tokens }]. "Frau Dr. med. Anna Kaiser-Vogt" -> "Anna Kaiser-Vogt".
// Two words, because the second one may be the family name. Better a word too many than a name.
const addressedIn = (text) => {
  const tokens = tokensOf(text);
  const gap = (index) => text.slice(tokens[index - 1].end, tokens[index]?.start);
  const isForm = (index) => FORMS_OF_ADDRESS.has(tokens[index]?.word) || (SHORT_FORMS.has(tokens[index]?.word) && text[tokens[index].end] === '.');
  const isBeside = (index) => index < tokens.length && /^[\s.-]*$/.test(gap(index));

  return tokens.flatMap((form, index) => {
    if (!isForm(index)) return [];
    let first = index + 1;
    while (isBeside(first) && (DEGREES.has(tokens[first].word) || (PARTICLES.has(tokens[first].word) && !JOINING.includes(tokens[first].word)))) first += 1;
    if (!isBeside(first) || isForm(first) || JOINING.includes(tokens[first].word) || !/^\p{L}/u.test(tokens[first].raw)) return [];
    // "Familie grillt" is no name, "familie kaiser" is one.
    if (['familie', 'family'].includes(form.word) && isCapital(form) && !isCapital(tokens[first])) return [];
    const belongs = isCapital(tokens[first]) ? isCapital : () => true;
    let last = first;
    let more = 1;
    for (let next = first + 1; next < tokens.length; next += 1) {
      const between = gap(next);
      if (/^['’/-]$/.test(between)) {
        last = next;
      } else if (/^\.? +$/.test(between) && more > 0 && (belongs(tokens[next]) || PARTICLES.has(tokens[next].word)) && !isForm(next) && !JOINING.includes(tokens[next].word)
        && /^\p{L}/u.test(tokens[next].raw)) {
        // An initial or a "von" is no word of its own.
        if (tokens[next - 1].raw.length > 1 && !PARTICLES.has(tokens[next].word)) more -= 1;
        if (!PARTICLES.has(tokens[next].word)) last = next;
      } else {
        break;
      }
    }
    return [{ from: tokens[first].start, to: tokens[last].end, tokens: tokens.slice(first, last + 1) }];
  });
};

// "Jürgen" is also written "Juergen", and the other way round.
const spellingsOf = (name) => {
  const long = fold(name.normalize('NFC').replace(/[äöü]/gi, (letter) => `${letter}e`));
  const short = fold(name).replace(/([aou])e/g, '$1');
  return [...new Set([fold(name), long, ...(short.length > 3 ? [short] : [])])];
};

// Words that begin like a name and are none: nobody is called "Samstag".
const ORDINARY = new RegExp(`^(?:${['januar', 'samstag', 'sammel', 'samml', 'samt', 'donnerstag', 'tomat', 'tombola', 'tomorrow', 'benzin', 'benut', 'benot', 'benef', 'benach', 'benehm', 'maxim',
  'miami', 'time', 'timing', 'leopard', 'evakuier', 'evaluat', 'inaktiv', 'utensil', 'kaiser', 'piano', 'learn', 'leave', 'leaving', 'lease', 'leasing', 'leader', 'league', 'leather', 'artikel', 'dank', 'danach',
  'dann', 'daneben', 'dance', 'dancing', 'markt', 'marke', 'markier', 'market', 'theor', 'theat', 'annahm', 'frankreich', 'frankfurt', 'franzos', 'monat', 'monaco', 'patient', 'person', 'christ', 'willkomm', 'finden',
  'final', 'finanz', 'finger', 'finish', 'maybe', 'mail', 'mais', 'rosen', 'robot', 'flohmarkt', 'florist', 'hansestadt', 'marine', 'marinier', 'martini', 'nikolaus', 'kaffee', 'katze', 'katalog'].join('|')})`);

const LONGEST_WORD = 40;
const isLetter = (letter) => letter !== undefined && /\p{L}/u.test(letter);

// Where a name stands in a text, also with a genitive s, in capitals, and as a part of a longer word: "Lenas",
// "Lena-Party", "PartyLena", "Lenageburtstag".
//   inWords  also as the beginning of a longer word, and for a long name inside one
const placesOf = (name, { text, flat, at }, { inWords }) => {
  const found = [];
  for (let from = flat.indexOf(name); from >= 0; from = flat.indexOf(name, from + 1)) {
    const to = from + name.length;
    const isHump = (index) => /\p{Lu}/u.test(text[at[index]]) && /\p{Ll}/u.test(text[at[index - 1]]);
    let wordFrom = from;
    while (from - wordFrom < LONGEST_WORD && isLetter(flat[wordFrom - 1])) wordFrom -= 1;
    const begins = wordFrom === from || isHump(from);
    const ends = !isLetter(flat[to]) || (flat[to] === 's' && !isLetter(flat[to + 1])) || isHump(to);
    const isPart = inWords && name.length > 2 && (begins || (name.length > 3 && from - wordFrom > 5)) && !ORDINARY.test(flat.slice(wordFrom, wordFrom + LONGEST_WORD));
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

// The text as it is sent, and the way back. original(from, to) -> the words of the calendar behind a part of it, or null
// when something was cut out in between.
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
  calendarTexts.forEach((text) => addressedIn(text).forEach(({ tokens: [first] }) => {
    if (isCapital(first)) learnStranger(known, first, standFor(known, first));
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
    const fields = Object.entries(entry).map(([field, text]) => {
      const addressed = addressedIn(text).filter((person) => !isMember(person)).map(({ from, to, tokens }) => {
        const stand = standFor(names, tokens[0]);
        tokens.filter(({ raw }) => raw.length > 2).forEach((token) => learnStranger(names, token, stand));
        return { from, to, stand, isName: true };
      });
      return { field, text, addressed };
    });
    return Object.fromEntries(fields.map(({ field, text, addressed }) => {
      const folded = { text, ...foldWithPlaces(text) };
      const hits = [...names].flatMap(([name, meaning]) => placesOf(name, folded, meaning).map((place) => ({ ...meaning, ...place, isName: true })));
      // What is cut out goes first, then the forms of address.
      return [field, rewrite(text, withoutOverlaps([...cutRanges(text), ...addressed, ...joinFullNames(text, hits)], text.length))];
    }));
  };
};

module.exports = { createMask, isReadable };
