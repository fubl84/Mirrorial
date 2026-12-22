// An ordinary week of the family of the scenarios, Monday 16 to Sunday 22 March 2026.

const { addDaysToKey } = require('../../src/time/zone');
const { createCalendar } = require('./helper');

const day = (number) => addDaysToKey('2026-03-16', number); // 0 = Monday

const calendar = createCalendar({ jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', mia: 'Mia', family: 'Familie', birthdays: 'Geburtstage' });
const timed = (number, ...rest) => calendar.timed(day(number), ...rest);
const allDay = (number, ...rest) => calendar.allDay(day(number), ...rest);
const WEEKLY = { isRecurring: true, everyDays: 7 };

const events = [
  ...[0, 1, 2, 3, 4].flatMap((number) => [
    timed(number, '08:00', '13:00', 'Schule', 'mia', WEEKLY),
    timed(number, '09:15', '09:30', 'Daily', 'jonas_work', WEEKLY),
    timed(number, '16:00', '16:15', 'Ben abholen', 'family', WEEKLY),
  ]),
  timed(0, '10:00', '11:00', 'Quartalsplanung', 'jonas_work', { location: 'Raum Elbe' }),
  timed(0, '10:30', '11:15', 'Rückbildung', 'lena'),
  timed(0, '17:00', '18:00', 'Mia Schwimmen', 'family', { ...WEEKLY, location: 'Hallenbad' }),
  allDay(1, 1, 'Restmüll', 'family', WEEKLY),
  timed(1, '15:00', '15:30', 'Kinderarzt Ben U8', 'family', { location: 'Kinderarztpraxis Dr. Sommer, Osterstraße 20, Hamburg' }),
  timed(1, '15:00', '16:00', 'Kundengespräch', 'jonas_work'),
  timed(2, '12:00', '13:00', 'Mittagessen mit Karl', 'jonas', { location: 'Kantine' }),
  timed(2, '18:30', '20:00', 'Volleyball', 'jonas', { ...WEEKLY, location: 'Sporthalle' }),
  timed(2, '19:00', '20:30', 'Elternabend 3b', 'family', { location: 'Grundschule, Raum 12' }),
  timed(3, '06:45', '10:10', 'ICE 1073 nach Berlin', 'jonas', { location: 'Hamburg Hbf' }),
  timed(3, '11:00', '16:00', 'Workshop Kunde', 'jonas_work', { location: 'Friedrichstraße 100, Berlin' }),
  timed(3, '16:30', '17:15', 'Friseur', 'lena', { location: 'Salon Schick' }),
  timed(3, '17:30', '19:20', 'ICE 802 nach Hamburg', 'jonas', { location: 'Berlin Hbf' }),
  allDay(4, 1, 'Oma Renate', 'birthdays', { isRecurring: true, everyDays: 365 }),
  allDay(4, 1, 'Papiertonne', 'family', WEEKLY),
  timed(4, '08:00', '12:00', 'Schornsteinfeger', 'family'),
  timed(4, '20:00', '22:30', 'Kino', 'lena', { location: 'Zeise Kinos' }),
  timed(5, '10:00', '11:30', 'Fußballspiel Ben', 'family', { location: 'Sportplatz Nord' }),
  timed(5, '15:00', '18:00', 'Geburtstagsfeier Oma', 'family', { location: 'Bei Oma, Lüneburg' }),
  timed(6, '11:00', '14:00', 'Brunch mit Familie Wolf', 'family'),
  timed(6, '18:00', '18:30', 'Wochenplan machen', 'family', WEEKLY),
  allDay(7, 5, 'Urlaub Lena', 'lena'),
  timed(7, '09:00', '09:45', 'Zahnarzt', 'lena', { location: 'Praxis am Markt' }),
];

// Minutes on the way, by the place as it stands in the calendar.
const routes = {
  'Kinderarztpraxis Dr. Sommer, Osterstraße 20, Hamburg': { minutes: 22 },
  'Hamburg Hbf': { minutes: 24 },
};

module.exports = { day, events, routes };
