const test = require('node:test');
const assert = require('node:assert/strict');

const { createMask, isReadable } = require('../src/brief/privacy');

// What of an entry leaves the house for the reader model.

const members = [
  { name: 'Jonas Bergmann', nickname: 'Joni, Papa' }, { name: 'Lena Bergmann' }, { name: 'Mia Bergmann' }, { name: 'Ben Bergmann' }, { name: 'Jürgen' },
];
const sent = (title, calendarTexts) => createMask(members, calendarTexts)({ title }).title.text;
const check = (cases) => Object.entries(cases).forEach(([title, expected]) => assert.equal(sent(title), expected, title));

test('nothing of a work calendar, and nothing of a calendar that belongs to nobody of the family', () => {
  assert.deepEqual(['person', 'shared', 'info', 'ignore'].map((role) => isReadable({ role, work: false })), [true, true, false, false]);
  assert.deepEqual(['person', 'shared'].map((role) => isReadable({ role, work: true })), [false, false]);
});

test('members are written as M1, M2 and so on, however their name is written', () => {
  check({
    'Zahnarzt Mia': 'Zahnarzt M3',
    'lena, BEN und Mia': 'M2, M4 und M3',
    'Lenas Geburtstag': 'M2s Geburtstag',
    'Mia’s party': 'M3’s party',
    'JÜRGEN kommt': 'M5 kommt',
    'Juergen kommt': 'M5 kommt',
    'Ju\u0308rgen kommt': 'M5 kommt', // the dots as a letter of their own
    'Joni und Papa': 'M1 und M1',
    'Jonas Bergmann': 'M1',
    'Bergmann, Jonas': 'M1',
    'Frau Lena Bergmann': 'Frau M2',
    'Bergmann Umzug': 'P1 Umzug', // anybody of them
  });
  const strict = createMask([{ name: 'Anna-Lena von Groß' }]);
  assert.deepEqual(['Anna-Lena von Groß', 'anna gross', 'GROSS', 'Fahrt von Kiel'].map((title) => strict({ title }).title.text), ['M1', 'M1', 'P1', 'Fahrt von Kiel']);
});

test('a name inside a longer word is a name as well', () => {
  check({
    'Lena-Party': 'M2-Party',
    Lenageburtstag: 'M2geburtstag',
    PartyLena: 'PartyM2',
    Geburtstagslena: 'GeburtstagsM2',
    Miaballett: 'M3ballett',
    Mia2015: 'M3',
    mia_ben: 'M3_M4',
    Bergmannfeier: 'P1feier',
    'Bergmannstraße 3': 'P1straße 3',
  });
});

test('a name stays hidden when a part of it looks like a code, or two names run into each other', () => {
  check({ 'Reservierung JONAS BERGMANN': 'Reservierung M1', BenMia: 'M4M3' });
});

test('no spelling of a name gets through', () => {
  const people = ['Lena', 'Mia', 'Ben', 'Jürgen', 'Käthe', 'Christina', 'Danny', 'Maxim', 'Łukasz', 'Søren', 'Bergmann', 'Groß', 'Yılmaz', 'Kaiser', 'Rosendahl'];
  const marks = /[\u0300-\u036f]/g;
  const spellings = [
    (name) => name, (name) => name.toUpperCase(), (name) => name.toLowerCase(), (name) => name.normalize('NFD'), (name) => name.normalize('NFD').replace(marks, ''),
    (name) => name.replace(/[äöü]/g, (letter) => `${letter.normalize('NFD')[0]}e`).replace('ß', 'ss'), (name) => name.replace(/ø/g, 'oe').replace(/Ł/g, 'L').replace(/ı/g, 'i'),
  ];
  const places = [
    (name) => `Zahnarzt ${name}`, (name) => `${name}s Fest`, (name) => `${name}'s party`, (name) => `${name}geburtstag`, (name) => `${name}Geburtstag`, (name) => `${name}s-Party`, (name) => `Geburtstag${name}`, (name) => `Geburtstags${name.toLowerCase()}`,
    (name) => `GEBURTSTAG${name}`, (name) => `(${name})`, (name) => `Fest_${name}_2026`, (name) => `Ende.${name}: Kuchen`, (name) => `🎂${name}🎂`, (name) => `Code ${name}`, (name) => `#${name}2015`, (name) => `${name}@web.example`,
    (name) => `<b>${name[0]}</b>${name.slice(1)}`, (name) => `${name.slice(0, 2)}\u00ad${name.slice(2)}`, (name) => `${name.slice(0, 2)}\u200b${name.slice(2)}`,
    (name) => name.replace(/[^\0-\x7f]/g, (letter) => `&#${letter.codePointAt(0)};`), (name) => name.replace(/([äöü])/g, (letter) => `&${letter.normalize('NFD')[0]}uml;`),
  ];
  const plain = (text) => text.toLowerCase().normalize('NFD').replace(marks, '').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ı/g, 'i').replace(/([aou])e/g, '$1');
  people.forEach((name) => {
    const mask = createMask([{ name: 'Karla' }, { name }]);
    spellings.forEach((spell) => places.forEach((put) => {
      const text = put(spell(name));
      const { text: left } = mask({ title: text }).title;
      assert.ok(!plain(left).includes(plain(name)), `${name}: ${text} -> ${left}`);
    }));
  });
});

