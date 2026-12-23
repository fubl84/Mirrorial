export default {
  title: 'System',
  sub: 'Language, screen, backup and power.',
  settings: {
    mirrorLanguage: 'Language of the mirror',
    timeFormat: 'Time',
    timeZone: 'Time zone',
    rotation: 'How the screen hangs',
    offInTheEvening: 'Switch off every evening',
    offAt: 'At',
  },
  short: { offAt: 'time to switch off' },
  choices: {
    mirrorLanguage: { de: 'Deutsch', en: 'English' },
    timeFormat: { '24h': '24 h', '12h': '12 h' },
    rotation: { 0: 'Sideways', 90: 'Turned right', 180: 'Upside down', 270: 'Turned left' },
  },
  names: {},
};
