const calendars = (count) => (count === 0 && 'noch kein Kalender') || (count === 1 ? '1 Kalender' : `${count} Kalender`);
// "Gestern, 19:20" mitten in einem Satz: "gestern um 19:20 Uhr", "am Montag um 17:11 Uhr", "am 4. Mai um 09:05 Uhr".
const inside = (when) => {
  const [day, time] = when.split(', ');
  return `${/^(Heute|Gestern)$/.test(day) ? day.toLowerCase() : `am ${day}`} um ${time} Uhr`;
};

// "seit gestern", "seit Montag", "seit dem 4. Mai". Nur heute zählt die Uhrzeit.
const since = (when) => {
  const [day, time] = when.split(', ');
  if (day === 'Heute') return ` seit ${time} Uhr`;
  return ` seit ${/^\d/.test(day) ? 'dem ' : ''}${day === 'Gestern' ? 'gestern' : day}`;
};

export default {
  title: 'Start',
  sub: 'Dein Spiegel auf einen Blick.',
  settings: {},

  picture: {
    title: 'So sieht dein Spiegel gerade aus',
    // Das Bild an der Wand steht still, dieses hier nicht.
    titleStill: 'So sollte dein Spiegel gerade aussehen',
    still: 'An der Wand ist noch ein älteres Bild zu sehen.',
    live: (time) => `Live, ${time} Uhr`,
    // Der Spiegel antwortet nicht. Das Bild ist dann grau.
    titleOld: 'So sah dein Spiegel zuletzt aus',
    old: (time) => `Stand von ${time} Uhr`,
    change: 'Ändern',
  },
  look: {
    title: 'Bitte ansehen',
    asking: 'Einen Moment',
    none: 'Es gibt nichts zu tun. Alles funktioniert.',
    nothingToDo: 'Du musst nichts tun.',
    unknown: 'Was du dir ansehen solltest, steht hier, sobald der Spiegel wieder antwortet.',
    uncertain: 'Der Spiegel konnte gerade nicht alles prüfen. Er versucht es von selbst noch einmal.',
    silent: (names) => `Von ${names} kommt gerade keine Antwort. Der Spiegel fragt von selbst wieder.`,
    googleOut: {
      title: 'Google hat den Spiegel abgemeldet',
      text: (count, when) => `${count ? calendars(count) : 'Deine Kalender'} ${count === 1 ? 'wurde' : 'wurden'}${when ? since(when) : ''} nicht gelesen.`,
      button: 'Neu anmelden',
    },
    googleAway: { title: 'Google ist nicht verbunden', text: (count) => `${calendars(count)} ${count === 1 ? 'wartet' : 'warten'} darauf.`, button: 'Google verbinden' },
    refused: { title: (name) => `${name} nimmt den Schlüssel nicht an`, text: 'Mit einem neuen Schlüssel geht es weiter.', button: 'Neuer Schlüssel' },
    wrongAddress: { title: (name) => `${name} ist unter der Adresse nicht zu finden`, text: 'Dort antwortet etwas anderes oder gar nichts.', button: 'Adresse prüfen' },
    noModel: { title: (name) => `${name} hat das gewählte Modell nicht`, text: 'Wahrscheinlich wurde es abgeschafft. Mit einem anderen geht es weiter.', button: 'Modell wählen' },
    atHome: { title: (name) => `${name} antwortet nicht`, text: 'Es läuft bei euch zu Hause. Ist es an?', button: 'Ansehen' },
    usedUp: { title: (name) => `${name} antwortet nicht mehr`, text: 'Wahrscheinlich ist das Guthaben aufgebraucht. Schau in deinem Konto dort nach.', button: 'Ansehen' },
    unread: {
      title: (name) => `Der Spiegel kann ${name} nicht lesen`,
      together: (count) => `Der Spiegel kann ${count} Kalender nicht lesen`,
      text: (why, when) => `${why}. ${when ? `Zuletzt gelesen: ${inside(when)}.` : 'Er wurde noch nie gelesen.'}`,
      button: 'Ansehen',
    },
    noLink: {
      title: (count) => (count === 1 ? 'Der Link eines Kalenders fehlt' : `Die Links von ${count} Kalendern fehlen`),
      text: (names) => `${names}. Zur Sicherheit steht ein Link nur in einer Sicherungsdatei mit Schlüsseln.`,
      button: 'Eintragen',
    },
    noKey: {
      title: (names, count) => (count === 1 ? `Der Schlüssel für ${names} fehlt` : `${count} Schlüssel fehlen`),
      text: (names, count) => (count === 1 ? 'Bis dahin kommt der Spiegel ohne ihn aus.' : `Für ${names}. Bis dahin kommt der Spiegel ohne sie aus.`),
      button: 'Eintragen',
    },
    berlin: { title: 'Das Wetter ist vielleicht das von Berlin', text: (place) => `Der Ort heißt ${place}, aber der Spiegel schaut nach Berlin.`, button: 'Ort wählen' },
    whose: {
      title: (count) => (count === 1 ? 'Wem gehört dieser Kalender?' : `Wem gehören diese ${count} Kalender?`),
      text: (names) => `${names}. Dann kann der Spiegel sagen, wer los muss.`,
      button: 'Zuordnen',
    },
    questions: { title: (count) => (count === 1 ? '1 Frage an dich' : `${count} Fragen an dich`), text: 'Deine Antworten machen den Tagesüberblick besser.', button: 'Antworten' },
    update: { title: (version) => `Version ${version} ist da`, text: 'Lies, was neu ist, und installiere sie, wenn es dir passt.', button: 'Ansehen' },
    damaged: {
      settings: {
        title: 'Die Einstellungen waren beschädigt',
        text: (when) => `Das war ${inside(when)}. Der Spiegel hat mit den zuletzt gespeicherten weitergemacht. Wahrscheinlich fehlt nichts.`,
        button: 'Ansehen',
      },
      keys: {
        title: 'Die Datei mit deinen Schlüsseln war beschädigt',
        text: (when) => `Das war ${inside(when)}. Darin standen auch Passwörter und Kalender-Links. Lade eine Sicherungsdatei mit Schlüsseln, oder gib sie neu ein.`,
        button: 'Datei laden',
      },
      hide: 'Verstanden',
    },
    pin: { title: 'Wählt eine PIN für die Familie', text: 'Dann braucht ein neues Handy nur die PIN, und niemand muss den langen Zugangscode heraussuchen.', button: 'PIN wählen' },
    people: { title: 'Wer wohnt hier?', text: 'Dann kann der Spiegel sagen, wessen Termin es ist.', button: 'Menschen eintragen' },
    calendar: { title: 'Welche Kalender habt ihr?', text: 'Dann zeigt der Spiegel, was ansteht.', button: 'Neuer Kalender' },
    language: { title: (name) => `Der Spiegel spricht ${name}`, text: 'Was an der Wand steht, hat eine eigene Sprache.', button: 'Sprache wählen' },
    place: { title: 'Wo wohnt ihr?', text: 'Gerade zeigt der Spiegel das Wetter von Berlin.', button: 'Ort wählen' },
  },
  parts: {
    title: 'Auf dem Spiegel',
    none: 'Auf dem Spiegel ist noch nichts.',
    choose: 'Tiles auswählen',
    clock: (hours, hasSeconds) => `${hours} Stunden${hasSeconds ? ' mit Sekunden' : ''}, Datum und Woche`,
    brief: (count, time) => (count ? `${count === 1 ? '1 Zeile' : `${count} Zeilen`}, Stand ${time}` : 'Gerade nichts'),
    calendars,
  },
};
