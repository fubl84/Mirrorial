// Trains and flights in calendar titles. A journey needs a train number, a flight number of a known airline, or two
// airport codes with the word flight. "Reise nach Jerusalem" is a party game and stays an ordinary entry.

const AIRLINES = require('./data/airlines.json'); // code -> names
const AIRPORTS = require('./data/airports.json'); // code -> [German city, English city, latitude, longitude, zone]
const { fold, tokensOf, words } = require('./text');
const { joinThings } = require('./things');

// "ICE 10 Uhr" is a time and "LH 12. März" a date.
const MONTH = 'Jan(?:uary?)?|Feb(?:ruary?)?|März?|Mar(?:ch)?|Apr(?:il)?|Ma[iy]|Jun[ie]?|Jul[iy]?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|O[kc]t(?:ober)?|Nov(?:ember)?|De[zc](?:ember)?';
const NO_TIME = `(?![:.]\\d|\\s*(?:Uhr|h|am|pm)\\b|\\.?\\s*(?:${MONTH})\\b)`;
const TRAIN = new RegExp(`\\b(ICE|IC|ECE|EC|NJ|EN|RJX|RJ|TGV|FLX|IRE|RE|RB)\\s?(\\d{1,5})\\b${NO_TIME}`);
// These letters also stand in front of standards, invoices and rooms: "EN 1090 Schulung".
const NEEDS_MORE = ['IC', 'EC', 'EN', 'RE', 'RB'];
const TRAIN_WORDS = ['zug', 'bahn', 'train'];

const FLIGHT = new RegExp(`\\b([A-Z][A-Z0-9]|\\d[A-Z])\\s?(\\d{1,4})\\b${NO_TIME}`, 'g');
const FLIGHT_WORDS = ['flug', 'fluge', 'hinflug', 'ruckflug', 'abflug', 'flight', 'flights'];

const AIRLINE_CODES = new Map(Object.entries(AIRLINES).flatMap(([code, names]) => names.map((name) => [name.toLowerCase(), code])));
const AIRLINE_NAME = new RegExp(`\\b(${[...AIRLINE_CODES.keys()].sort((a, b) => b.length - a.length).join('|')})\\s+(\\d{2,4})\\b`, 'gi');

// What a title says around a journey without naming anybody.
const TRAVEL_WORDS = new Set([
  ...FLIGHT_WORDS, ...TRAIN_WORDS,
  ...('abfahrt ankunft departure arrival arrives startet starts leaves landet lands ortszeit local time uhr um ab an at am'
    + ' von aus bis nach from to hbf hb hauptbahnhof bahnhof bf station est nord ost west sud central centraal centrale'
    + ' flughafen airport terminal gate gleis platform platz sitz sitzplatz sitzplatze seat seats wagen coach ticket tickets'
    + ' reservierung reservation buchung booking online checkin check in dienstreise geschaftsreise business trip reise fahrt'
    + ' ruckfahrt hinfahrt ruckreise hinreise return outbound inbound direkt direct db obb sbb h std stunden min').split(' '),
]);

const AIRPORT_BY_CODE = new Map(Object.entries(AIRPORTS).map(([code, [de, en, lat, lon, zone]]) => [code, { de, en, lat, lon, zone }]));
const airportOf = (code) => AIRPORT_BY_CODE.get(code) || null;

const cityKey = (name) => words(name).join(' ');
// There is a London in Canada too, so nobody knows the zone of London.
const CITIES = new Map();
AIRPORT_BY_CODE.forEach((airport) => [airport.en, airport.de].map(cityKey).forEach((key) => {
  const isClear = !CITIES.has(key) || CITIES.get(key).zone === airport.zone;
  CITIES.set(key, isClear ? airport : { ...airport, zone: null });
}));

// The city in the language of the mirror. A place that is not in the table stays as written.
const cityName = (place, locale) => CITIES.get(cityKey(place))?.[locale === 'de' ? 'de' : 'en'] || place;

