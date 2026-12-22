// The cards of briefTrial.js --words: the looks of the invented week and of the four days of the design, and more days on
// which a line has a lot to say. All of them are made by the software of the server.

const { at, createCalendar, hours, look } = require('../../test/briefCorpus/helper');
const { DAYS, eventsIn, household } = require('../../test/briefCorpus/days');
const { households } = require('../../test/briefCorpus/scenarios');
const week = require('../../test/briefCorpus/week');

const LOOKS = ['07:00', '13:00', '19:00'];
const MORE_LOOKS = [['2026-03-17', '14:00'], ['2026-03-17', '14:30'], ['2026-03-25', '07:30'], ['2026-03-25', '08:30']]; // shortly before somebody leaves
const DAY = '2026-03-17';
const NEXT = '2026-03-18';

const { allDay, timed } = createCalendar({ family: 'Familie', jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', mia: 'Mia' });

// Each one is a moment, the events of the day and what is known about the first event.
//   reads  what stood in the notes, as the reader model gives it
//   way    see look() in the helper of the corpus
const FULL_LINES = [
  { now: '07:00', events: [timed(DAY, '08:15', '13:00', 'Wandertag Mia', 'family')], reads: { bring: ['Regenkleidung', 'Lunchpaket'], meet: '07:45' } },
  { now: '08:00', events: [timed(DAY, '10:00', '11:30', 'Fußballspiel Ben', 'family', { location: 'Sportplatz Nord' })], reads: { bring: ['Schienbeinschoner'], meet: '09:15' }, way: { minutes: 25 } },
  { now: '13:00', events: [timed(DAY, '15:00', '15:30', 'Kinderarzt Ben', 'family', { location: 'Osterstraße 20' })], reads: { bring: ['Gelbes Heft', 'Impfpass'] }, way: { minutes: 22 }, rain: [14, 17] },
  { now: '19:00', events: [timed(NEXT, '08:30', '13:00', 'Sportfest Mia', 'family')], reads: { bring: ['Sonnencreme', 'Trinkflasche'], meet: '08:15' } },
  { now: '14:20', events: [timed(DAY, '15:00', '16:00', 'Zahnarzt', 'lena', { location: 'Praxis am Markt' })], reads: { bring: ['Bonusheft'] }, way: { minutes: 18, live: true, line: 'Bus 3', lineAt: at(DAY, '14:42') } },
  { now: '07:00', events: [timed(DAY, '09:30', '15:00', 'Skikurs Mia', 'family')], reads: { bring: ['Helm', 'Brille', 'Handschuhe'], meet: '09:00' } },
  { now: '16:00', events: [timed(DAY, '18:00', '21:00', 'Grillabend', 'family')], reads: { bring: ['Würstchen'], outdoor: true }, rain: [19, 22] },
  { now: '19:00', events: [timed(NEXT, '07:15', '08:00', 'Blutabnahme', 'jonas', { location: 'Labor Mitte' })], reads: { bring: ['Versichertenkarte'] }, way: { minutes: 20 } },
  { now: '16:10', events: [timed(DAY, '17:00', '18:00', 'Schwimmen Ben', 'family', { location: 'Hallenbad' })], reads: { bring: ['Badesachen', 'Handtuch'] }, way: { minutes: 15 } },
  { now: '07:00', events: [timed(DAY, '09:00', '14:00', 'Flohmarkt', 'lena')], reads: { bring: ['Klapptisch', 'Wechselgeld'], meet: '08:30', outdoor: true }, rain: [11, 13] },
  { now: '07:00', events: [timed(DAY, '14:00', '15:00', 'Vorstellungsgespräch', 'lena', { location: 'Neuer Wall 10' })], reads: { bring: ['Zeugnisse'], meet: '13:45' }, way: { minutes: 28 } },
  { now: '13:00', events: [timed(DAY, '16:00', '16:15', 'Ben abholen', 'family'), timed(DAY, '15:00', '17:30', 'Budget', 'jonas_work'), timed(DAY, '15:30', '18:00', 'Fortbildung', 'lena')] },
  { now: '19:00', events: [timed(NEXT, '19:00', '20:30', 'Elternabend 3b', 'family'), timed(NEXT, '19:30', '21:00', 'Volleyball', 'jonas')], reads: { bring: ['Stift'] } },
  { now: '07:00', events: [timed(DAY, '17:00', '18:30', 'Judo Mia', 'mia')], reads: { bring: ['Gürtel'], meet: '16:45' }, movedFrom: '16:00' },
  { now: '09:00', events: [timed(DAY, '11:00', '12:00', 'Friseur', 'lena', { location: 'Salon Schick' })], way: { minutes: 12 }, rain: [10, 12] },
  { now: '19:00', events: [allDay(NEXT, 2, 'Zeltlager Mia', 'family')], reads: { bring: ['Schlafsack', 'Taschenlampe'] } },
  { now: '07:00', events: [allDay(DAY, 1, 'Waldtag Ben', 'family')], reads: { bring: ['Matschhose', 'Gummistiefel'] }, rain: [9, 12] },
  { now: '12:00', events: [timed(DAY, '14:30', '16:00', 'Museum', 'family', { location: 'Kunsthalle' })], reads: { bring: ['Eintrittskarten'], meet: '14:15' }, way: { minutes: 26 } },
  { now: '15:30', events: [timed(DAY, '16:30', '17:30', 'Klavier Mia', 'family', { location: 'Musikschule' })], reads: { bring: ['Noten'] }, way: { minutes: 14, live: true, line: 'Bus 20', lineAt: at(DAY, '16:15') }, rain: [16, 18] },
  { now: '19:00', events: [timed(NEXT, '08:00', '12:00', 'Schulausflug Mia', 'family')], reads: { bring: ['Fahrkarte', 'Frühstück'], meet: '07:40' }, movedFrom: '08:30' },
  { now: '10:00', events: [timed(DAY, '12:30', '13:30', 'Mittagessen mit Karl', 'jonas', { location: 'Hafenkantine' })], way: { minutes: 19, live: true, line: 'U3', lineAt: at(DAY, '12:11') }, rain: [12, 15] },
  { now: '18:40', events: [timed(DAY, '20:00', '22:00', 'Konzert', 'lena', { location: 'Laeiszhalle' })], reads: { bring: ['Karten'], meet: '19:30' }, way: { minutes: 30 } },
  { now: '07:00', events: [timed(DAY, '09:00', '10:00', 'Impftermin Ben', 'family', { location: 'Praxis Sommer' })], reads: { bring: ['Impfpass'] }, way: { minutes: 11 }, rain: [6, 10] },
  { now: '19:00', events: [timed(NEXT, '06:30', '07:30', 'Laufen mit Karl', 'jonas')], reads: { bring: ['Stirnlampe'], meet: '06:15' } },
  { now: '13:00', events: [timed(DAY, '17:30', '18:30', 'Laternenumzug', 'family')], reads: { bring: ['Laterne'], meet: '17:15', outdoor: true }, rain: [16, 18] },
  { now: '15:45', events: [timed(DAY, '17:00', '18:00', 'Chorprobe', 'lena', { location: 'Gemeindehaus' })], reads: { bring: ['Noten', 'Bleistift'] }, way: { minutes: 24, live: true, line: 'U2', lineAt: at(DAY, '16:36') } },
  { now: '07:00', events: [timed(DAY, '15:00', '17:00', 'Kindergeburtstag Mia', 'family', { location: 'Kletterhalle' })], reads: { bring: ['Turnschuhe', 'Geschenk'] }, way: { minutes: 35 }, movedFrom: '14:00' },
  { now: '19:00', events: [timed(NEXT, '09:00', '12:00', 'Zoo mit Oma Gerda', 'family')], reads: { bring: ['Brote'], meet: '08:45' }, movedFrom: '10:00' },
  { now: '12:10', events: [timed(DAY, '13:00', '14:00', 'Passfoto', 'jonas', { location: 'Fotoladen' })], reads: { bring: ['Ausweis'] }, way: { minutes: 16 }, rain: [12, 14] },
  { now: '07:00', events: [timed(DAY, '10:00', '12:00', 'Picknick', 'family')], reads: { bring: ['Decke', 'Obst'], outdoor: true }, rain: [11, 14] },
];

const fullLine = ({ now, events, reads, way, rain, movedFrom }) => {
  const [first] = events;
  return {
    events,
    household: households.assigned,
    now: at(DAY, now),
    readings: new Map(reads ? [[first.id, { bring: [], meet: null, outdoor: false, who: [], namesake: false, ...reads }]] : []),
    routes: way ? { [first.location]: way } : {},
    weather: hours(DAY, { rain }),
    moved: movedFrom ? new Map([[first.id, { from: at(getDay(first), movedFrom) }]]) : undefined,
  };
};
const getDay = ({ start }) => start.slice(0, 10);

// What stands on the mirror, as a person reads it: [{ name, lines: [{ text, more: [clause] }], note }]
const cards = () => {
  const looks = [
    ...Array.from({ length: 7 }, (_, index) => LOOKS.map((time) => ({ name: `week ${week.day(index)} ${time}`, events: week.events, household: households.assigned, now: at(week.day(index), time), routes: week.routes }))).flat(),
    ...DAYS.flatMap(({ day, sources }) => LOOKS.map((time) => ({ name: `day ${day} ${time}`, events: eventsIn('de'), household, now: at(day, time), ...sources(time) }))),
    ...MORE_LOOKS.map(([day, time]) => ({ name: `day ${day} ${time}`, events: eventsIn('de'), household, now: at(day, time), ...DAYS.find((each) => each.day === day).sources(time) })),
    ...FULL_LINES.map((each, index) => ({ name: `line ${index + 1}`, ...fullLine(each) })),
  ];
  const all = looks.map(({ name, ...options }) => {
    const { lines, note } = look(options).card;
    return { name, lines: lines.map(({ when, main, detail }) => ({ text: [when.day, when.time, main].filter(Boolean).join(' '), more: detail })), note: note ?? '' };
  }).filter(({ lines, note }) => lines.length || note);
  const textOf = ({ lines, note }) => JSON.stringify([lines, note]);
  return all.filter((card, index) => all.findIndex((other) => textOf(other) === textOf(card)) === index);
};

module.exports = { cards };
