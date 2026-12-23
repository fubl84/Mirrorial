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
  wenn falls ob weil dass damit bevor nachdem sonst immer nie niemals nicht nichts kein keine keinen auch mal schon noch nur dann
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
  drucke unterschreibe fulle lade wasche erklare beschreibe beachte achte gib hol hole kauf kaufe bestell bestelle buche plane nimm lass halte setze stelle fasse sprich antworte nutze benutze verwende
  berucksichtige betone bedenke formuliere empfiehl schlage erwahne weise informiere ignoriere vermeide vergiss
  show tell write ask check call book order keep make use say warn add avoid include give drive park go come arrive leave note mention remind plan pay print get buy watch do
  ignore speak answer reply respond summarize summarise highlight emphasize prioritize prioritise suggest recommend consider prefer assume treat describe
  sign fill return scan renew collect pick bake wash charge open close prepare
  inform notify help try start stop set put let
`.trim().split(/\s+/));
// What people take along, by the ending of its plural. "Mappe" is also the end of "Notenmappe". Words that end a verb or
// something else as well, like "decke" in "Entdecke", stand in ALONE.
const THINGS = {
  n: 'karte mappe tasche flasche jacke hose mutze brille dose tasse tablette maske blume socke sandale windel lampe matte puppe gitarre geige flote trompete',
  e: 'heft stift geschenk schuh dokument medikament instrument attest rezept befund strumpf kostum gerat getrank keks formular',
  er: 'buch tuch kleid',
  s: `ticket shirt pulli pullover hemd snack lunchpaket laptop kamera koffer shampoo
    card passport document prescription notebook towel swimsuit goggle shoe boot slipper sock glove scarf jacket coat sweater umbrella helmet backpack bottle
    cookie flower present gift pencil charger cable tablet camera guitar violin flute racket blanket pillow diaper toothbrush medication`,
  '': `sachen unterlagen papiere ausweis zettel ordner bescheinigung uberweisung vollmacht schlussel geld euro schnuller creme duschgel seife pflaster
    kleidung mantel anzug stiefel gurtel beutel rucksack schlafsack becher besteck schirm kissen werkzeug kabel pinsel schere kleber schlager
    kindersitz spielzeug kuscheltier noten kuchen salat nachtisch brotchen brotzeit proviant obst saft kopfhorer
    swimwear clothes clothing trousers sunscreen glasses medicine nappies money juice`,
};
const ALONE = `schal schals pass impfpass reisepass kinderpass helm fahrradhelm reithelm skihelm ball balle decke picknickdecke kuscheldecke burste zahnburste kamm fohn wechselwasche
  unterwasche bettwasche medizin schwimmflugel zeichenblock teller strauss blumenstrauss brot brote wasser wein sekt bier foto fotos bild bilder zelt ipad ski
  id key keys book books pen pens hat cap bag bags box lunchbox cup ball mat tent toy toys form forms referral wine beer cake salad bread fruit water mask masks cash`;
const listed = (text) => text.trim().split(/\s+/).join('|');
const THING = new RegExp(`(?:${Object.entries(THINGS).map(([ending, list]) => `(?:${listed(list)})(?:${ending})?`).join('|')}|^(?:${listed(ALONE)}))$`);
// "Geschenk für die Kinder": what counts stands in front.
const WHAT_FOR = /\s+(?:für|for|mit|with|von|of|aus|from|ohne|without|zum|zur)\s|\s*\(/i;
// "Zeige die Karte"
const ARTICLE_INSIDE = /\S\s+(?:der|die|das|den|dem|ein|eine|einen|the|a|an)\s/i;

const isThing = (thing) => {
  const found = words(thing);
  const [front] = thing.split(WHAT_FOR);
  const what = words(front).at(-1) ?? '';
  return found.length <= MOST_WORDS && THING.test(what) && !ARTICLE_INSIDE.test(front) && !NOT_AT_THE_START.has(found[0])
    && !found.some((word) => NOT_IN_A_LIST.has(word)) && !/[.:!?…](?:\s|$)|\d[:.]\d{2}|\d{5,}|\/\/|[@{}]/.test(thing);
};

// Whether a text is a short list of things to take along. Every part has to end with a known thing. In doubt it is no list: that
// is seen in the admin, but an instruction on the mirror is seen by everybody.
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
