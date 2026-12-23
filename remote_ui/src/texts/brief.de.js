export default {
  title: 'Tagesüberblick',
  sub: 'Drei Zeilen, die sagen, was heute zählt.',
  settings: {
    lines: 'Höchstens so viele Zeilen',
    journeys: 'Reisen',
    bins: 'Müll und Abholen',
    calmEntries: 'Termine ohne Vorbereitung',
    nextEntry: 'Der nächste Termin an leeren Tagen',
    birthdays: 'Geburtstage',
    withoutWeekly: 'Wöchentliches weglassen',
    rules: 'Eure Regeln',
    useAi: 'KI nutzen',
    mayLeave: 'Was die KI bekommen darf',
  },
  choices: {
    lines: { 1: '1', 2: '2', 3: '3' },
    mayLeave: { off: 'Nichts', 'local-only': 'Nichts verlässt das Haus', 'cloud-redacted': 'Titel, aber keine Notizen und keine Orte', full: 'Alles, was im Termin steht' },
  },
  names: {},
};
