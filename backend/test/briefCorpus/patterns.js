// R1 to R12: patterns from a real family calendar, rebuilt with invented names, places, codes and numbers.
// Jonas teaches and has a work calendar. Everything else stands in the shared calendar of the family.
// R7 (a weekly series without an end that vanished) is a matter of the calendar parser.

const { addDaysToKey } = require('../../src/time/zone');
const { createCalendar } = require('./helper');

const household = {
  home: { label: 'Zuhause', location: { name: 'Hamburg', admin1: 'Hamburg', latitude: 53.57, longitude: 9.95, timezone: 'Europe/Berlin' } },
  members: [
    { id: 'm1', name: 'Jonas Bergmann', nickname: 'Jonas', calendarIds: ['arbeit'] },
    { id: 'm2', name: 'Lena Bergmann', nickname: 'Lena' },
  ],
};

const MONDAY = '2026-03-16';
const day = (number) => addDaysToKey(MONDAY, number); // 0 = Monday
const moment = (number, time) => `${day(number)}T${time}:00+01:00`;

const calendar = createCalendar({ arbeit: 'Arbeit', familie: 'Familie' });
const timed = (number, ...rest) => calendar.timed(day(number), ...rest);
const allDay = (number, ...rest) => calendar.allDay(day(number), ...rest);
// What a calendar delivers of a series: the next two weeks.
const series = (first, from, to, title, calendarId, everyDays = 7) => Array.from({ length: Math.floor((15 - first) / everyDays) + 1 }, (_, index) => (
  timed(first + index * everyDays, from, to, title, calendarId, { isRecurring: true, recurringEventId: `series:${title}:${from}`, everyDays })));

const lessons = [
  ['09:15', '10:00', 'Emil Sommer'], ['10:00', '10:45', 'Clara'], ['10:45', '11:30', 'KGR 7'], ['13:00', '13:45', 'Theo Winter'],
  ['13:45', '14:30', 'MFE 1'], ['14:30', '15:15', 'Nele Vogt'], ['15:15', '16:00', 'Lena'],
].flatMap(([from, to, title]) => series(0, from, to, title, 'arbeit'));

// One flight, written down by the airline, by a travel app and by the booking mail.
const threeTimes = (number, from, to, titles) => titles.map((title, index) => timed(number, from, to, title, index === 2 ? 'familie' : 'arbeit'));
const flights = [
  ...threeTimes(1, '15:10', '16:45', ['Flug: EW 254 von HAM nach VIE', 'Flug von HAM bis VIE', 'Jonas Bergmann - Eurowings 254 - startet 15:10 Ortszeit - Bestätigungscode: QX7RT2']),
  ...threeTimes(4, '12:45', '14:20', ['Flug: EW 257 von VIE nach HAM', 'Flug von VIE bis HAM', 'Jonas Bergmann - Eurowings 257 - startet 12:45 Ortszeit - Bestätigungscode: QX7RT2']),
];
const hotel = allDay(1, 4, 'Jonas Bergmann - Alpina Hotel Wien South, 88213377', 'familie', { location: 'Beispielgasse 12, 1100 Wien, Österreich' });
const workshop = [2, 3].map((number) => timed(number, '09:00', '17:00', 'Workshop Tag', 'arbeit', { location: 'Beispielgasse 40, 1100 Wien, Österreich' }));
const clash = [timed(2, '10:00', '11:15', 'Projektauftakt', 'arbeit'), ...series(2, '10:30', '11:30', 'Wochencall', 'arbeit')];

const CODES = /QX7RT2|88213377|Bestätigung/;
const CLASH = /berschneid|Nur \d+ Min/;

// untrue: must not stand on the card, whatever else changes
const patterns = [
  { id: 'R1', title: 'the same flight three times', now: moment(1, '08:00'), events: flights, untrue: [CODES, CLASH] },
  { id: 'R2', title: 'a hotel booking with a foreign address, next morning', now: moment(2, '07:00'), events: [...flights, hotel], untrue: [CODES, /ist in (?!Wien)/] },
  { id: 'R2b', title: 'a hotel booking without any flight', now: moment(0, '19:00'), events: [hotel], untrue: [CODES, /ist in|dort ist/] },
  { id: 'R3a', title: 'the evening before the flight', now: moment(0, '19:00'), events: [...flights, hotel], untrue: [CODES, CLASH, /ist in/] },
  { id: 'R3b', title: 'the morning of the return', now: moment(4, '07:00'), events: [...flights, hotel], untrue: [CODES, CLASH, /ist in/] },
  { id: 'R4a', title: 'a clash with a weekly call, that morning', now: moment(2, '07:00'), events: clash, untrue: [] },
  { id: 'R4b', title: 'the same clash, the evening before', now: moment(1, '19:00'), events: clash, untrue: [] },
  { id: 'R5', title: 'seven lessons, one pupil is called like the partner', now: moment(0, '07:00'), events: lessons, untrue: [CLASH, /Emil|Clara|KGR|MFE|Theo|Nele|Lena/] },
  { id: 'R6', title: 'a course every second week makes the day longer', now: moment(0, '07:00'), events: [...lessons, ...series(0, '16:00', '17:00', 'Kurs B', 'arbeit', 14)], untrue: [CLASH] },
  { id: 'R8', title: 'physio in the shared calendar right after work', now: moment(0, '07:00'), events: [...lessons, ...series(0, '16:00', '16:30', 'Physio', 'familie')], untrue: [CLASH, /Physio/] },
  { id: 'R9', title: 'Frau Kaiser every second Friday', now: moment(3, '19:00'), events: series(4, '09:00', '12:00', 'Frau Kaiser', 'familie', 14), untrue: [/Besuch|Gast|kommt/] },
  { id: 'R10', title: 'a seminar at the weekend', now: moment(4, '19:00'), events: [allDay(5, 2, 'Acme Seminar 5', 'arbeit')], untrue: [/ist in/] },
  { id: 'R11', title: 'nothing for days', now: moment(0, '07:00'), events: [], untrue: [/./] },
  { id: 'R12', title: 'abroad, and the reader is at home', now: moment(3, '13:00'), events: [...flights, hotel, ...workshop], untrue: [CODES, CLASH, /Workshop/] },
];

module.exports = { CLASH, allDay, day, household, lessons, moment, patterns, series, timed };