test('markup hides no name, no phone number and no address', () => {
  check({
    'Frau&nbsp;Kaiser': 'Frau P2',
    '<b>Frau</b> <i>Kaiser</i>': 'Frau P2',
    '0171-<b>123</b>-45-67': '',
    'jonas<wbr>.b@web.example': '',
    '&Auml;pfel &amp; Birnen': 'Äpfel & Birnen',
  });
  assert.equal(createMask(members)({ title: 'Bitte <b>&Auml;pfel</b> mitbringen' }).title.original(6, 11), 'Äpfel', 'what goes to the mirror has no markup');
});

test('a word that only begins like a name stays', () => {
  check({ 'Samstag Benzin und Tomaten': 'Samstag Benzin und Tomaten', Miami: 'Miami', 'Gute Aufgaben': 'Gute Aufgaben', 'Flöte üben, Haus abschreiben': 'Flöte üben, Haus abschreiben' });
});

test('names with a form of address become P1, P2 and so on', () => {
  check({
    'Frau Kaiser': 'Frau P2',
    'frau kaiser putzt': 'frau P2',
    'FRAU KAISER': 'FRAU P2',
    'Fr. Kaiser': 'Fr. P2',
    'Frau Dr. med. Anna Kaiser-Vogt': 'Frau Dr. med. P2',
    'Frau A. Winter': 'Frau P2',
    'Herr von Berg 14 Uhr': 'Herr von P2 14 Uhr',
    'Herrn und Frau Sommer': 'Herrn und Frau P2',
    'Prof. Winter und Dr. Vogt': 'Prof. P2 und Dr. P3',
    "Mr O'Brien visits": 'Mr P2 visits',
    'Mrs. Smith and Miss Jones': 'Mrs. P2 and Miss P3',
    'Familie Wolf Brunch': 'Familie P2',
    'Frau Jonas': 'Frau P2', // somebody else who is called like a member
    'Frau Kaiser kommt, Kaiser hat den Schlüssel': 'Frau P2 kommt, P2 hat den Schlüssel',
    'Fr. 13.3. Schwimmen': 'Fr. 13.3. Schwimmen',
    'Familie grillt': 'Familie grillt',
    'Frau Anna Maria Kaiser': 'Frau P2',
    'Frau „Kaiser“ (neu)': 'Frau „P2“ (neu)',
    'Fam Kaiser': 'Fam P2',
    'Dipl.-Psych. Kaiser': 'Dipl.-Psych. P2',
    'Familien Kaiser und Winter': 'Familien P2 und P3',
    'Karten für meine Frau. Bitte abholen': 'Karten für meine Frau. Bitte abholen',
    'Meine Frau, Kuchen': 'Meine Frau, Kuchen',
  });
});

test('a form of address in one entry gives the name away in the others', () => {
  assert.equal(sent('Kaiser Schlüssel geben', ['Putzen Frau Kaiser']), 'P2 Schlüssel geben');
  assert.equal(sent('Kaisers Schlüssel', ['Putzen Frau Kaiser']), 'P2s Schlüssel');
  assert.equal(sent('Baumgarten Schlüssel', ['Putzen Frau Baumgarten']), 'P2 Schlüssel');
  assert.equal(sent('Bitte Frühstück mitbringen', ['Familie Frühstück']), 'Bitte Frühstück mitbringen');
  assert.equal(sent('Kaiser Schlüssel geben'), 'Kaiser Schlüssel geben', 'without it nobody can tell');
});

