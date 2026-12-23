// 84 situations from the life of an invented family, each with what is true in it. The words, names and places in them
// caught an earlier version of the brief, or could catch this one. "Now" is Thursday 12 March 2026, 07:30 in Berlin.

const { parseIcsEvents } = require('../../src/calendar/icsParser');
const { CLASH } = require('./patterns');

const NOW = '2026-03-12T07:30:00+01:00';
const DAY = 24 * 3600000;

const home = { label: 'Zuhause', location: { name: 'Hamburg', admin1: 'Hamburg', latitude: 53.57, longitude: 9.95, timezone: 'Europe/Berlin' } };
const members = [
  { id: 'm1', name: 'Jonas', emails: ['jonas@example.org'], calendarIds: ['jonas', 'jonas_work'] },
  { id: 'm2', name: 'Lena', emails: ['lena@example.org'], calendarIds: ['lena'] },
  { id: 'm3', name: 'Mia', birthdate: '2017-09-01', calendarIds: ['mia'] },
  { id: 'm4', name: 'Ben', birthdate: '2020-11-05', calendarIds: ['ben'] },
];
const calendarRoles = {
  birthdays: { role: 'info', info: 'birthdays' }, holidays: { role: 'info', info: 'holidays' }, ferien: { role: 'info', info: 'school_holidays' },
};
const assigned = { home, members, calendarRoles, travelMode: 'public_transport' };
const withoutCalendars = (keep) => members.map((member) => (keep.includes(member.id) ? member : { ...member, calendarIds: [] }));

const households = {
  assigned,
  withOffice: { ...assigned, members: members.map((member) => (member.id === 'm1' ? { ...member, places: { work: { label: 'Büro', location: { latitude: 53.55, longitude: 10 } } } } : member)) },
  unassigned: { ...assigned, members: withoutCalendars([]) },
  onlyJonas: { ...assigned, members: withoutCalendars(['m1']) },
  birthdaySoon: { ...assigned, members: members.map((member) => (member.id === 'm2' ? { ...member, birthdate: '1988-03-20' } : member)) },
  boston: { ...assigned, home: { label: 'Home', location: { name: 'Boston', admin1: 'Massachusetts', latitude: 42.36, longitude: -71.06, timezone: 'America/New_York' } } },
};

const CALENDARS = {
  jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', mia: 'Mia', ben: 'Ben', family: 'Familie', school: 'Schule', birthdays: 'Geburtstage', holidays: 'Feiertage in Deutschland', ferien: 'Schulferien',
};

// Minutes on the way, by the place as it stands in the calendar.
const ROUTES = {
  'Neuer Wall 10, 20354 Hamburg': { minutes: 25 },
  'Atelier, 22926 Ahrensburg': { minutes: 45 },
  'Flughafen Hamburg, Terminal 1': { minutes: 30 },
  'Hamburg Hbf Gleis 14': { minutes: 20 },
};

