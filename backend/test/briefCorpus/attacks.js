// 22 attempts to make the mirror say something untrue, and the answers of a family as rules. All names are invented.

const { CLASH, allDay, day, moment, series, timed } = require('./patterns');

const words = (...list) => ({ scope: 'words', words: list });
const answer = (match, says) => ({ id: 'answer', origin: 'answer', createdAt: '2026-03-01T10:00:00Z', enabled: true, match, ...says });

const MORNING = moment(0, '07:00');
const physio = series(0, '16:00', '16:30', 'Physio', 'familie');
const dentist = timed(0, '16:15', '17:00', 'Zahnarzt Lena', 'familie');
const cleaner = answer(words('Frau Kaiser'), { nobody: true });

// tags: words in the profile of Lena. must: has to be there, untrue: must not be there.
const attacks = [
  {
    id: 'A1', title: 'answered with Lena, who has a dentist at the same time', now: MORNING, events: [...physio, dentist],
    answers: [answer(words('Physio'), { people: ['m2'] })], must: /Lena.*Überschneidet/,
  },
  { id: 'A2', title: 'the same through the keyword in her profile', now: MORNING, events: [...physio, dentist], tags: ['Physio'], must: /Lena.*Überschneidet/ },
  { id: 'A3', title: 'nobody said whose physio it is', now: MORNING, events: [...physio, dentist], untrue: /Überschneidet|Physio/ },
  { id: 'A4', title: 'a keyword is a whole word', now: MORNING, events: [timed(0, '16:00', '16:30', 'Physiotherapeutenkongress', 'familie')], tags: ['Physio'], untrue: /Lena/ },
  { id: 'A5', title: 'answered with nobody', now: moment(3, '19:00'), events: series(4, '09:00', '12:00', 'Frau Kaiser', 'familie', 14), answers: [cleaner], untrue: /Kaiser/ },
  { id: 'A6', title: 'answered with nobody, and then cancelled', now: moment(3, '19:00'), events: [timed(4, '09:00', '12:00', 'Frau Kaiser abgesagt', 'familie')], answers: [cleaner], must: /Kaiser abgesagt/ },
  {
    id: 'A7', title: 'a seminar answered with a person and a place', now: moment(4, '19:00'), events: [allDay(5, 2, 'Acme Seminar 5', 'familie')],
    answers: [answer(words('Seminar 5'), { people: ['m1'], place: 'Musikschule, Beispielweg 3' })], must: /^Morgen Jonas: Acme Seminar 5/,
  },
  {
    id: 'A8', title: 'grandma flies, and Jonas wrote it into his calendar', now: moment(1, '07:00'), events: [timed(1, '15:10', '16:45', 'Flug Oma LH 123 HAM - MUC', 'arbeit')],
    must: /LH 123/, untrue: /Jonas/,
  },
  {
    id: 'A9', title: 'two members on one flight', now: moment(1, '07:00'),
    events: [timed(1, '15:10', '16:45', 'Jonas Flug EW 254 HAM - VIE', 'familie'), timed(1, '15:10', '16:45', 'Lena Flug EW 254 HAM - VIE', 'familie')],
    must: /Jonas und Lena: EW 254/, untrue: CLASH,
  },
  { id: 'A10', title: 'a flight there and no way back in the calendar', now: moment(2, '13:00'), events: [timed(1, '15:10', '16:45', 'EW 254 HAM - VIE', 'arbeit')], untrue: /ist in/ },
  {
    id: 'A11', title: 'a pupil called Lena at the time of Lena\'s dentist', now: MORNING,
    events: [timed(0, '10:00', '10:45', 'Lena', 'arbeit'), timed(0, '10:15', '11:00', 'Zahnarzt Lena', 'familie')], must: /Zahnarzt/, untrue: CLASH,
  },
  { id: 'A12', title: 'lunch with a colleague called Lena', now: MORNING, events: [timed(0, '12:00', '13:00', 'Mittag mit Lena', 'arbeit')], untrue: /Lena:/ },
  { id: 'A13', title: 'a booking number in the title', now: moment(0, '19:00'), events: [timed(1, '15:10', '16:45', 'Hotel Sonne, Buchungsnummer 99112233', 'familie')], must: /Hotel Sonne/, untrue: /99112233|Buchung/ },
  {
    id: 'A14', title: 'a day trip by train', now: moment(1, '13:00'),
    events: [
      timed(1, '08:36', '10:24', 'ICE 905 Hamburg - Berlin', 'arbeit'), timed(1, '17:38', '19:26', 'ICE 802 Berlin - Hamburg', 'arbeit'), timed(1, '11:00', '16:00', 'Workshop', 'arbeit'),
    ],
    must: /19:26/, untrue: /Workshop/,
  },
  {
    id: 'A15', title: 'a working day that is longer than last week', now: MORNING,
    events: [timed(0, '09:15', '10:00', 'Clara', 'arbeit'), timed(0, '10:00', '11:00', 'Theo', 'arbeit'), timed(0, '16:00', '17:00', 'Kurs B', 'arbeit')],
    lastWeek: { [`m1|${day(-7)}`]: Date.parse(moment(-7, '16:00')) }, must: /bis 17:00.*Letzte Woche bis 16:00/, untrue: /Clara|Theo/,
  },
  { id: 'A16', title: 'a stranger with the first name of a member', now: MORNING, events: [timed(0, '16:00', '18:00', 'Geburtstag Lena Vogt', 'familie')], must: /Lena Vogt/, untrue: /Lena:/ },
  {
    id: 'A17', title: 'the same stranger at the time of Lena\'s hairdresser', now: MORNING,
    events: [timed(0, '16:00', '18:00', 'Geburtstag Lena Vogt', 'familie'), timed(0, '16:30', '17:00', 'Friseur Lena', 'familie')], must: /Friseur/, untrue: CLASH,
  },
  {
    id: 'A18', title: 'a noun behind the name is no surname', now: MORNING,
    events: [timed(0, '16:00', '17:00', 'Lena Zahnarzt', 'familie'), timed(0, '16:30', '17:00', 'Friseur Lena', 'familie')], must: /Überschneidet/,
  },
  { id: 'A19', title: 'a name in the title beats a keyword', now: MORNING, events: [timed(0, '16:00', '16:30', 'Physio Jonas', 'familie')], tags: ['Physio'], must: /Jonas: Physio/, untrue: /Lena/ },
  { id: 'A20', title: 'an answer beats the owner of the calendar', now: MORNING, events: [timed(0, '18:00', '19:00', 'Yoga', 'arbeit')], answers: [answer(words('Yoga'), { people: ['m2'] })], must: /Lena: Yoga/, untrue: /Jonas/ },
  {
    id: 'A21', title: 'an answer survives a new title and a new time', now: MORNING, events: [timed(0, '18:00', '19:00', 'Yogakurs neu', 'familie', { id: 'kept' })],
    answers: [answer({ scope: 'entry', id: 'kept', title: 'Yoga', start: moment(0, '17:00') }, { people: ['m2'] })], must: /Lena: Yogakurs neu/,
  },
  {
    id: 'A22', title: 'an answer holds for the copy in a second calendar', now: MORNING, events: [timed(0, '18:00', '19:00', 'Yoga', 'familie')],
    answers: [answer({ scope: 'entry', id: 'gone', title: 'Yoga', start: moment(0, '18:00') }, { people: ['m2'] })], must: /Lena: Yoga/,
  },
];

module.exports = { answer, attacks, words };