const zoneOf = (city) => CITIES.get(cityKey(city))?.zone ?? null;

// ---- from where to where ----

const NO_PLACE = ['oma', 'opa', 'mama', 'papa', 'tante', 'onkel', 'grandma', 'grandpa', 'mum', 'mom', 'dad', 'aunt', 'uncle',
  'arbeit', 'work', 'feierabend', 'schule', 'school', 'kunde', 'kunden', 'besuch', 'termin', 'meeting', 'messe', 'konferenz', 'workshop', 'seminar',
  // "Rechnung RE 4711 bis Freitag"
  'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonnabend', 'sonntag', 'mo', 'di', 'mi', 'do', 'fr', 'sa', 'so',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun',
  'januar', 'februar', 'marz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember',
  'january', 'february', 'march', 'may', 'june', 'july', 'october', 'december',
  'morgen', 'mittag', 'nachmittag', 'abend', 'mitternacht', 'noon', 'midnight', 'ende', 'ostern', 'pfingsten', 'weihnachten', 'easter', 'christmas',
  'ablauf', 'plan', 'absprache', 'vereinbarung', 'bedarf'];
const isCapitalised = (word = '') => /^\p{Lu}/u.test(word);
const isCity = (spelled) => isCapitalised(spelled[0]) && CITIES.has(cityKey(spelled.join(' ')));

// The known city at the start or the end of some words, the longest one: "New York", and "Frankfurt am Main" as a whole.
const cityIn = (spelled, side) => {
  for (let length = Math.min(4, spelled.length); length > 0; length -= 1) {
    const part = side === 'start' ? spelled.slice(0, length) : spelled.slice(-length);
    if (isCity(part)) {
      const river = side === 'start' ? /^(?:am|an der|ob der) \p{Lu}\S*/u.exec(spelled.slice(length).join(' ')) : null;
      return [...part, ...(river ? [river[0]] : [])].join(' ');
    }
  }
  return null;
};

