// "until 18:12", "until midnight", "until tomorrow at 20:00"
const endOf = ({ time, isMidnight, isTomorrow }) => (isMidnight && 'midnight') || (isTomorrow ? `tomorrow at ${time}` : time);
const calendars = (count) => (count === 0 && 'no calendar yet') || (count === 1 ? '1 calendar' : `${count} calendars`);
// "Yesterday, 19:20" in the middle of a sentence: "yesterday at 19:20", "on Monday at 17:11", "on 4 May at 09:05".
const inside = (when) => {
  const [day, time] = when.split(', ');
  return `${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : `on ${day}`} at ${time}`;
};

// "since yesterday", "since Monday", "since 4 May". Only today the hour matters.
const since = (when) => {
  const [day, time] = when.split(', ');
  return ` since ${(day === 'Today' && time) || (day === 'Yesterday' ? 'yesterday' : day)}`;
};

export default {
  title: 'Home',
  sub: 'Your mirror at a glance.',
  settings: {},

  picture: {
    title: 'This is how your mirror looks now',
    // The picture on the wall is frozen, this one is not.
    titleStill: 'This is how your mirror should look now',
    still: 'The wall still shows an older picture.',
    live: (time) => `Live picture, ${time}`,
    // The mirror does not answer. The picture is grey then.
    titleOld: 'This is how your mirror looked last',
    old: (time) => `As it was at ${time}`,
    change: 'Change',
  },
  // What a person can do something about. Each has a title, a sentence and one button.
  look: {
    title: 'Needs your attention',
    asking: 'One moment',
    none: 'There is nothing to do. Everything works.',
    nothingToDo: 'You do not have to do anything.',
    unknown: 'What needs your attention is shown here as soon as the mirror answers again.',
    uncertain: 'The mirror could not check everything just now. It tries again by itself.',
    silent: (names) => `There is no answer from ${names} at the moment. The mirror keeps trying by itself.`,
    googleOut: {
      title: 'Google has signed the mirror out',
      text: (count, when) => `${count ? calendars(count) : 'Your calendars'} ${count === 1 ? 'has' : 'have'} not been read${when ? since(when) : ''}.`,
      button: 'Sign in again',
    },
    googleAway: { title: 'Google is not connected', text: (count) => `${calendars(count)} ${count === 1 ? 'is' : 'are'} waiting for it.`, button: 'Connect Google' },
    refused: { title: (name) => `${name} refuses the key`, text: 'Enter a new one and it works again.', button: 'Enter a new key' },
    wrongAddress: { title: (name) => `${name} cannot be found at its address`, text: 'Something else answers there, or nothing at all.', button: 'Check the address' },
    noModel: { title: (name) => `${name} does not have the chosen model`, text: 'It has probably been withdrawn. Choose another one and it works again.', button: 'Choose a model' },
    atHome: { title: (name) => `${name} does not answer`, text: 'It runs in your home. Is it switched on?', button: 'Look at it' },
    usedUp: { title: (name) => `${name} has stopped answering`, text: 'Your credit there is probably used up. Look in your account.', button: 'Look at it' },
    unread: {
      title: (name) => `The mirror cannot read ${name}`,
      together: (count) => `The mirror cannot read ${count} calendars`,
      text: (why, when) => `${why}. ${when ? `It was last read ${inside(when)}.` : 'It has never been read.'}`,
      button: 'Look at it',
    },
    noLink: {
      title: (count) => (count === 1 ? 'The link of a calendar is missing' : `The links of ${count} calendars are missing`),
      text: (names) => `${names}. To be safe, a link is only in a backup file with keys.`,
      button: 'Enter it',
    },
    noKey: {
      title: (names, count) => (count === 1 ? `The key for ${names} is missing` : `${count} keys are missing`),
      text: (names, count) => (count === 1 ? 'Until then the mirror does without it.' : `For ${names}. Until then the mirror does without them.`),
      button: 'Enter it',
    },
    berlin: { title: 'The weather may be for Berlin', text: (place) => `The place is called ${place}, but the mirror shows the weather for Berlin.`, button: 'Choose the place' },
    whose: {
      title: (count) => (count === 1 ? 'Whose calendar is this?' : `Whose are these ${count} calendars?`),
      text: (names) => `${names}. Then the mirror can say who has to go.`,
      button: 'Choose who',
    },
    questions: { title: (count) => (count === 1 ? '1 question for you' : `${count} questions for you`), text: 'Your answers make the daily brief better.', button: 'Answer' },
    update: { title: (version) => `Version ${version} is there`, text: 'Read what is new, and install it when it suits you.', button: 'Look at it' },
    damaged: {
      settings: {
        title: 'The settings were damaged',
        text: (when) => `That was ${inside(when)}. The mirror carried on with the ones it had saved last. Probably nothing is missing.`,
        button: 'Look at it',
      },
      keys: {
        title: 'The file with your keys was damaged',
        text: (when) => `That was ${inside(when)}. Passwords and calendar links were in it too. Load a backup file with keys, or enter them again.`,
        button: 'Load a file',
      },
      hide: 'Got it',
    },
    pin: { title: 'Choose a PIN for your family', text: 'Then a new phone needs only the PIN, and nobody has to look up the long access code.', button: 'Choose a PIN' },
    // What a new household does first.
    people: { title: 'Who lives here?', text: 'Then the mirror can say whose event it is.', button: 'Add people' },
    calendar: { title: 'Which calendars do you have?', text: 'Then the mirror shows what comes next.', button: 'Add a calendar' },
    language: { title: (name) => `The mirror speaks ${name}`, text: 'What is on the wall has a language of its own.', button: 'Choose the language' },
    place: { title: 'Where do you live?', text: 'Right now the mirror shows the weather for Berlin.', button: 'Choose the place' },
  },
  // A note for the family. `end` is { time, isMidnight, isTomorrow }.
  write: {
    title: 'Write on the mirror',
    label: 'Your note',
    example: 'Write something nice',
    count: (letters, most) => `${letters} of ${most}`,
    signs: { '♥': 'Heart', '☺': 'Smile', '☀': 'Sun', '★': 'Star', '☕': 'Coffee' },
    addSign: (name) => `Add: ${name}`,
    from: 'From',
    nobody: 'Without a name',
    noName: (name) => `The note has no name on it, because the name ${name} may not be on the mirror.`,
    howLong: 'How long',
    lasts: { half_hour: '30 min', two_hours: '2 hours', today: 'Today', tomorrow: 'Tomorrow too' },
    until: (end) => `On the mirror until ${endOf(end)}.`,
    noTime: 'The mirror does not know the time yet. The note is there at once, and its time begins as soon as it does.',
    writesItself: 'Writes itself',
    writesItselfHelp: 'Letter by letter, once, in at most 3 seconds.',
    still: 'The note stands there at once',
    stillHelp: 'It can also write itself, letter by letter. That needs the animations, and they are off.',
    animations: 'Animations',
    send: 'Put it on the mirror',
    sending: 'One moment',
    sent: (end) => `Your note is on the mirror${end ? ` until ${endOf(end)}` : ''}.`,
    waits: 'Your note is kept. It is seen as soon as the notes have a place on the mirror.',
    empty: 'Write something first.',
    staysHere: 'Your words stay here.',
    now: 'On the mirror now',
    waiting: 'Waiting for a place',
    // "Ben, 06:48. Until midnight."
    //   sent, end  null while the mirror does not know the time
    line: (name, sent, end) => [
      [name, sent && `${(sent.isYesterday && (name ? 'yesterday at ' : 'Yesterday at ')) || ''}${sent.time}`].filter(Boolean).join(', '), end && `Until ${endOf(end)}`,
    ].filter(Boolean).map((part) => `${part}.`).join(' '),
    takeAway: 'Take away',
    takeAwayIt: (text) => `Take away: ${text}`,
    isAway: 'The note is no longer on the mirror.',
    codes: { too_many_notes: 'There are too many notes already. Take one away first.', no_such_person: 'This person is no longer in the household. Choose another one.' },
    // The mirror has no tile for the notes.
    place: {
      title: 'The notes have no place on the mirror yet',
      free: 'Nobody can read a note before that. There is room for it, and without a note nothing is seen there.',
      closer: 'Nobody can read a note before that. The mirror is quite full, so the other tiles would move closer together. You see it before you save.',
      turns: 'Nobody can read a note before that. The mirror is full, but a note can take turns with your slides.',
      full: 'The mirror is full. Make a tile smaller or take one off, then there is room for the notes. Or let them take turns with another tile, in Slides.',
      choose: 'Choose the place',
      addToSlides: 'Add to the slides',
      toMirror: 'To the mirror',
      isChosen: 'The place for the notes is not saved yet',
      isChosenText: 'Save it, and the notes are on the mirror.',
    },
  },
  parts: {
    title: 'On the mirror',
    none: 'There is nothing on the mirror yet.',
    choose: 'Choose tiles',
    clock: (hours, hasSeconds) => `${hours} hours${hasSeconds ? ' with seconds' : ''}, date and week`,
    brief: (count, time) => (count ? `${count === 1 ? '1 line' : `${count} lines`}, updated at ${time}` : 'Nothing at the moment'),
    notes: (count) => (count === 0 && 'No note at the moment') || (count === 1 ? '1 note' : `${count} notes`),
    calendars,
  },
};
