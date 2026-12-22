// The four days of the design: a normal weekday, a chaotic one, a travel day, an empty Sunday. Every name is invented.

const { at, createCalendar, hours } = require('./helper');

const household = {
  home: { label: 'Zuhause', location: { name: 'Hamburg', admin1: 'Hamburg', latitude: 53.57, longitude: 9.95, timezone: 'Europe/Berlin' } },
  travelMode: 'public_transport',
  members: [
    { id: 'm1', name: 'Jonas', calendarIds: ['jonas', 'jonas_work'] },
    { id: 'm2', name: 'Lena', calendarIds: ['lena'] },
    { id: 'm3', name: 'Mia', calendarIds: ['mia'], birthdate: '2017-09-01', tags: ['3b'] },
    { id: 'm4', name: 'Ben', birthdate: '2020-11-05' },
  ],
  calendarRoles: { jonas_work: { role: 'person', work: true }, birthdays: { role: 'info', info: 'birthdays' } },
};

const ENGLISH = {
  Schule: 'School',
  Schwimmen: 'Swimming',
  'Ben abholen': 'Pick up Ben',
  'Ben abholen (Oma)': 'Pick up Ben (Grandma)',
  Quartalsplanung: 'Quarterly planning',
  'Kinderarzt Ben U8': 'Paediatrician Ben',
  Papiertonne: 'Paper recycling',
  'Elternabend 3b': 'Parents evening 3b',
  'Heizung Wartung': 'Heating service',
  Zahnarzt: 'Dentist',
  'Telefonat Steuerberater': 'Call with tax adviser',
  Kundentermin: 'Client meeting',
  Teamtag: 'Team day',
  Flöte: 'Flute',
  'Tante Rosi': 'Aunt Rosi',
  Restmüll: 'General waste',
  'Kita-Fest Ben': 'Nursery party Ben',
  'ICE 1073 nach Berlin': 'ICE 1073 to Berlin',
  Biomüll: 'Garden waste',
  'Elterngespräch Kita Ben': 'Nursery meeting Ben',
  'Wochenplan machen': 'Plan the week',
  'Mitbringen: Badesachen, Handtuch': 'Bring: swimsuit, towel',
  'Bitte mitbringen: Kuchen': 'Please bring: a cake',
};

const SCHOOL_DAYS = ['16', '17', '18', '19', '20', '23', '24', '25', '26', '27'].map((day) => `2026-03-${day}`);
const WEEKLY = { isRecurring: true, everyDays: 7 };

