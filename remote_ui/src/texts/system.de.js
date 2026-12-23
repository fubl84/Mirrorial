export default {
  title: 'System',
  sub: 'Sprache, Bildschirm, Sicherung und Strom.',
  settings: {
    mirrorLanguage: 'Sprache des Spiegels',
    timeFormat: 'Uhrzeit',
    timeZone: 'Zeitzone',
    rotation: 'So hängt der Bildschirm',
    offInTheEvening: 'Jeden Abend ausschalten',
    offAt: 'Um',
  },
  short: { offAt: 'Zeit zum Ausschalten', rotation: 'Drehung des Bildschirms' },
  choices: {
    mirrorLanguage: { de: 'Deutsch', en: 'English' },
    timeFormat: { '24h': '24 h', '12h': '12 h' },
    rotation: { 0: 'Quer', 90: 'Rechts gedreht', 180: 'Auf dem Kopf', 270: 'Links gedreht' },
  },
  names: {},
};
