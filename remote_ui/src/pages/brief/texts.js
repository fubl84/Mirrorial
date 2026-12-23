// The words of the admin for what the brief knows and does.

const DAY = 24 * 3600000;

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
const shortFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

// An entry of the whole day has dates like "2026-03-17", without a time.
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const dateOf = (value) => new Date(isDate(value) ? `${value}T00:00` : value);

export const dayText = (value) => dayFormat.format(dateOf(value)).replace(',', '');
export const clockText = (value) => clockFormat.format(dateOf(value));
export const momentText = (value) => (isDate(value) ? `${dayText(value)}, all day` : `${dayText(value)} at ${clockText(value)}`);

export const whenText = ({ start, end, isAllDay }) => {
  if (!end) return momentText(start);
  const [from, to] = [dateOf(start), dateOf(end)];
  if (isAllDay) {
    const last = new Date(to - DAY / 2); // the end is the day after
    return dayText(from) === dayText(last) ? `${dayText(from)}, all day` : `${dayText(from)} to ${dayText(last)}`;
  }
  return dayText(from) === dayText(to)
    ? `${dayText(from)}, ${clockText(from)} to ${clockText(to)}`
    : `${dayText(from)}, ${clockText(from)} to ${dayText(to)}, ${clockText(to)}`;
};

export const repeatText = ({ isRecurring, everyDays }) => {
  if (!isRecurring) return '';
  if (everyDays >= 365) return 'every year';
  if (everyDays > 0 && everyDays % 7 === 0) return everyDays === 7 ? 'every week' : `every ${everyDays / 7} weeks`;
  return 'repeats';
};

export const listText = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || '');

// The name that the mirror prints: the first nickname, else the first name.
export const nameOf = ({ name = '', nickname = '' }) => nickname.split(',')[0].trim() || name.trim().split(/\s+/)[0];

const nameIn = (members) => (id) => {
  const member = members.find((each) => each.id === id);
  return member ? nameOf(member) : 'somebody who is not in the household any more';
};

// ---- rules ----

export const matchText = (match) => {
  switch (match.scope) {
    case 'entry': return `"${match.title}" on ${dayText(match.start)}`;
    case 'series': return `Every "${match.title}" of the series`;
    default: return `Every entry with ${match.words.map((words) => `"${words}"`).join(' or ')}`;
  }
};

export const TRAVEL_MODES = { car: 'By car', bike: 'By bike', walk: 'On foot', public_transport: 'By bus and train' };

export const effectTexts = (rule, { members, savedPlaces }) => {
  const place = savedPlaces.find(({ id }) => id === rule.placeId)?.name || rule.place;
  return [
    rule.hide && 'never shown',
    rule.nobody && "takes nobody's time",
    rule.people?.length > 0 && `about ${listText(rule.people.map(nameIn(members)))}`,
    rule.tentative && 'not fixed yet',
    rule.journey === false && 'not a journey',
    rule.journey && `a trip to ${rule.journey.to}`,
    rule.routine === true && (rule.match?.scope === 'words' ? 'stays silent when it repeats' : 'routine, stays silent'),
    rule.routine === false && 'not routine',
    rule.pin && 'always shown',
    place && `at ${place}`,
    rule.bring && `take along: ${rule.bring}`,
    rule.remind && `the mirror says "${rule.remind}"`,
    rule.early !== undefined && `be there ${rule.early} minutes early`,
    rule.mode && TRAVEL_MODES[rule.mode].toLowerCase(),
    rule.outdoor && 'outside',
    rule.skip && 'no more questions about it',
  ].filter(Boolean);
};

export const ruleText = (rule, family) => `${matchText(rule.match)}: ${effectTexts(rule, family).join(', ') || 'does nothing'}.`;

export const originText = (rule, { members }) => {
  const day = rule.createdAt && shortFormat.format(new Date(rule.createdAt));
  switch (rule.origin) {
    case 'answer': return day ? `Your answer, ${day}` : 'Your answer';
    case 'profile': return `From the profile of ${nameIn(members)(rule.people[0])}`;
    case 'list': return 'From the old word lists';
    default: return day ? `Made by hand, ${day}` : 'Made by hand';
  }
};

// ---- why is this here, why is that not ----

const LIVE_KINDS = { route: 'The way there', train: 'The train', flight: 'The flight', hours: 'The weather', alerts: 'Official warnings', holidays: 'Holidays' };

