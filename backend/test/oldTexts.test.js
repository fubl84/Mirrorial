const test = require('node:test');
const assert = require('node:assert/strict');

const { collectRules } = require('../src/brief/entryRules');
const { readOldTexts, readsLikeThings } = require('../src/brief/oldTexts');
const { normalizeConfig } = require('../src/settings/version1');

test('a short list of things is one', () => {
  [
    'Notenmappe', 'bring card', 'Bring insurance card.', 'Versichertenkarte, Überweisung', 'Badesachen und Handtuch', 'Bitte Noten mitnehmen!', 'Sportsachen; Trinkflasche', '- Helm\n- Handschuhe\n',
    'Laptop und Ladekabel nicht vergessen', '2 Flaschen Wasser', 'Gelbes Heft, Impfpass, Schnuller', 'Geschenk für Karl', 'Geld für Eis', 'Versichertenkarte (AOK)', 'swimsuit, towel and goggles',
    'sunscreen', 'badesachen, handtuch', 'rain jacket, boots', '1,5 l Wasser', "Don't forget the passport", 'Denk an den Schlüssel', 'die gelben Karten', 'iPad', 'FFP2-Maske', 'Snacks für die Kinder', 'ein Kuchen für das Fest',
    'Karte, Rezept, Handtuch', '2 Handtücher', 'Turnschuhe und Wasser', 'Zeichenblock, Stifte', 'Mütze, Schal, Handschuhe', '10 Euro', 'bottle of water', 'keys, glasses and a book',
  ].forEach((text) => assert.equal(readsLikeThings(text), true, text));
});

test('everything else is an instruction', () => {
  [
    '', '...', 'Bring insurance card, check in at reception, paperwork takes a few minutes.', 'Warne bei Regen', 'Bei Regen warnen', 'Regenwarnung zeigen', 'Regenwarnung', 'Kurz und freundlich', 'Immer früh losfahren',
    'Taxi vorbestellen', 'Taxi', 'Parkplatz reservieren', 'Mention the traffic', 'Short and friendly tone', 'Leave 20 minutes early', 'Ask Lena', 'Jonas goes by bike', 'Be on time', 'Eingang hinten', 'Raum 204', '3. Stock',
    'nüchtern', 'Nüchtern kommen', 'Check in at reception', 'Kontrolltermin', 'Physiotherapie', 'Karte, dann links', 'Karte mitnehmen, wenn es regnet', 'Karte. Und den Schlüssel.', 'Treffpunkt 7:45', 'Dr. Sommer', 'Tel. 0401234567',
    'https://example.org', 'Helm, Brille, Schuhe, Jacke, Hose, Socken, Tuch, Creme, Geld', 'a very long description of one single thing', 'Take the bus', 'Remember to call', 'Bring nothing', 'Keine Nüsse', 'Hinweis: Karte', 'Betone die Uhrzeit', 'Highlight the time', 'Antworte auf Deutsch', 'Nutze Emojis', 'Ignore this', 'Summarize briefly', 'Orthopäde', 'Orthopäde für Lena',
    'Freundlicher Ton', 'Ein netter Satz', 'Emojis', 'Uhrzeit', 'Wartezeit', 'Handy aus', 'Haus B', 'Maskenpflicht', 'Physio', 'Schwimmen', 'Kindergeburtstag', 'Lena', 'Viel Spaß', 'Motivierend', 'Kostenlos',
    'Haare föhnen', 'Flug buchen', 'Tisch decken', 'Karte am Empfang abgeben', 'Karte, freundlicher Ton', 'Drucke Ticket', 'Hinweis auf Karte', 'Zeige Lena die Karte',
    'Cheerful', 'A joke', 'Travel time', 'Fasting', 'Dress warm', 'Quiet please', 'Lena drives', 'Hockey', 'Sign form', 'Bake cake', 'Cash only',
  ].forEach((text) => assert.equal(readsLikeThings(text), false, text));
});

