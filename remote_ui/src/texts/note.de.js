// Wer einen Zettel schreibt, liest diese Wörter: zu Hause auf der Startseite und unterwegs auf dem Handy (phone/).

// "bis 18:12 Uhr", "bis Mitternacht", "bis morgen um 20:00 Uhr"
export const endOf = ({ time, isMidnight, isTomorrow }) => (isMidnight && 'Mitternacht') || `${isTomorrow ? 'morgen um ' : ''}${time} Uhr`;

export default {
  label: 'Dein Zettel',
  example: 'Schreib etwas Nettes',
  count: (letters, most) => `${letters} von ${most}`,
  signs: { '♥': 'Herz', '☺': 'Lächeln', '☀': 'Sonne', '★': 'Stern', '☕': 'Kaffee' },
  addSign: (name) => `Einfügen: ${name}`,
  howLong: 'Wie lange',
  lasts: { half_hour: '30 Min.', two_hours: '2 Std.', today: 'Heute', tomorrow: 'Auch morgen' },
  until: (end) => `Auf dem Spiegel bis ${endOf(end)}.`,
  writesItself: 'Schreibt sich von selbst',
  writesItselfHelp: 'Buchstabe für Buchstabe, einmal, in höchstens 3 Sekunden.',
  sending: 'Einen Moment',
  empty: 'Schreib zuerst etwas.',
  staysHere: 'Dein Text bleibt hier stehen.',
  takeAway: 'Wegnehmen',
  takeAwayIt: (text) => `Wegnehmen: ${text}`,
  isAway: 'Der Zettel ist nicht mehr auf dem Spiegel.',
};