const PEOPLE = {
  user: () => 'you said so',
  title: () => 'the name is in the title',
  attendee: (name) => `an e-mail address of ${name} is invited`,
  profile: (name) => `a word in the title stands in the profile of ${name}`,
  calendar: (name) => `it is the calendar of ${name}`,
};
const JOURNEYS = { number: 'the number is in the title', route: 'the title names two airports', user: 'you said so' };
const byUserOrNotes = (evidence) => (evidence === 'user' ? 'you said so' : 'it stands in the entry');

export const evidenceText = ({ what, value, evidence, calendar, source, status, approximate, observedAt }) => {
  switch (what) {
    case 'person': return `${value}: ${PEOPLE[evidence]?.(value) ?? 'it stands in the entry'}.`;
    case 'start': return `${isDate(value) ? dayText(value) : value}: from the calendar ${calendar}.`;
    case 'other': return `"${value}": from the calendar ${calendar}.`;
    case 'tentative': return evidence === 'user' ? 'Not fixed yet: you said so.' : 'Not fixed yet: it is marked so in the calendar.';
    case 'place': return `Place ${value}: ${byUserOrNotes(evidence)}.`;
    case 'bring': return `Things to take (${value}): ${byUserOrNotes(evidence)}.`;
    case 'remind': return `"${value}": you wrote this sentence for it.`;
    case 'journey': return `Journey ${value}: ${JOURNEYS[evidence] ?? 'it stands in the entry'}.`;
    default: return `${LIVE_KINDS[value] || value}: ${SOURCES[source]?.name || source}, ${status === 'live' ? 'live' : 'as planned'}, read at ${clockText(observedAt)}.${
      approximate ? ' It does not know every delay or traffic jam.' : ''}`;
  }
};

const WHY = {
  'its calendar is left out': 'You left its calendar out.',
  'hidden by your rule': 'Hidden by your rule.',
  "takes nobody's time": "Your rule says that it takes nobody's time.",
  'has no title': 'It has no title.',
  'can only be the note': 'Birthdays and holidays can only be the small note at the bottom.',
  'the collection is over': 'The bins have been collected.',
  'part of the weekly routine': 'It happens every week, so it stays silent.',
  'the day is over': 'The day is over.',
  'has arrived': 'The journey is over.',
  'has left': 'It has left already.',
  'has started': 'It has started already.',
  'part of the working day': 'Part of the working day. One line stands for the whole day.',
  'somebody is named in the title': 'The title says who does it.',
  'the things for it had to be packed before': 'The things for it had to be packed earlier.',
  'work appointment with nothing to do': 'A work appointment with nothing to do at home.',
  'one of many appointments that day': 'One of many appointments of that day. They stay in the calendar.',
  'began on an earlier day': 'It began on an earlier day.',
  'speaks from 17:00 the evening before': 'It appears from 17:00 the evening before.',
  'named in another line': 'Another line names it already.',
  'switched off in the settings': 'Switched off under "What the mirror may show".',
};
const WHY_WITH_WORDS = [
  [/^(.+): away$/, (names) => `${/ (?:und|and) /.test(names) ? `${names} are` : `${names} is`} away.`],
  [/^named in the line about "(.+)"$/, (title) => `The line about "${title}" names it already.`],
  [/^no room/, () => 'No room. The mirror shows what is more urgent first.'],
  [/^a broken text was left out/, () => 'A part of its text was broken and was left out. Please report this.'],
];

export const HIDDEN_BY_RULE = 'hidden by your rule';
const OVER = ['has started', 'has left', 'has arrived', 'the day is over', 'the collection is over'];
export const isOver = ({ why }) => OVER.includes(why);

export const whyText = (why) => {
  if (WHY[why]) return WHY[why];
  const [pattern, text] = WHY_WITH_WORDS.find(([each]) => each.test(why)) || [];
  return pattern ? text(why.match(pattern)[1]) : `${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
};

// ---- sources ----

export const SOURCES = {
  googleRoutes: { name: 'Google Routes', what: 'The way there by car with traffic, or by bus and train' },
  openRouteService: { name: 'openrouteservice', what: 'The way there by car, without traffic' },
  aviationStack: { name: 'aviationstack', what: 'Delays of flights' },
  transitous: { name: 'Transitous', what: 'Trains, and the way there by bus and train' },
  openMeteo: { name: 'Open-Meteo', what: 'Rain and snow at home, hour by hour' },
  brightSky: { name: 'German weather service', what: 'Official storm and weather warnings' },
  openHolidays: { name: 'OpenHolidays', what: 'Public and school holidays' },
  model: { name: 'The AI', what: 'What the AI finds in the entries' },
};