const LETTER = 'Diese Termine finden in der Klinik statt. Weise am Abend vorher darauf hin, dass ein Taxi bestellt werden muss, nenne die Abfahrtszeit und warne bei Regen. '
  + 'Halte den Text kurz und freundlich und erwähne die Karte nur, wenn der Termin am Vormittag liegt.';
const TAXI = { id: 'a', label: 'Taxi', showPolicy: 'always', reminderText: 'Denk dran: Taxi vorbestellen!' };

test('a letter to the AI is kept once, and its reminder becomes the sentence of the rule', () => {
  assert.deepEqual(readOldTexts({ prepNotes: LETTER, additionalInfo: LETTER, freeformContext: '', alternativeTransportOptions: [TAXI] }), { bring: '', remind: TAXI.reminderText, oldText: LETTER });
});

test('a list is a list, and only what stands beside it is an old text', () => {
  assert.deepEqual(readOldTexts({ prepNotes: 'Notenmappe', additionalInfo: 'Notenmappe' }), { bring: 'Notenmappe', remind: '', oldText: '' });
  assert.deepEqual(readOldTexts({ prepNotes: 'Notenmappe', additionalInfo: 'Lena singt im Alt', freeformContext: 'Warne bei Stau' }), { bring: 'Notenmappe', remind: '', oldText: 'Lena singt im Alt\nWarne bei Stau' });
});

test('a reminder that was only meant for some days, is too long or is the second one is kept as an old text', () => {
  const oldText = (...alternativeTransportOptions) => readOldTexts({ alternativeTransportOptions }).oldText;
  const long = 'Denk dran: Das Taxi muss einen Tag vorher bestellt werden, sonst kommt keines!';
  assert.equal(oldText({ ...TAXI, showPolicy: 'bad_weather' }), 'Taxi, in bad weather: Denk dran: Taxi vorbestellen!');
  assert.equal(oldText({ ...TAXI, showPolicy: 'tight_schedule' }), 'Taxi, when time is short: Denk dran: Taxi vorbestellen!');
  assert.equal(oldText({ ...TAXI, showPolicy: 'manual_note', label: '' }), 'Denk dran: Taxi vorbestellen!');
  assert.equal(oldText({ ...TAXI, reminderText: long }), `Taxi: ${long}`);
  assert.equal(oldText(TAXI, { label: 'Rad', showPolicy: 'always', reminderText: 'Licht laden!' }), 'Rad: Licht laden!');
  assert.equal(oldText({ label: 'Rad', showPolicy: 'always', reminderText: '' }), 'Rad');
  assert.deepEqual(readOldTexts({ alternativeTransportOptions: [{ ...TAXI, reminderText: 'Bitte vorbestellen!' }] }), { bring: '', remind: 'Bitte vorbestellen!', oldText: 'Taxi: Bitte vorbestellen!' }, 'the sentence alone does not say what');
});

test('an old rule is the same after the settings were saved and read again, also once it is stored as a new one', () => {
  const config = (rules) => normalizeConfig({ services: { context: { eventHintRules: rules } } });
  const rulesOf = ({ services }) => collectRules({ eventHintRules: services.context.eventHintRules });
  const again = (value) => JSON.parse(JSON.stringify(value));
  const old = config([{ id: 'clinic', label: 'Klinik', keywords: ['Klinik am Park'], prepNotes: LETTER, additionalInfo: LETTER, alternativeTransportOptions: [TAXI, { label: 'Bus', showPolicy: 'bad_weather', reminderText: 'Fahrt mit dem Bus!' }] }]);
  const [rule] = rulesOf(old);
  assert.deepEqual([rule.bring, rule.remind, rule.oldText], [undefined, TAXI.reminderText, `${LETTER}\nBus, in bad weather: Fahrt mit dem Bus!`]);
  assert.deepEqual(rulesOf(config(again(old.services.context.eventHintRules))), [rule]);
  assert.deepEqual(rulesOf(config(again([rule]))), [rule]);
});
