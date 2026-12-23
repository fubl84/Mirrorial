// The free texts of a rule from the editor of earlier versions. They were written for an AI: "Bring insurance card", but also
// "Warn about rain and keep it short". Only what is surely meant for people to read reaches the mirror.

const { MAX_REMIND } = require('../config/entryRule');
const { fold, words } = require('./text');
const { typedThings } = require('./things');

const LONGEST = 120; // characters of a list
const MOST_THINGS = 8;
const MOST_WORDS = 5; // of one thing

// Words of a sentence, of a place, or of what the mirror should do. In a list of things there are none of them.
const NOT_IN_A_LIST = new Set(`
  wenn falls ob weil dass damit bevor nachdem sonst immer nie niemals nicht nichts kein keine keinen auch mal schon noch nur
  ich du er es wir ihr man mich mir dich dir uns euch ihn ihm ihnen wie was wer wo wann hier dort danach vorher rechtzeitig punktlich
  fruh fruher spat spater etwa ca circa minuten minute min stunde stunden uhr
  ist sind war wird werden hat haben muss mussen soll sollen sollte sollten kann konnen darf mochte will gibt braucht geht gehen fahrt kommt dauert steht liegt
  kurz knapp freundlich lustig hoflich wichtig dringend notig erforderlich nuchtern
  hinweis tipp warnung regenwarnung wetter regen stau verkehr route treffpunkt eingang parken parkplatz parkhaus tiefgarage empfang rezeption raum zimmer stock etage
  hinten vorne oben unten links rechts herr frau dr auf bei beim achtung baustelle privat geheim deutsch englisch
  when because that unless always never not no dont is are was be has have will would should must can could may might need needs needed required take takes goes comes
  i you he she we they it me us him them early late later before after until then also minutes minute hours hour am pm
  nothing none short brief friendly polite funny important urgent weather traffic warning reminder hint parking entrance reception room floor mr mrs
  this that these those like private secret german english doctor dentist
`.trim().split(/\s+/));
// "Bei Regen warnen", "Check in at reception"
const NOT_AT_THE_START = new Set(`
  bei beim im in am an auf vor nach um mit zu zum zur von vom aus ab at on by with for about from to
  sag sage zeig zeige schreib schreibe erinner erinnere warn warne nenn nenne mach mache fahr fahre geh gehe komm komme ruf rufe frag frage pruf prufe
  beachte achte gib hol hole kauf kaufe bestell bestelle buche plane nimm lass halte setze stelle fasse sprich antworte nutze benutze verwende
  berucksichtige betone bedenke formuliere empfiehl schlage erwahne weise informiere ignoriere vermeide vergiss
  show tell write ask check call book order keep make use say warn add avoid include give drive park go come arrive leave note mention remind plan pay print get buy watch do
  ignore speak answer reply respond summarize summarise highlight emphasize prioritize prioritise suggest recommend consider prefer assume treat describe
  inform notify help try start stop set put let
`.trim().split(/\s+/));
// "Highlight the time", but not "Snacks für die Kinder".
const ARTICLE_BEHIND_VERB = /^\S+ (?:der|die|das|den|dem|ein|eine|einen|the|a|an) /i;
// "Taxi vorbestellen", but not "gelbe karten". English nouns like "sunscreen" are no verbs.
const ENDS_WITH_VERB = /(?<=\p{L}{3})(?<!e|childr|lin|gard|kitch|wom)(?:en|ern|eln)$/u;
const PLURAL = /(?:sachen|unterlagen|karten|noten|kuchen|brotchen|taschen|flaschen)$/;
// What an entry is about, or how somebody gets there: "Kontrolltermin", "Taxi".
const IS_NO_THING = /(?:termin|untersuchung|behandlung|therapie|besprechung|kontrolle|impfung|beratung|gesprach|unterricht|training|kurs|arzt|orthopade|appointment|check-?up|examination|therapy|meeting|lesson|class|ly)$|^(?:zeit|time|event|bus|taxi|zug|bahn|auto|train|tram|cab|car|subway)$/;

const isThing = (thing) => {
  const found = words(thing);
  const last = thing.match(/[\p{L}\p{N}-]+$/u)?.[0] ?? '';
  const isVerb = /^\p{Ll}/u.test(last) && ENDS_WITH_VERB.test(last) && !PLURAL.test(fold(last));
  return found.length > 0 && found.length <= MOST_WORDS && !/[.:!?…](?:\s|$)|\d[:.]\d{2}|\d{5,}|\/\/|[@{}]/.test(thing)
    && !NOT_AT_THE_START.has(found[0]) && !ARTICLE_BEHIND_VERB.test(thing) && !found.some((word) => NOT_IN_A_LIST.has(word)) && !isVerb && !IS_NO_THING.test(found.at(-1));
};

// Whether a text is a short list of things to take along. In doubt it is not: a missing list is seen in the admin, an
// instruction on the mirror is seen by everybody.
const readsLikeThings = (text) => {
  const things = typedThings(text);
  return text.length <= LONGEST && things.length > 0 && things.length <= MOST_THINGS && things.every(isThing);
};

const WHEN = { bad_weather: 'in bad weather', tight_schedule: 'when time is short' };
const optionText = ({ label, showPolicy, reminderText }) => [[label, WHEN[showPolicy]].filter(Boolean).join(', '), reminderText].filter(Boolean).join(': ');

//   old   a rule as normalizeEventHintRules() leaves it
// -> { bring, remind, oldText }, each '' when there is none. oldText: everything that has no place among the settings
const readOldTexts = ({ prepNotes = '', additionalInfo = '', freeformContext = '', alternativeTransportOptions }) => {
  const options = Array.isArray(alternativeTransportOptions) ? alternativeTransportOptions : [];
  const reminder = options.find(({ showPolicy, reminderText }) => showPolicy === 'always' && reminderText && reminderText.length <= MAX_REMIND);
  const remind = reminder?.reminderText ?? '';
  const isComplete = (option) => option === reminder && fold(remind).includes(fold(option.label ?? ''));
  const bring = readsLikeThings(prepNotes) ? prepNotes : '';
  const texts = [prepNotes, additionalInfo, freeformContext].filter((text) => text !== bring);
  return { bring, remind, oldText: [...new Set([...texts, ...options.filter((option) => !isComplete(option)).map(optionText)])].filter(Boolean).join('\n') };
};

module.exports = { readOldTexts, readsLikeThings };