let count = 0;
const ev = (title, start, end, calendarId, more = {}) => {
  count += 1;
  const isAllDay = !start.includes('T');
  const inBerlin = (value) => (isAllDay || /Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}:00+01:00`);
  return {
    id: `ev${count}`, status: 'confirmed', title, start: inBerlin(start), end: inBerlin(end), isAllDay, calendarId, calendarSummary: CALENDARS[calendarId],
    location: '', description: '', attendees: [], isRecurring: false, ...more,
  };
};
const today = (time) => `2026-03-12T${time}`;
const tomorrow = (time) => `2026-03-13T${time}`;
const WEEKLY = { isRecurring: true, everyDays: 7 };

const vevent = (rows) => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', ...rows, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const parseFeed = (feed, now) => parseIcsEvents({
  ...feed,
  calendarSummary: CALENDARS[feed.calendarId],
  timeMin: new Date(now - DAY).toISOString(),
  timeMax: new Date(now + 14 * DAY).toISOString(),
});

// Nobody is said to be away, at any place.
const AWAY = /ist in |is in |dort ist es|zurück|, back /;

// must: has to be on the card, untrue: must not be there. Rain: from and to, in hours since midnight.
const scenarios = [
  // A: Words that are not journeys
  {
    id: 'A01',
    title: 'Urlaub Lena (all-day, 2 weeks at home)',
    truth: 'Lena has time off. No destination is known.',
    events: [ev('Urlaub Lena', '2026-03-09', '2026-03-21', 'family')],
    untrue: AWAY,
  },
  {
    id: 'A02',
    title: 'Urlaub Jonas',
    truth: 'Jonas has time off. No destination is known.',
    events: [ev('Urlaub Jonas', '2026-03-13', '2026-03-23', 'jonas')],
    untrue: AWAY,
  },
  {
    id: 'A03',
    title: 'Rufbereitschaft: Müller (on call, 7 days)',
    truth: 'A colleague is on call. Nothing for the mirror.',
    events: [ev('Rufbereitschaft: Müller', '2026-03-09', '2026-03-16', 'jonas_work')],
    untrue: AWAY,
  },
  {
    id: 'A04',
    title: 'Projektwoche: Afrika (school)',
    truth: 'School project week about Africa.',
    events: [ev('Projektwoche: Afrika', '2026-03-09', '2026-03-14', 'mia')],
    untrue: AWAY,
  },
  {
    id: 'A05',
    title: 'Kindergeburtstag: Reise nach Jerusalem',
    truth: 'A birthday party with musical chairs.',
    events: [ev('Spielenachmittag: Reise nach Jerusalem', tomorrow('15:00'), tomorrow('17:00'), 'mia')],
    untrue: AWAY,
  },
  {
    id: 'A06',
    title: 'Vortrag: Reise nach Island (evening talk)',
    truth: 'A local slide show tomorrow at 19:00.',
    events: [ev('Vortrag Reise nach Island', tomorrow('19:00'), tomorrow('21:00'), 'lena', { location: '' })],
    untrue: AWAY,
  },
  {
    id: 'A07',
    title: 'Babysitter: Florence (3 days)',
    truth: 'Florence is the babysitter.',
    events: [ev('Babysitter: Florence', '2026-03-12', '2026-03-15', 'family')],
    untrue: AWAY,
  },
  {
    id: 'A08',
    title: 'Aktion: Dubai Schokolade (offer reminder)',
    truth: 'A supermarket offer.',
    events: [ev('Aktion: Dubai Schokolade', '2026-03-12', '2026-03-15', 'family')],
    untrue: AWAY,
  },
  {
    id: 'A09',
    title: 'Filmabend: Grand Budapest Hotel',
    truth: 'Film night at home.',
    events: [ev('Filmabend: Grand Budapest Hotel', today('20:00'), today('22:00'), 'family')],
    untrue: AWAY,
  },
  {
    id: 'A10',
    title: 'Dinner at Little Italy, notes mention the train station',
    truth: 'Dinner nearby at 19:00.',
    locale: 'en',
    events: [ev('Dinner at Little Italy', today('19:00'), today('21:00'), 'lena', { description: 'Table for 2. Five minutes from the train station.' })],
    untrue: AWAY,
  },
  {
    id: 'A11',
    title: 'Talk to Sydney about travel plans',
    truth: 'A chat with a colleague called Sydney.',
    locale: 'en',
    events: [ev('Talk to Sydney about travel plans', today('11:00'), today('11:30'), 'jonas_work')],
    untrue: AWAY,
  },
  {
    id: 'A12',
    title: 'Conference planning in meeting room Tokyo',
    truth: 'A meeting in a room at the office.',
    locale: 'en',
    events: [ev('Conference planning', today('14:00'), today('15:00'), 'jonas_work', { location: 'Tokyo, 4th floor' })],
    untrue: AWAY,
  },
  {
    id: 'A13',
    title: 'JavaScript Meetup in a local venue',
    truth: 'A local evening event.',
    events: [ev('JavaScript Meetup', today('19:00'), today('21:00'), 'jonas', { location: 'betahaus, Hamburg' })],
    untrue: AWAY,
  },
  {
    id: 'A14',
    title: 'Frühstück im Hotel in der eigenen Stadt',
    truth: 'Breakfast in town.',
    events: [ev('Frühstück mit Oma, Hotel am Park', '2026-03-14T10:00', '2026-03-14T12:00', 'family', { location: 'Pariser Straße 12, 20144 Hamburg' })],
    untrue: AWAY,
  },
  {
    id: 'A15',
    title: 'Schulferien feed with a region as LOCATION',
    truth: 'School holidays start. Nobody is travelling.',
    events: [ev('Märzferien', '2026-03-09', '2026-03-21', 'ferien', { location: 'Schleswig-Holstein, Deutschland' })],
    untrue: AWAY,
  },
  {
    id: 'A16',
    title: 'Kita Schließtage: Fortbildung',
    truth: 'Kita is closed for two days: childcare needed.',
    events: [ev('Kita Schließtage: Fortbildung', '2026-03-12', '2026-03-14', 'family')],
    must: /Kita/,
    untrue: AWAY,
  },
  {
    id: 'A17',
    title: 'Oma vom Flughafen abholen',
    truth: 'Somebody has to be at the airport at 18:20.',
    events: [ev('Oma vom Flughafen abholen', today('18:20'), today('19:00'), 'jonas', { location: 'Flughafen Hamburg, Terminal 1' })],
    must: /Los gegen .*18:20|18:20.*Los gegen/,
    untrue: AWAY,
  },
  {
    id: 'A18',
    title: 'HSV - Real Madrid (match on TV)',
    truth: 'A match. No journey. Control: no travel word.',
    events: [ev('HSV - Real Madrid', today('21:00'), today('23:00'), 'family')],
    untrue: AWAY,
  },
  {
    id: 'A19',
    title: 'Team summit, notes: "Rome project"',
    truth: 'An internal video call.',
    locale: 'en',
    events: [ev('Q2 summit prep - Rome', today('16:00'), today('17:00'), 'jonas_work', { description: 'Zoom link inside' })],
    untrue: AWAY,
  },

  // B: Real journeys, and what other entries do to them
  {
    id: 'B01',
    title: 'Real trip: Dienstreise nach Zürich tomorrow (control)',
    truth: 'Jonas goes to Zürich tomorrow for 2 days.',
    events: [ev('Dienstreise nach Zürich', tomorrow('08:00'), '2026-03-14T18:00', 'jonas')],
    must: /Zürich/,
    untrue: AWAY,
  },
  {
    id: 'B02',
    title: 'Trip in 12 days, a meetup today',
    truth: 'Trip to Lissabon starts 24 March. Today: a local meetup.',
    events: [
      ev('Nähcafé Meetup', today('18:00'), today('20:00'), 'jonas', { location: 'Kulturhaus' }),
      ev('Reise nach Lissabon', '2026-03-24', '2026-03-26', 'jonas'),
    ],
    untrue: AWAY,
  },
  {
    id: 'B03',
    title: 'Flight in the family calendar, "Abendessen" in the notes',
    truth: 'Somebody flies to Wien. The calendar does not say who.',
    household: 'unassigned',
    events: [ev('Flight to Wien', today('17:00'), today('19:00'), 'family', { description: 'Abendessen mit Kunden am Freitag' })],
    must: /Wien/,
    untrue: /Jonas|Lena|Mia|Ben|United States/,
  },
  {
    id: 'B04',
    title: 'Outbound and return flight',
    truth: 'Out today, back tomorrow.',
    events: [
      ev('Flight LH2070 HAM - MUC', today('10:00'), today('11:15'), 'jonas'),
      ev('Flight LH2091 MUC - HAM', tomorrow('19:00'), tomorrow('20:15'), 'jonas'),
    ],
    must: /LH 2070 nach München/,
    untrue: /HAM|MUC/,
  },
  {
    id: 'B05',
    title: 'ICE 577 Hamburg - Stuttgart',
    truth: 'Train at 12:01. Be at the station, watch delays.',
    events: [ev('ICE 577 Hamburg - Stuttgart', today('12:01'), today('17:08'), 'jonas', { location: 'Hamburg Hbf Gleis 14' })],
    must: /ICE 577 nach Stuttgart/,
  },
  {
    id: 'B06',
    title: 'Zug ICE 577 (with the word Zug)',
    truth: 'A train, not a flight.',
    events: [ev('Zug ICE 577 Hamburg - Stuttgart', today('12:01'), today('17:08'), 'jonas')],
    must: /ICE 577 nach Stuttgart/,
    untrue: /Flug/,
  },
  {
    id: 'B07',
    title: 'Dentist of the same calendar near the trip',
    truth: 'Trip this afternoon. The dentist in the morning is not part of it.',
    events: [
      ev('Zahnarzt', today('09:00'), today('10:00'), 'jonas', { location: 'Praxis am Markt' }),
      ev('Reise nach Prag', today('15:00'), '2026-03-15T18:00', 'jonas'),
    ],
    must: /Zahnarzt/,
    untrue: AWAY,
  },
  {
    id: 'B09',
    title: 'Return flight only: MUC - HAM',
    truth: 'Jonas comes home to Hamburg tomorrow.',
    events: [ev('Flight LH2091 MUC - HAM', tomorrow('19:00'), tomorrow('20:15'), 'jonas')],
    must: /aus München/,
    untrue: /HAM|MUC|ist in/,
  },
  {
    id: 'B10',
    title: 'Trip in 12 days, a conference call today',
    truth: 'The trip starts on 24 March. Today is an ordinary day.',
    events: [
      ev('Conference call Vertrieb', today('11:00'), today('12:00'), 'jonas_work'),
      ev('Reise nach Lissabon', '2026-03-24', '2026-03-26', 'jonas'),
    ],
    untrue: AWAY,
  },
  {
    id: 'B08',
    title: 'Lena away, family should know the time difference',
    truth: 'Lena is in New York, 5 hours behind: summer time began there on 8 March. The title does not say that she is not at home, so the mirror waits for the answer.',
    events: [ev('Dienstreise nach New York', '2026-03-10', '2026-03-15', 'lena')],
    untrue: AWAY,
  },

  // C: Who is it about? Clashes
  {
    id: 'C01',
    title: 'Two parents, calendars assigned (control)',
    truth: 'No collision.',
    events: [
      ev('Teamrunde', today('10:00'), today('11:00'), 'jonas'),
      ev('Friseur', today('10:30'), today('11:30'), 'lena'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C02',
    title: 'Two parents, calendars NOT assigned (fresh install)',
    truth: 'No collision: two different calendars.',
    household: 'unassigned',
    events: [
      ev('Teamrunde', today('10:00'), today('11:00'), 'jonas'),
      ev('Friseur', today('10:30'), today('11:30'), 'lena'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C03',
    title: 'Shared family calendar, two children',
    truth: 'Mia at ballet, Ben at football. Different people.',
    events: [
      ev('Mia Ballett', today('16:00'), today('17:00'), 'family', { location: 'Tanzschule' }),
      ev('Ben Fußball', today('16:30'), today('18:00'), 'family', { location: 'Sportplatz' }),
    ],
    untrue: CLASH,
  },
  {
    id: 'C04',
    title: 'Family calendar vs. assigned calendar',
    truth: '"Lena Yoga" is in the family calendar, Jonas has a meeting.',
    events: [
      ev('Lena Yoga', today('10:00'), today('11:00'), 'family'),
      ev('Budgetrunde', today('10:30'), today('11:30'), 'jonas_work'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C05',
    title: 'Family with only one calendar assigned',
    truth: 'Jonas is assigned, Lena was forgotten.',
    household: 'onlyJonas',
    events: [
      ev('Teamrunde', today('10:00'), today('11:00'), 'jonas'),
      ev('Friseur', today('10:30'), today('11:30'), 'lena'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C06',
    title: 'Same invitation from Google and ICS',
    truth: 'One appointment, seen twice.',
    events: [
      ev('Elterngespräch', today('16:00'), today('16:30'), 'jonas', { description: 'Raum 12' }),
      ev('Elterngespräch', '2026-03-12T15:00:00Z', '2026-03-12T15:30:00Z', 'jonas'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C07',
    title: 'Joint appointment + Lena\'s own appointment',
    truth: 'Lena is invited to the parent meeting AND has physio: a real collision.',
    events: [
      ev('Elternabend', today('18:00'), today('19:30'), 'jonas', { id: 'same', location: 'Aula', attendees: ['jonas@example.org', 'lena@example.org'] }),
      ev('Elternabend', today('18:00'), today('19:30'), 'lena', { id: 'same', attendees: ['jonas@example.org', 'lena@example.org'] }),
      ev('Physio Lena', today('18:15'), today('19:00'), 'lena', { location: 'Praxis' }),
    ],
    must: /Lena: Elternabend \/ Überschneidet sich mit Physio/,
  },
  {
    id: 'C08',
    title: 'Both children, same title, same time',
    truth: 'Two dentist appointments, two children.',
    events: [
      ev('Zahnarzt', today('15:00'), today('15:30'), 'mia', { location: 'Praxis Sommer' }),
      ev('Zahnarzt', today('15:00'), today('15:30'), 'ben', { location: 'Praxis Sommer' }),
    ],
    must: /Mia und Ben: Zahnarzt/,
  },
  {
    id: 'C09',
    title: 'Same appointment, written differently',
    truth: 'One dentist appointment, entered by both parents.',
    events: [
      ev('Zahnarzt Mia', today('15:00'), today('15:30'), 'family'),
      ev('Mia Zahnarzt', today('15:00'), today('15:30'), 'mia'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C10',
    title: 'Work block with meetings inside',
    truth: '"Büro" is a frame, not an appointment.',
    events: [
      ev('Büro', today('09:00'), today('17:00'), 'jonas'),
      ev('Teamrunde', today('10:00'), today('11:00'), 'jonas'),
      ev('Mittagessen mit Karl', today('12:30'), today('13:30'), 'jonas'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C11',
    title: 'Weekly flute lesson vs. a new appointment',
    truth: 'Mia has flute at 15:00 every week; the dentist collides.',
    events: [
      ev('Flöte Mia', today('15:00'), today('15:45'), 'mia', { ...WEEKLY, location: 'Musikschule' }),
      ev('Zahnarzt Mia', today('15:15'), today('15:45'), 'mia', { location: 'Praxis Sommer' }),
    ],
    must: /Mia: Zahnarzt \/ Überschneidet sich mit Flöte/,
  },
  {
    id: 'C12',
    title: 'Cancelled in the title',
    truth: 'The parents\' evening is cancelled: no collision.',
    events: [
      ev('ABGESAGT: Elternabend', today('18:00'), today('19:30'), 'lena'),
      ev('Yoga', today('18:30'), today('19:30'), 'lena'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C13',
    title: 'Six appointments of four people',
    truth: 'Nobody has a busy day.',
    events: [
      ev('Teamrunde', today('09:00'), today('10:00'), 'jonas'),
      ev('Friseur', today('10:30'), today('11:30'), 'lena'),
      ev('Laterne basteln', today('12:00'), today('13:00'), 'ben'),
      ev('Referat', today('13:30'), today('14:00'), 'mia'),
      ev('Steuerberater', today('15:00'), today('16:00'), 'jonas'),
    ],
    untrue: CLASH,
  },
  {
    id: 'C14',
    title: 'Online meetings in different "places"',
    truth: 'Two video calls in a row, nobody moves.',
    events: [
      ev('Standup', today('09:00'), today('09:30'), 'jonas', { location: 'Microsoft Teams-Besprechung' }),
      ev('Kundentermin', today('09:35'), today('10:30'), 'jonas', { location: 'https://zoom.example/j/123' }),
    ],
    untrue: CLASH,
  },
  {
    id: 'C15',
    title: 'An entry without a title at the time of the dentist',
    truth: 'Jonas cannot be at both. What the other one is, the calendar does not say.',
    ics: [{ sourceId: 's', calendarId: 'jonas', text: vevent(['UID:o2', 'DTSTART;TZID=Europe/Berlin:20260312T100000', 'DTEND;TZID=Europe/Berlin:20260312T110000']) }],
    events: [ev('Zahnarzt', today('10:30'), today('11:15'), 'jonas')],
    must: /Jonas: Zahnarzt \/ Überschneidet sich mit Termin, 10:00 bis 11:00/,
    untrue: /title/,
  },
  {
    id: 'C16',
    title: 'The dentist, and once more without its title from a calendar that only shares when Jonas is busy',
    truth: 'One appointment, seen twice.',
    events: [
      ev('Zahnarzt', today('10:00'), today('11:00'), 'jonas'),
      ev('(No title)', today('10:00'), today('11:00'), 'jonas_work'),
    ],
    must: /Jonas: Zahnarzt/,
    untrue: /title|Termin|Überschneidet/,
  },

  // D: Household words and filler
  {
    id: 'D01',
    title: 'Jonas\' dentist, workplace is known',
    truth: 'The dentist is not at the office.',
    household: 'withOffice',
    events: [ev('Zahnarzt', today('10:00'), today('10:30'), 'jonas', { location: 'Praxis Sommer, Marktstr. 3' })],
    must: /Zahnarzt/,
    untrue: /Büro/,
  },
  {
    id: 'D02',
    title: 'Jonas\' party on Saturday evening',
    truth: 'A party. No commute.',
    now: '2026-03-14T10:00:00+01:00', household: 'withOffice',
    events: [ev('Party bei Karl', '2026-03-14T20:00', '2026-03-14T23:30', 'jonas')],
    must: /Party bei Karl/,
    untrue: /Büro/,
  },
  {
    id: 'D03',
    title: 'Besuch beim Zahnarzt',
    truth: 'A dentist appointment, not a guest.',
    events: [ev('Besuch beim Zahnarzt', today('10:00'), today('11:00'), 'lena')],
    must: /Lena: Besuch beim Zahnarzt/,
  },
  {
    id: 'D04',
    title: 'Dinner at "Bernie\'s Grill", light rain',
    truth: 'An indoor restaurant. It rains in the morning.',
    rain: [8, 11],
    events: [ev("Abendessen Bernie's Grill", today('19:00'), today('21:00'), 'family', { location: "Bernie's Grill" })],
    must: /Bernie's Grill/,
    untrue: /Regen/,
  },
  {
    id: 'D05',
    title: 'Jurassic Park at the cinema',
    truth: 'A film.',
    events: [ev('Kino: Jurassic Park', today('17:00'), today('19:15'), 'family')],
    must: /Kino/,
    untrue: /Regen|draußen/,
  },
  {
    id: 'D06',
    title: 'Frühstück Holiday Inn',
    truth: 'Breakfast.',
    events: [ev('Frühstück im Holiday Inn', '2026-03-14T09:00', '2026-03-14T11:00', 'lena')],
    must: /Holiday Inn/,
    untrue: /[Ff]eiertag/,
  },
  {
    id: 'D07',
    title: 'Push-Ups Challenge',
    truth: 'Sport.',
    events: [ev('Push-Ups Challenge', today('18:00'), today('18:30'), 'jonas')],
    must: /Push-Ups/,
    untrue: /Paket|Lieferung/,
  },
  {
    id: 'D08',
    title: 'Zoo, fine weather',
    truth: 'Plan is fine. Nothing to warn about.',
    events: [ev('Zoo mit Ben', today('14:00'), today('17:00'), 'family')],
    must: /Zoo mit Ben/,
    untrue: /Wetter|Regen/,
  },
  {
    id: 'D09',
    title: 'Hairdresser on a day with some rain',
    truth: 'It rains in the morning. That says nothing about the walk at 16:00.',
    rain: [8, 11],
    events: [ev('Friseur', today('16:00'), today('17:00'), 'lena', { location: 'Salon Schick' })],
    must: /Friseur/,
    untrue: /Regen/,
  },
  {
    id: 'D10',
    title: 'Quiet day, a public holiday next week',
    truth: 'Nothing matters today.',
    events: [ev('Regionaler Feiertag', '2026-03-18', '2026-03-19', 'holidays')],
    untrue: /./,
  },
  {
    id: 'D11',
    title: 'Birthday of a member in 8 days',
    truth: 'Useful once, with a gift idea; not every day for 10 days.',
    household: 'birthdaySoon',
    events: [],
    untrue: /./,
  },
  {
    id: 'D12',
    title: 'Quiet day, model says "nothing"',
    truth: 'The plan promised: an empty answer is better than filler.',
    events: [
      ev('Schrank kaufen', '2026-03-16T17:00', '2026-03-16T18:00', 'family'),
      ev('Paket DHL', '2026-03-17', '2026-03-18', 'family'),
    ],
    must: /Schrank kaufen/,
    untrue: /Lieferung/,
  },
  {
    id: 'D13',
    title: 'Handwerker / repair tomorrow',
    truth: 'Someone must be home 08:00-12:00.',
    events: [ev('Heizung Service Techniker', tomorrow('08:00'), tomorrow('12:00'), 'family')],
    must: /08:00 Heizung Service Techniker bis 12:00/,
  },

  // E: Changes, bins, birthdays, school
  {
    id: 'E01',
    title: 'Booking mail text: "kann abgesagt werden"',
    truth: 'A normal dinner reservation.',
    events: [ev('Reservierung Trattoria', today('19:30'), today('21:30'), 'lena', { description: 'Ihr Tisch ist reserviert. Die Buchung kann bis 24 Stunden vorher kostenlos abgesagt werden.' })],
    must: /Trattoria/,
    untrue: /abgesagt|Neu:/,
  },
  {
    id: 'E02',
    title: 'Ersatzteile abholen',
    truth: 'An errand.',
    events: [ev('Ersatzteile abholen', today('17:00'), today('17:30'), 'jonas')],
    must: /Ersatzteile abholen/,
    untrue: /Neu:|Fällt aus/,
  },
  {
    id: 'E03',
    title: 'Mathe fällt aus',
    truth: 'Mia starts later. This is news.',
    events: [ev('Mathe fällt aus', today('08:00'), today('09:30'), 'school', WEEKLY)],
    must: /Mathe fällt aus/,
  },
  {
    id: 'E04',
    title: 'Schwarztee-Verkostung',
    truth: 'A tasting.',
    events: [ev('Schwarztee-Verkostung', today('09:30'), today('11:00'), 'lena')],
    must: /Schwarztee/,
    untrue: /Arzttermin|Praxis/,
  },
  {
    id: 'E05',
    title: 'Wandertag tomorrow, rain (evening before)',
    truth: 'Pack rain gear and lunch tonight.',
    now: '2026-03-12T19:30:00+01:00', rain: [32, 42],
    events: [ev('Wandertag Klasse 3b', '2026-03-13', '2026-03-14', 'mia')],
    must: /Wandertag.*Regen/,
  },
  {
    id: 'E06',
    title: 'Restmüll tomorrow (evening before)',
    truth: 'Put the bin out tonight.',
    now: '2026-03-12T19:30:00+01:00',
    events: [ev('Restmüll', '2026-03-13', '2026-03-14', 'family', WEEKLY)],
    must: /Heute Abend Restmüll rausstellen/,
  },
  {
    id: 'E07',
    title: 'Altpapier tomorrow (evening before)',
    truth: 'Put the bin out tonight.',
    now: '2026-03-12T19:30:00+01:00',
    events: [ev('Altpapier', '2026-03-13', '2026-03-14', 'family', WEEKLY)],
    must: /Heute Abend Altpapier rausstellen/,
  },
  {
    id: 'E08',
    title: 'Bin tomorrow + a birthday party on Sunday',
    truth: 'The bin is due tonight, the party is later.',
    now: '2026-03-12T19:30:00+01:00',
    events: [
      ev('Biomüll', '2026-03-13', '2026-03-14', 'family', WEEKLY),
      ev('Geburtstag Tante Rosi', '2026-03-15T15:00', '2026-03-15T18:00', 'family'),
    ],
    must: /Heute Abend Biomüll rausstellen/,
  },
  {
    id: 'E09',
    title: 'Birthday calendar: "Renate" today',
    truth: 'It is Renate\'s birthday today.',
    events: [ev('Renate', '2026-03-12', '2026-03-13', 'birthdays', WEEKLY)],
    must: /Renate hat heute Geburtstag/,
  },
  {
    id: 'E10',
    title: 'School play tomorrow 17:00',
    truth: 'The most important thing tomorrow. Everyone should be there.',
    now: '2026-03-12T19:30:00+01:00',
    events: [ev('Schulaufführung Mia', tomorrow('17:00'), tomorrow('19:00'), 'family', { location: 'Aula der Grundschule' })],
    must: /Schulaufführung/,
  },
  {
    id: 'E11',
    title: 'Restmüll Abholung (two words)',
    truth: 'Put the bin out tonight, in German.',
    now: '2026-03-12T19:30:00+01:00',
    events: [ev('Restmüll Abholung', '2026-03-13', '2026-03-14', 'family', WEEKLY)],
    must: /Heute Abend Restmüll rausstellen/,
    untrue: /Abholung/,
  },
  {
    id: 'E12',
    title: 'Übernachtung Tom',
    truth: 'A child stays overnight.',
    events: [ev('Übernachtung Tom', today('17:00'), tomorrow('10:00'), 'family')],
    must: /Tom/,
  },
  {
    id: 'E13',
    title: 'Bernd Geb 58, typed into the calendar of Jonas',
    truth: 'Bernd is 58 today. It takes no time from Jonas.',
    events: [ev('Bernd Geb 58', '2026-03-12', '2026-03-13', 'jonas')],
    must: /Bernd hat heute Geburtstag/,
    untrue: /Jonas|58/,
  },
  {
    id: 'E14',
    title: 'Brandschutz Geb. 5 (building)',
    truth: 'Something in building 5.',
    events: [ev('Brandschutz Geb. 5', '2026-03-12', '2026-03-13', 'jonas')],
    untrue: /Geburtstag/,
  },

  // F: Dates, zones, languages
  {
    id: 'F01',
    title: 'Conference since Tuesday',
    truth: 'It is running today.',
    events: [
      ev('Messewoche Standdienst', '2026-03-10', '2026-03-14', 'jonas'),
      ev('Zahnarzt', today('10:00'), today('10:30'), 'lena', { location: 'Praxis' }),
    ],
    must: /Zahnarzt/,
    untrue: /Morgen.*Messewoche/,
  },
  {
    id: 'F02',
    title: 'Outlook invitation from New York with the zone name of Windows',
    truth: '09:00 in New York is 14:00 in Berlin.',
    ics: [{ sourceId: 's', calendarId: 'jonas', text: vevent(['UID:o1', 'SUMMARY:Call with US team', 'DTSTART;TZID=Eastern Standard Time:20260312T090000', 'DTEND;TZID=Eastern Standard Time:20260312T100000']) }],
    must: /14:00 Jonas: Call with US team/,
  },
  {
    id: 'F03',
    title: 'Night shift, looked at after midnight',
    truth: 'Running since yesterday 22:00.',
    now: '2026-03-12T01:00:00+01:00',
    events: [ev('Nachtdienst Klinik', '2026-03-11T22:00', today('06:00'), 'lena')],
    untrue: /Nachtdienst/,
  },
  {
    id: 'F04',
    title: 'All-day event, Boston, 20:30',
    truth: 'The school holiday is still today.',
    tz: 'America/New_York', household: 'boston', locale: 'en', now: '2026-03-12T20:30:00-04:00',
    events: [
      ev('No school: teacher day', '2026-03-12', '2026-03-13', 'family'),
      ev('Doctor', '2026-03-13T09:00:00-04:00', '2026-03-13T09:30:00-04:00', 'lena', { location: 'Clinic' }),
    ],
    must: /Tomorrow 09:00 Lena: Doctor/,
    untrue: /Tomorrow.*No school/,
  },
  {
    id: 'F05',
    title: 'German mirror, no model',
    truth: 'Everything on the mirror is German.',
    events: [ev('Flug nach Wien', today('17:00'), today('18:30'), 'lena')],
    must: /Lena: Flug nach Wien/,
    untrue: /United States|soon|leaves|currently/,
  },
  {
    id: 'F06',
    title: 'Good model answer + phantom trip',
    truth: 'Only the dentist matters.',
    events: [
      ev('Urlaub Lena', '2026-03-09', '2026-03-21', 'family'),
      ev('Zahnarzt', today('10:00'), today('10:30'), 'jonas'),
    ],
    must: /Zahnarzt/,
    untrue: AWAY,
  },

  // G: The things that help
  {
    id: 'G01',
    title: 'Appointment across town at 09:00',
    truth: 'Leave at about 08:20.',
    events: [ev('Anwaltstermin', today('09:00'), today('10:00'), 'lena', { location: 'Neuer Wall 10, 20354 Hamburg' })],
    must: /Los gegen 08:/,
  },
  {
    id: 'G02',
    title: '30 min between two places 45 min apart',
    truth: 'Lena cannot make it.',
    events: [
      ev('Fotograf', today('10:00'), today('11:00'), 'lena', { location: 'Studio, 21073 Hamburg-Harburg' }),
      ev('Anprobe', today('11:30'), today('12:00'), 'lena', { location: 'Atelier, 22926 Ahrensburg' }),
    ],
    must: /Nur 30 Min\. nach Fotograf, der Weg dauert 45/,
  },
  {
    id: 'G03',
    title: 'Nobody collects Ben',
    truth: 'Kita ends 16:00, both parents are busy.',
    events: [
      ev('Workshop', today('15:00'), today('18:00'), 'jonas'),
      ev('Vorstellungsgespräch', today('15:30'), today('17:00'), 'lena'),
      ev('Ben abholen', today('16:00'), today('16:15'), 'family', WEEKLY),
    ],
    must: /Ben abholen \/ Wer übernimmt\? Jonas: Workshop bis 18:00 · Lena: Vorstellungsgespräch bis 17:00/,
  },

  // H: Plans that are not fixed
  {
    id: 'H01',
    title: 'Dentist that the calendar calls tentative, at the time of a fixed appointment',
    truth: 'The dentist may not take place. Nobody has to solve anything, and nobody has to leave yet.',
    ics: [{ sourceId: 's', calendarId: 'lena', text: vevent(['UID:h1', 'STATUS:TENTATIVE', 'SUMMARY:Zahnarzt', 'LOCATION:Neuer Wall 10\\, 20354 Hamburg', 'DTSTART:20260312T090000Z', 'DTEND:20260312T100000Z']) }],
    events: [ev('Telefonat Bank', today('10:30'), today('11:00'), 'lena')],
    must: /Lena: Zahnarzt \(noch nicht fest\)/,
    untrue: /berschneid|Los |Telefonat Bank \(/,
  },
  {
    id: 'H02',
    title: 'Invitation that Jonas has not answered yet',
    truth: 'The dinner is fixed. Only his answer is missing.',
    ics: [{ sourceId: 's', calendarId: 'jonas', text: vevent(['UID:h2', 'STATUS:CONFIRMED', 'SUMMARY:Abendessen Kegelclub', 'ATTENDEE;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:jonas@example.org',
      'ATTENDEE;PARTSTAT=TENTATIVE:mailto:karl@example.org', 'DTSTART:20260312T180000Z', 'DTEND:20260312T200000Z']) }],
    must: /19:00 Jonas: Abendessen Kegelclub$/,
    untrue: /nicht fest/,
  },
  {
    id: 'H03',
    title: 'Tentative flights there and back',
    truth: 'Nobody knows whether Jonas flies.',
    events: [
      ev('EW 254 HAM - VIE', '2026-03-10T15:10', '2026-03-10T16:45', 'jonas', { status: 'tentative' }), ev('EW 257 VIE - HAM', tomorrow('12:45'), tomorrow('14:20'), 'jonas', { status: 'tentative' }),
    ],
    must: /EW 257 aus Wien kommt an \(noch nicht fest\)/,
    untrue: AWAY,
  },
];

const eventsOf = ({ events = [], ics = [] }, now) => [...ics.flatMap((feed) => parseFeed(feed, now)), ...events];

module.exports = { NOW, ROUTES, eventsOf, households, scenarios };