test('links, mailboxes, phone numbers, codes and long numbers are cut out', () => {
  check({
    'Link https://zoom.example/j/123?pwd=x hier': 'Link  hier',
    'meet.google.com/abc-defg-hij': '',
    'www.praxis-sommer.de': '',
    'jonas.bergmann@example.org': '',
    '<a href="https://x.example/abc">Hier</a><br>Kuchen': 'Hier\nKuchen',
    'Tel. 0171 1234567': 'Tel. ',
    'Tel.0171 12 34 56 78': 'Tel.',
    '+49 (0)40 123 456': '',
    '040.123.45.67': '',
    'Durchwahl 1234': 'Durchwahl ',
    'Bestätigungscode: QX7RT2': 'Bestätigungscode: ',
    'Reservierung XKQZPT': 'Reservierung ',
    'Booking ref ab12-cd34': 'Booking ref ',
    QX7RT2: '',
    'PIN 1234': 'PIN ',
    'Passwort: sommer': 'Passwort: ',
    '20354 Hamburg': ' Hamburg',
    'DE12 3456 7890 1234': 'DE',
    '0171\u00a0123\u00a045\u00a067': '',
    '0171\u2011123\u201145\u201167': '',
    '+49.171.123.45.67': '',
    'Anrufen: 12 34 56': 'Anrufen: ',
    'Telefonnummer: 4711': 'Telefonnummer: ',
    'kaiser (at) verein.example': '',
    'verein.hamburg:8443/a?token=abc': '',
    'verein.de?token=abc': '',
    'webcal://verein.example/privat': '',
    "https://verein.example/it's?token=abc": '',
    'Buchungscode: kxqzpt': 'Buchungscode: ',
    'Buchungscode (KXQZPT)': 'Buchungscode ()',
    'Flug Valencia KXQZPT': 'Flug Valencia ',
    'Schlüsselbox 2580': 'Schlüsselbox ',
    'Passwort für das WLAN: rotes haus, Kuchen': 'Passwort für das WLAN: , Kuchen',
  });
});

test('what looks a little like it stays: clock times, dates, a class, a restaurant', () => {
  ['17:30 - 18:00 Uhr', '17.30 - 18.00 Uhr', 'am 07.03.2026 um 7.45 Uhr', 'am 07.03.26 um 7.45 Uhr', '2026-03-07 um 7:45', 'Treffen @ Vereinsheim. Bitte Kuchen', 'Alarm 7:45', 'Klasse 3b', 'Reservierung Trattoria', 'Buchung ist bestätigt', 'einpacken.Bitte', 'U8 um 9'].forEach((text) => assert.equal(sent(text), text));
  check({ 'Tel. 0171 1234567 7:45 Uhr': 'Tel.  7:45 Uhr', '7:45 0171/12 34 567': '7:45 ' });
});

test('behind a part of what was sent are the words of the calendar', () => {
  const { text, original } = createMask(members)({ title: 'Bitte Lenas  Turnschuhe und Geschenk für Frau Kaiser, Code QX7RT2, mitbringen' }).title;
  const behind = (part) => original(text.indexOf(part), text.indexOf(part) + part.length);
  assert.equal(behind('M2s  Turnschuhe'), 'Lenas  Turnschuhe');
  assert.equal(behind('Turnschuhe'), 'Turnschuhe');
  assert.equal(behind('Geschenk für Frau P2'), 'Geschenk für Frau Kaiser');
  assert.equal(behind(text), null, 'the code was cut out in between');
  assert.equal(createMask(members)({ title: 'Schwimmen' }).title.original(0, 4), 'Schw');
});

test('a very long text does not stop the server', () => {
  const mask = createMask(members, ['Frau Kaiser']);
  const startedAt = performance.now();
  ['a', '1', 'a.', '-', '1 ', '<a', 'A1-', 'Frau ', 'Ben', 'a@', '1:', 'Code ', '&amp;', 'Frau Kaiser '].forEach((part) => mask({ title: part.repeat(40000 / part.length) }));
  assert.ok(performance.now() - startedAt < 20000);
});
