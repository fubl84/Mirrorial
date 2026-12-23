export default {
  title: 'Daily brief',
  sub: 'Three lines that tell your family what matters today.',
  settings: {
    lines: 'Lines at most',
    journeys: 'Journeys',
    bins: 'Bins and pickups',
    calmEntries: 'Entries that need nothing',
    nextEntry: 'The next entry on an empty day',
    birthdays: 'Birthdays',
    withoutWeekly: 'Leave out what happens every week',
    rules: 'Your rules',
    useAi: 'Use the AI',
    mayLeave: 'What the AI may get',
  },
  choices: {
    lines: { 1: '1', 2: '2', 3: '3' },
    mayLeave: { off: 'Nothing', 'local-only': 'Nothing leaves the house', 'cloud-redacted': 'Titles, but no notes and no places', full: 'Everything in an entry' },
  },
  names: {},
};