const eventsIn = (locale) => {
  const say = (text = '') => (locale === 'en' && ENGLISH[text]) || text;
  const calendar = createCalendar({});
  const timed = (day, from, to, title, calendarId, { notes, ...more } = {}) => calendar.timed(day, from, to, say(title), calendarId, { description: say(notes), ...more });
  const allDay = (day, title, calendarId, more) => calendar.allDay(day, 1, say(title), calendarId, more);
  return [
    ...SCHOOL_DAYS.flatMap((day) => [
      timed(day, '08:00', '13:00', 'Schule', 'mia', WEEKLY),
      timed(day, '09:15', '09:30', 'Daily', 'jonas_work', WEEKLY),
      timed(day, '16:00', '16:15', day === '2026-03-25' ? 'Ben abholen (Oma)' : 'Ben abholen', 'family', WEEKLY),
    ]),
    timed('2026-03-17', '10:00', '11:30', 'Schwimmen', 'mia', { ...WEEKLY, notes: 'Mitbringen: Badesachen, Handtuch' }),
    timed('2026-03-17', '10:00', '11:00', 'Quartalsplanung', 'jonas_work'),
    timed('2026-03-17', '15:00', '15:30', 'Kinderarzt Ben U8', 'family', { location: 'Praxis Sommer, Osterstraße 20, Hamburg' }),
    allDay('2026-03-18', 'Papiertonne', 'family', WEEKLY),
    timed('2026-03-18', '18:30', '20:00', 'Volleyball', 'jonas', WEEKLY),
    timed('2026-03-18', '19:00', '20:30', 'Elternabend 3b', 'family', { id: 'parents-evening', location: 'Grundschule, Raum 12' }),
    timed('2026-03-19', '08:00', '12:00', 'Heizung Wartung', 'family'),
    timed('2026-03-19', '10:00', '10:45', 'Zahnarzt', 'lena'),
    timed('2026-03-19', '10:30', '11:00', 'Telefonat Steuerberater', 'lena'),
    timed('2026-03-19', '15:30', '17:00', 'Kundentermin', 'jonas_work'),
    timed('2026-03-19', '14:00', '18:00', 'Teamtag', 'lena'),
    timed('2026-03-19', '16:30', '17:15', 'Flöte', 'mia', { ...WEEKLY, id: 'flute' }),
    allDay('2026-03-19', 'Tante Rosi', 'birthdays', { isRecurring: true, everyDays: 365 }),
    allDay('2026-03-20', 'Restmüll', 'family', WEEKLY),
    timed('2026-03-20', '06:45', '08:35', 'ICE 1073 nach Berlin', 'jonas', { location: 'Hamburg Hbf' }),
    timed('2026-03-20', '15:00', '17:00', 'Kita-Fest Ben', 'family', { notes: 'Bitte mitbringen: Kuchen' }),
    timed('2026-03-22', '18:00', '18:30', 'Wochenplan machen', 'family', WEEKLY),
    timed('2026-03-24', '10:55', '18:45', 'LH 400 FRA - JFK', 'lena'),
    timed('2026-03-27', '20:55', '23:59', 'LH 401 JFK - FRA', 'lena'),
    timed('2026-03-25', '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'jonas', { location: 'Hamburg Hbf' }),
    timed('2026-03-25', '11:00', '16:00', 'Workshop', 'jonas_work', { location: 'Berlin' }),
    timed('2026-03-25', '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'jonas', { location: 'Berlin Hbf' }),
    allDay('2026-03-26', 'Biomüll', 'family', WEEKLY),
    timed('2026-03-26', '08:15', '08:45', 'Elterngespräch Kita Ben', 'family', { location: 'Kita Sonnenblume' }),
  ];
};

const warning = (code, severity, day, from, to) => ({ code, severity, onset: at(day, from), expires: at(day, to) });
const MISSES_DELAYS = { status: 'live', approximate: true };

// What the live sources say at a time of the day ('HH:MM').
const DAYS = [
  {
    day: '2026-03-17',
    name: 'normal weekday',
    sources: (time) => ({
      weather: hours('2026-03-17', { rain: [14, 17] }),
      routes: { 'Praxis Sommer, Osterstraße 20, Hamburg': { minutes: 22, ...(time >= '12:00' && { live: true, line: 'Bus 4', lineAt: at('2026-03-17', '14:39') }) } },
    }),
  },
  {
    day: '2026-03-19',
    name: 'chaotic day',
    sources: () => ({
      weather: hours('2026-03-19'),
      warnings: [warning(52, 'severe', '2026-03-19', '12:00', '20:00')],
      routes: { 'Hamburg Hbf': { minutes: 24 } },
      moved: new Map([['flute', { from: at('2026-03-19', '15:00') }]]),
    }),
  },
  {
    day: '2026-03-25',
    name: 'travel day',
    sources: (time) => ({
      weather: hours('2026-03-25'),
      warnings: [warning(84, 'minor', '2026-03-25', '00:00', '09:00')],
      routes: { 'Hamburg Hbf': { minutes: 24 }, 'Kita Sonnenblume': { minutes: 9 } },
      seen: {
        ...(time < '12:00' && { 'train:ICE 905:2026-03-25': { ...MISSES_DELAYS, value: { delayMinutes: 12, platform: '8' } } }),
        ...(time >= '18:00' && { 'train:ICE 802:2026-03-25': { ...MISSES_DELAYS, value: { delayMinutes: 25, arriveDelayMinutes: 25 } } }),
      },
    }),
  },
  { day: '2026-03-22', name: 'empty day', sources: () => ({ weather: hours('2026-03-22') }) },
];

module.exports = { DAYS, eventsIn, household };