// A town that is not in the table is a single capitalised word. Two of them may be a town and something else
// ("Buxtehude Messe"), so they are no place.
const placeAt = (text, side) => {
  const parts = text.split(/[,;:(|/\d]/).map((part) => part.trim());
  const all = (side === 'start' ? parts[0] : parts.at(-1)).split(/\s+/).filter(Boolean);
  const spelled = all.filter((word) => !TRAVEL_WORDS.has(fold(word)));
  const city = cityIn(all, side) || cityIn(spelled, side) || cityIn(spelled, 'start');
  if (city) return { name: city, isKnown: true };
  const [word, next] = side === 'start' ? spelled : [...spelled].reverse();
  return isCapitalised(word) && !isCapitalised(next) && !NO_PLACE.includes(fold(word)) ? { name: word, isKnown: false } : null;
};

const SAYS_FROM = /(?:^|\s)(?:von|ab|aus|from)\s+\S+\s*$/i;

const routeIn = (text) => {
  const clear = /(?:^|\s)(?:nach|to|bis)\s+|\s*(?:->|→)\s*/i.exec(text);
  const dash = clear ? null : /\s+[-–]\s+/.exec(text);
  if (!clear && !dash) return null;
  const { index, 0: link } = clear || dash;
  const before = text.slice(0, index);
  const from = placeAt(before, 'end');
  const to = placeAt(text.slice(index + link.length), 'start');
  // A dash also separates things that are no places.
  if (!to || (dash && !from)) return null;
  // "Radtour nach Lübeck" does not start in Radtour.
  const isStart = from && (dash || from.isKnown || SAYS_FROM.test(before));
  return { from: isStart ? from.name : null, to: to.name };
};

// The route may stand behind the number or in front of it. "ICE 905 Berlin - Jonas" does not go to Jonas.
const routeAround = (title, number, names) => {
  const at = title.indexOf(number);
  const { from, to } = routeIn(title.slice(at + number.length)) || routeIn(title.slice(0, at)) || {};
  const placeOnly = (place) => (place && !names.includes(cityKey(place)) ? place : null);
  return { from: placeOnly(from), to: placeOnly(to) };
};

// Airports too, but in a title they are the booking code and the airline.
const CODES_OF_NO_AIRPORT = ['PNR', 'TUI'];
const LINK = /[-–→>/]|\b(?:nach|to|bis|von|from|via)\b/i;

// The codes that belong together: "HAM-MUC MIA" goes to Munich, "HAM MUC" as well.
const routeCodes = (title, codes) => {
  const runOf = (isLinked) => codes.reduce((run, code) => {
    const isNext = run.length > 0 && isLinked(title.slice(run.at(-1).end, code.start));
    return isNext ? [...run, code] : (run.length > 1 ? run : [code]);
  }, []);
  const linked = runOf((between) => LINK.test(between));
  return linked.length > 1 ? linked : runOf((between) => !/\p{L}/u.test(between));
};

// Two airport codes in the order of the flight: "nach VIE von HAM" is written the other way round.
const codesIn = (title) => {
  const tokens = tokensOf(title);
  // In a title in capitals every short word looks like a code.
  const isShouted = !/\p{Ll}/u.test(title);
  if (isShouted && !tokens.every(({ raw, word }) => airportOf(raw) || AIRLINES[raw] || TRAVEL_WORDS.has(word) || /\d/.test(raw))) return null;
  const found = routeCodes(title, tokens.map((token, index) => ({ ...token, code: token.raw, before: tokens[index - 1]?.word }))
    .filter(({ code }) => airportOf(code) && !CODES_OF_NO_AIRPORT.includes(code)));
  if (found.length < 2 || found[0].code === found.at(-1).code) return null;
  const isReversed = ['von', 'from'].includes(found.at(-1).before) || ['nach', 'to'].includes(found[0].before);
  const [from, to] = isReversed ? [found.at(-1).code, found[0].code] : [found[0].code, found.at(-1).code];
  return { from, to };
};

// ---- reading a title ----

const saysOneOf = (title, list) => words(title).some((word) => list.includes(word));

const readTrain = (title, names) => {
  const [written, product, digits] = TRAIN.exec(title) || [];
  if (!written) return null;
  const route = routeAround(title, written, names);
  if (NEEDS_MORE.includes(product) && !route.to && !saysOneOf(title, TRAIN_WORDS)) return null;
  return { mode: 'train', number: `${product} ${digits}`, ...route, zone: null, evidence: 'number' };
};

const readFlight = (written, names) => {
  const title = written.replace(AIRLINE_NAME, (_, name, digits) => `Flug ${AIRLINE_CODES.get(name.toLowerCase())} ${digits}`);
  const codes = codesIn(title);
  const isCalledFlight = saysOneOf(title, FLIGHT_WORDS);
  const flight = [...title.matchAll(FLIGHT)].find(([, code]) => AIRLINES[code]);
  if (!(isCalledFlight && codes) && !(flight && (isCalledFlight || codes))) return null;
  const spoken = codes ? null : routeAround(title, flight[0], names);
  const route = codes
    ? { from: airportOf(codes.from).de, to: airportOf(codes.to).de, zone: airportOf(codes.to).zone }
    : { ...spoken, zone: zoneOf(spoken.to) };
  return { mode: 'flight', number: flight ? `${flight[1]} ${flight[2]}` : null, ...route, evidence: flight ? 'number' : 'route' };
};

// The airport a flight starts from, when the title gives its code.
const departureAirport = (title) => codesIn(title)?.from || null;

//   names  words that are names of members
const readJourney = (event, { rule, names = [] } = {}) => {
  if (rule?.journey) {
    return { mode: 'other', number: null, from: null, to: rule.journey.to, zone: rule.journey.zone || null, evidence: 'user' };
  }
  if (rule?.journey === false || event.isAllDay) return null;
  return readFlight(event.title, names) || readTrain(event.title, names);
};

// True when the title holds nothing but the journey. "Flug Oma LH 123" in the calendar of Jonas is not his flight.
const isOnlyJourney = (title, journey) => {
  const airline = AIRLINES[journey.number?.split(' ')[0]] || [];
  const own = new Set(words([journey.number, journey.from, journey.to, ...airline].filter(Boolean).join(' ')));
  const withoutAirline = title.replace(AIRLINE_NAME, ' ');
  return tokensOf(withoutAirline).every(({ raw, word }) => (
    own.has(word) || TRAVEL_WORDS.has(word) || /^[a-z]{0,3}\d+[a-z]?$/.test(word) || airportOf(raw) || AIRLINES[raw]
  ));
};

// ---- copies ----

const NAMED = ['title', 'user', 'attendee'];
const isNamed = (entry) => entry.about.some((person) => NAMED.includes(person.evidence));
const share = (a, b) => a.some((person) => b.some((other) => other.id === person.id));
const differ = (a, b) => Boolean(a && b) && fold(a) !== fold(b);
const join = (a, b) => [...a, ...b.filter((person) => !share([person], a))];

// The same journey written down again: same start and end, and the other one is a journey too or says flight or train.
const isCopy = (entry, other) => entry.start === other.start && entry.end === other.end && !other.allDay
  && (other.journey || saysOneOf(other.title, [...FLIGHT_WORDS, ...TRAIN_WORDS]))
  && !['number', 'from', 'to'].some((field) => differ(entry.journey[field], other.journey?.[field]))
  && !(isNamed(entry) && isNamed(other) && !share(entry.about, other.about));

// Two entries that say the same. What one leaves open comes from the other. Somebody who is named beats the owner of a
// calendar, two owners go together.
const joinEntries = (entry, other) => {
  const named = [entry, other].filter(isNamed);
  return {
    ...entry,
    ids: [...entry.ids, ...other.ids],
    about: named.length === 1 ? named[0].about : join(entry.about, other.about),
    busy: join(entry.busy, other.busy),
    place: entry.place.value ? entry.place : other.place,
    bring: joinThings(entry.bring, other.bring),
    remind: entry.remind || other.remind,
    meet: entry.meet ?? other.meet,
    moved: entry.moved || other.moved,
    early: entry.early ?? other.early,
    mode: entry.mode || other.mode,
    outdoor: entry.outdoor || other.outdoor,
    cancelled: entry.cancelled || other.cancelled,
    tentative: entry.tentative || other.tentative,
    hide: entry.hide || other.hide,
    nobody: entry.nobody || other.nobody,
    pin: entry.pin || other.pin,
  };
};

const joinCopies = (entry, other) => {
  const filled = Object.entries(entry.journey).map(([field, value]) => [field, value ?? other.journey?.[field] ?? null]);
  const joined = joinEntries(entry, other);
  // Who only has the journey of somebody else in the calendar does not travel.
  const travellers = joined.busy.filter((person) => share([person], joined.about));
  return { ...joined, busy: travellers, journey: Object.fromEntries(filled) };
};

const knowledge = ({ journey }) => (journey.number ? 2 : 0) + (journey.to ? 1 : 0);

// One journey may stand in the calendar three times: from the airline, from a travel app and typed in by hand.
const mergeCopies = (entries) => {
  const merged = new Map();
  const gone = new Set();
  entries.filter((entry) => entry.journey).sort((a, b) => knowledge(b) - knowledge(a)).forEach((first) => {
    if (gone.has(first)) return;
    merged.set(first, entries.reduce((whole, other) => {
      if (other === first || gone.has(other) || merged.has(other) || !isCopy(whole, other)) return whole;
      gone.add(other);
      return joinCopies(whole, other);
    }, first));
  });
  return entries.filter((entry) => !gone.has(entry)).map((entry) => merged.get(entry) || entry);
};

module.exports = { AIRPORT_BY_CODE, airportOf, cityName, departureAirport, isOnlyJourney, joinEntries, mergeCopies, readJourney };
