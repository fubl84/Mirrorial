// "bis 18:12 Uhr", "bis Mitternacht", "bis morgen um 20:00 Uhr"
const endOf = ({ time, isMidnight, isTomorrow }) => (isMidnight && 'Mitternacht') || `${isTomorrow ? 'morgen um ' : ''}${time} Uhr`;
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
  write: {
    title: 'Auf den Spiegel schreiben',
    label: 'Dein Zettel',
    example: 'Schreib etwas Nettes',
    count: (letters, most) => `${letters} von ${most}`,
    signs: { '♥': 'Herz', '☺': 'Lächeln', '☀': 'Sonne', '★': 'Stern', '☕': 'Kaffee' },
    addSign: (name) => `Einfügen: ${name}`,
    from: 'Von',
    nobody: 'Ohne Namen',
    noName: (name) => `Auf dem Zettel steht kein Name, denn der Name ${name} darf nicht auf dem Spiegel stehen.`,
    howLong: 'Wie lange',
    lasts: { half_hour: '30 Min.', two_hours: '2 Std.', today: 'Heute', tomorrow: 'Auch morgen' },
    until: (end) => `Auf dem Spiegel bis ${endOf(end)}.`,
    noTime: 'Der Spiegel weiß noch nicht, wie spät es ist. Der Zettel ist sofort da, und seine Zeit beginnt, sobald er es weiß.',
    writesItself: 'Schreibt sich von selbst',
    writesItselfHelp: 'Buchstabe für Buchstabe, einmal, in höchstens 3 Sekunden.',
    still: 'Der Zettel steht sofort da',
    stillHelp: 'Er kann sich auch Buchstabe für Buchstabe von selbst schreiben. Dafür braucht es die Animationen, und die sind aus.',
    animations: 'Animationen',
    send: 'Auf den Spiegel schreiben',
    sending: 'Einen Moment',
    sent: (end) => `Dein Zettel ist auf dem Spiegel${end ? `, bis ${endOf(end)}` : ''}.`,
    waits: 'Dein Zettel ist aufgehoben. Er ist zu sehen, sobald die Zettel einen Platz auf dem Spiegel haben.',
    empty: 'Schreib zuerst etwas.',
    staysHere: 'Dein Text bleibt hier stehen.',
    now: 'Jetzt auf dem Spiegel',
    waiting: 'Wartet auf einen Platz',
    // "Ben, 06:48 Uhr. Bis Mitternacht."
    line: (name, sent, end) => [
      [name, sent && `${(sent.isYesterday && (name ? 'gestern um ' : 'Gestern um ')) || ''}${sent.time} Uhr`].filter(Boolean).join(', '), end && `Bis ${endOf(end)}`,
    ].filter(Boolean).map((part) => `${part}.`).join(' '),
    takeAway: 'Wegnehmen',
    takeAwayIt: (text) => `Wegnehmen: ${text}`,
    isAway: 'Der Zettel ist nicht mehr auf dem Spiegel.',
    codes: { too_many_notes: 'Es sind schon zu viele Zettel da. Nimm zuerst einen weg.', no_such_person: 'Diese Person gehört nicht mehr zum Haushalt. Wähle eine andere.' },
    place: {
      title: 'Die Zettel haben noch keinen Platz auf dem Spiegel',
      free: 'Vorher kann niemand einen Zettel lesen. Platz ist da, und ohne Zettel ist dort nichts zu sehen.',
      closer: 'Vorher kann niemand einen Zettel lesen. Der Spiegel ist ziemlich voll, darum würden die anderen Tiles enger zusammenrücken. Du siehst es, bevor du speicherst.',
      turns: 'Vorher kann niemand einen Zettel lesen. Der Spiegel ist voll, aber ein Zettel kann sich mit deinen Slides abwechseln.',
      full: 'Der Spiegel ist voll. Mach ein Tile kleiner oder nimm eines weg, dann ist Platz für die Zettel. Oder lass sie sich mit einem anderen Tile abwechseln, in den Slides.',
      choose: 'Platz wählen',
      addToSlides: 'Zu den Slides',
      toMirror: 'Zum Spiegel',
      isChosen: 'Der Platz für die Zettel ist noch nicht gespeichert',
      isChosenText: 'Speichere ihn, dann sind die Zettel auf dem Spiegel.',
    },
  },
  parts: {
    title: 'Auf dem Spiegel',
    none: 'Auf dem Spiegel ist noch nichts.',
    choose: 'Tiles auswählen',
    clock: (hours, hasSeconds) => `${hours} Stunden${hasSeconds ? ' mit Sekunden' : ''}, Datum und Woche`,
    brief: (count, time) => (count ? `${count === 1 ? '1 Zeile' : `${count} Zeilen`}, Stand ${time}` : 'Gerade nichts'),
    notes: (count) => (count === 0 && 'Gerade kein Zettel') || (count === 1 ? '1 Zettel' : `${count} Zettel`),
    calendars,
  },
};
