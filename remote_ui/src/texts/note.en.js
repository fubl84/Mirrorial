// Who writes a note reads these words: at home on the start page, and outside on the phone (phone/).

// "until 18:12", "until midnight", "until tomorrow at 20:00"
export const endOf = ({ time, isMidnight, isTomorrow }) => (isMidnight && 'midnight') || (isTomorrow ? `tomorrow at ${time}` : time);

export default {
  label: 'Your note',
  example: 'Write something nice',
  count: (letters, most) => `${letters} of ${most}`,
  signs: { '♥': 'Heart', '☺': 'Smile', '☀': 'Sun', '★': 'Star', '☕': 'Coffee' },
  addSign: (name) => `Add: ${name}`,
  howLong: 'How long',
  lasts: { half_hour: '30 min', two_hours: '2 hours', today: 'Today', tomorrow: 'Tomorrow too' },
  until: (end) => `On the mirror until ${endOf(end)}.`,
  writesItself: 'Writes itself',
  writesItselfHelp: 'Letter by letter, once, in at most 3 seconds.',
  sending: 'One moment',
  empty: 'Write something first.',
  staysHere: 'Your words stay here.',
  takeAway: 'Take away',
  takeAwayIt: (text) => `Take away: ${text}`,
  isAway: 'The note is no longer on the mirror.',
};
