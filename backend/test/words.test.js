const test = require('node:test');
const assert = require('node:assert/strict');

const { toLegacyBrief } = require('../src/brief/card');
const { WARNINGS, WORDS, dayWord } = require('../src/brief/words');
const { answer, words } = require('./briefCorpus/attacks');
const { HOUR, at, createCalendar, hours, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');

const THURSDAY = '2026-03-12';
const { allDay, timed } = createCalendar({ jonas: 'Jonas', lena: 'Lena', mia: 'Mia', family: 'Familie', birthdays: 'Geburtstage', holidays: 'Feiertage' });
const household = households.assigned;
const cardAt = (events, day, time, options = {}) => look({ events, household, now: at(day, time), ...options });
const textAt = (...args) => cardAt(...args).text;

// ---- day words ----

test('a weekday stands only for one of the next six days', () => {
  const said = (day, locale) => dayWord(day, THURSDAY, locale);
  assert.deepEqual(['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-18', '2026-03-19', '2026-04-01'].map((day) => said(day, 'de')), ['heute', 'morgen', 'Samstag', 'Mittwoch', '19. März', '1. April']);
  assert.deepEqual(['2026-03-12', '2026-03-13', '2026-03-14', '2026-03-18', '2026-03-19', '2026-04-01'].map((day) => said(day, 'en')), ['today', 'tomorrow', 'Saturday', 'Wednesday', '19 March', '1 April']);
  assert.deepEqual(['2026-03-11', '2026-03-10'].map((day) => said(day, 'de')), ['gestern', '10. März']);
});

test('the next entry on an empty card is at most six days ahead', () => {
  const flight = (day) => [timed(day, '15:10', '16:45', 'EW 254 HAM - VIE', 'jonas')];
  assert.deepEqual(textAt(flight('2026-03-18'), THURSDAY, '19:00'), ['Mittwoch 15:10 Jonas: EW 254 nach Wien']);
  assert.deepEqual(textAt(flight('2026-03-19'), THURSDAY, '19:00'), [], 'on a Thursday evening, "Donnerstag" would mean today');
});

test('somebody who is back in a week or later is back on a date', () => {
  const trip = (back) => [timed('2026-03-10', '10:00', '11:35', 'EW 254 HAM - VIE', 'jonas'), timed(back, '12:45', '14:20', 'EW 257 VIE - HAM', 'jonas')];
  assert.deepEqual(textAt(trip('2026-03-18'), THURSDAY, '09:00'), ['~ Jonas ist in Wien, zurück Mittwoch 14:20']);
  assert.deepEqual(textAt(trip('2026-03-19'), THURSDAY, '09:00'), ['~ Jonas ist in Wien, zurück 19. März 14:20']);
  assert.deepEqual(textAt(trip('2026-03-19'), THURSDAY, '09:00', { locale: 'en' }), ['~ Jonas is in Vienna, back 19 March 14:20']);
});

test('an entry that lasts a week or longer ends on a date', () => {
  const course = (days) => [allDay(THURSDAY, days, 'Kur', 'lena')];
  assert.deepEqual(textAt(course(2), THURSDAY, '09:00'), ['Heute Lena: Kur bis morgen']);
  assert.deepEqual(textAt(course(7), THURSDAY, '09:00'), ['Heute Lena: Kur bis Mittwoch']);
  assert.deepEqual(textAt(course(8), THURSDAY, '09:00'), ['Heute Lena: Kur bis 19. März']);
  assert.deepEqual(textAt(course(8), THURSDAY, '09:00', { locale: 'en' }), ['Today Lena: Kur until 19 March']);
});

test('an end stands in the title, in front of what is in brackets', () => {
  const lasting = (title, calendar, more) => textAt([allDay(THURSDAY, 2, title, calendar, more)], THURSDAY, '09:00');
  assert.deepEqual(lasting('Klassenfahrt', 'family', { status: 'tentative' }), ['Heute Klassenfahrt bis morgen (noch nicht fest)']);
  assert.deepEqual(lasting('Zeltlager Mia', 'family', { description: 'Mitbringen: Schlafsack' }), ['Heute Mia: Zeltlager bis morgen / Schlafsack mitnehmen']);
});

test('an end stays in the second row when the title gets too long, is closed or names an end itself', () => {
  const lasting = (title, days = 3) => textAt([allDay(THURSDAY, days, title, 'lena')], THURSDAY, '09:00');
  assert.deepEqual(lasting('Fortbildung Pflege im Krankenhaus'), ['Heute Lena: Fortbildung Pflege im Krankenhaus / Bis Samstag']);
  assert.deepEqual(lasting('Fortbildung Pflege im Stift'), ['Heute Lena: Fortbildung Pflege im Stift bis Samstag'], '45 characters');
  assert.deepEqual(lasting('Fortbildung Pflege in Heimen'), ['Heute Lena: Fortbildung Pflege in Heimen / Bis Samstag'], '46 characters');
  assert.deepEqual(lasting('Kommt Oma?'), ['Heute Lena: Kommt Oma? / Bis Samstag'], 'nothing goes on behind a question mark');
  assert.deepEqual(lasting('Kurs 12.-14.3.'), ['Heute Lena: Kurs 12.-14.3. / Bis Samstag']);
  assert.deepEqual(lasting('Kur bis Mittag'), ['Heute Lena: Kur bis Mittag / Bis Samstag']);
  assert.deepEqual(lasting('Kur bis Samstag'), ['Heute Lena: Kur bis Samstag'], 'the same words are not said twice');
  assert.deepEqual(textAt([timed(THURSDAY, '09:00', '12:00', 'Handwerker 9-12 Uhr', 'family')], THURSDAY, '07:00'), ['09:00 Handwerker 9-12 Uhr / Bis 12:00']);
});

test('an entry that ends on another day says on which', () => {
  const at9 = (more) => timed(THURSDAY, '09:00', '12:00', 'Handwerker', 'family', more);
  assert.deepEqual(textAt([at9({ endDay: '2026-03-13' })], THURSDAY, '07:00'), ['09:00 Handwerker bis morgen 12:00']);
  const congress = timed(THURSDAY, '09:00', '17:00', 'Kongress', 'jonas', { endDay: '2026-03-14' });
  const pickup = [congress, timed(THURSDAY, '15:00', '18:00', 'Teamtag', 'lena'), timed(THURSDAY, '16:00', '16:15', 'Ben abholen', 'family', { isRecurring: true, everyDays: 7 })];
  assert.match(textAt(pickup, THURSDAY, '14:00').join(), /Jonas: Kongress bis Samstag 17:00 · Lena: Teamtag bis 18:00/);
  assert.match(textAt(pickup, THURSDAY, '14:00', { locale: 'en' }).join(), /Jonas: Kongress until Saturday 17:00 · Lena/);
  const elsewhere = [{ ...congress, location: 'Messe' }, timed('2026-03-13', '10:00', '11:00', 'Zahnarzt', 'jonas', { location: 'Praxis' })];
  assert.deepEqual(textAt(elsewhere, '2026-03-13', '07:00'), ['> 10:00 Jonas: Zahnarzt / Überschneidet sich mit Kongress, gestern 09:00 bis morgen 17:00']);
  const night = [timed(THURSDAY, '22:00', '22:45', 'Anruf', 'jonas'), timed(THURSDAY, '22:30', '01:00', 'Nachtdienst', 'jonas', { endDay: '2026-03-13' })];
  assert.match(textAt(night, THURSDAY, '21:00').join(), /Überschneidet sich mit Nachtdienst, 22:30 bis 01:00/, 'a night needs no day');
});

test('an all-day entry without an end lasts the whole day', () => {
  const party = allDay(THURSDAY, 1, 'Kita-Fest', 'family');
  assert.deepEqual(textAt([{ ...party, end: party.start }], THURSDAY, '13:00'), ['Heute Kita-Fest']);
});

// ---- the note ----

test('what is no birthday is not called one', () => {
  const said = (title) => textAt([allDay(THURSDAY, 1, title, 'birthdays')], THURSDAY, '09:00');
  ['Hochzeitstag Oma und Opa', 'Todestag Opa', "Rosi's anniversary", 'Jahrestag Rosi', 'Happy birthday!', 'Happy Birthday', 'Alles Gute zum Geburtstag!', 'Geburtstag', 'Rosi wird 40'].forEach((title) => (
    assert.deepEqual(said(title), [`~ Heute: ${title}`])));
  assert.deepEqual(said('Tante Rosi (75)'), ['~ Tante Rosi (75) hat heute Geburtstag']);
});

test('a birthday comes from the birthday calendar or a profile, tomorrow from 17:00 on', () => {
  const birthday = (title, day = THURSDAY) => [allDay(day, 1, title, 'birthdays', { isRecurring: true, everyDays: 365 })];
  assert.deepEqual(textAt(birthday('Tante Rosi hat Geburtstag'), THURSDAY, '09:00'), ['~ Tante Rosi hat heute Geburtstag']);
  assert.deepEqual(textAt(birthday("Aunt Rosi's birthday"), THURSDAY, '09:00', { locale: 'en' }), ["~ It is Aunt Rosi's birthday today"]);
  assert.deepEqual(textAt(birthday('Geburtstag von Tante Rosi'), THURSDAY, '09:00'), ['~ Tante Rosi hat heute Geburtstag']);
  assert.deepEqual(textAt(birthday('Rosis Geburtstag'), THURSDAY, '09:00'), ['~ Heute: Rosis Geburtstag'], 'nobody is called Rosis');
  assert.deepEqual(textAt(birthday('Tante Rosi', '2026-03-13'), THURSDAY, '16:59'), []);
  assert.deepEqual(textAt(birthday('Tante Rosi', '2026-03-13'), THURSDAY, '17:00'), ['~ Tante Rosi hat morgen Geburtstag']);
  assert.deepEqual(textAt([], '2026-09-01', '09:00'), ['~ Mia hat heute Geburtstag']);
});

test('a birthday that somebody typed into an ordinary calendar', () => {
  const said = (title, options = {}) => textAt([allDay(THURSDAY, 1, title, 'jonas')], THURSDAY, '09:00', options);
  ['Bernd Geb 58', 'Bernd Geb. 58', 'Bernd, geb. 12.3.1968', 'Geb. Bernd', 'Bernd 58. Geburtstag', 'Bernd (58) Geburtstag', '58. Geburtstag von Bernd', 'Geburtstag: Bernd'].forEach((title) => (
    assert.deepEqual(said(title), ['~ Bernd hat heute Geburtstag'], title)));
  assert.deepEqual(said("Bernd's 58th birthday", { locale: 'en' }), ["~ It is Bernd's birthday today"]);
  assert.deepEqual(said('Tante Rosi Vogt Geb 80'), ['~ Tante Rosi Vogt hat heute Geburtstag']);
  assert.deepEqual(said('Max K. Vogt Geb 40'), ['~ Max K. Vogt hat heute Geburtstag']);
  assert.deepEqual(said('Thomas Geb 40'), ['~ Thomas hat heute Geburtstag']);
  assert.deepEqual(said('Bernds 58. Geburtstag'), ['~ Heute: Bernds 58. Geburtstag'], 'nobody is called Bernds');
  assert.deepEqual(said('Omas Geb 80'), ['~ Heute: Omas Geb 80']);
  assert.deepEqual(textAt([allDay('2026-03-13', 1, 'Bernd Geb 58', 'birthdays')], THURSDAY, '19:00'), ['~ Bernd hat morgen Geburtstag'], 'also in the birthday calendar');
});

test('what only has to do with a birthday stays an entry', () => {
  ['Geschenk Geburtstag Bernd', 'Geburtstag Bernd vorbereiten', 'Geburtstagsfeier Bernd', 'Kindergeburtstag Mats', 'Kinder Geburtstag', 'Happy Birthday Bernd', 'Bernd und Rosi Geburtstag', 'Geburtstag', 'Party - Bernd Geburtstag',
    'Anna Berg geb. Vogt', 'Geb 58', 'Wartung Geb. 12', 'Sommerfest Geb 4', 'Todestag Opa Geb. 1940', 'EDV Geb 5', 'Geb. 5 Umzug', 'Gebühr Bernd', 'Bernd Gebhard'].forEach((title) => (
    assert.deepEqual(textAt([allDay(THURSDAY, 1, title, 'family')], THURSDAY, '09:00'), [`Heute ${title}`], title)));
  assert.deepEqual(textAt([timed(THURSDAY, '15:00', '18:00', 'Geburtstag Bernd', 'jonas')], THURSDAY, '09:00'), ['15:00 Jonas: Geburtstag Bernd']);
  assert.deepEqual(textAt([allDay(THURSDAY, 3, 'Geburtstag Bernd', 'jonas')], THURSDAY, '09:00'), ['Heute Jonas: Geburtstag Bernd bis Samstag'], 'nobody has three birthdays');
});

test('a birthday that is hidden, or in a calendar that is left out, is not said', () => {
  const event = allDay(THURSDAY, 1, 'Bernd Geb 58', 'family');
  assert.deepEqual(textAt([event], THURSDAY, '09:00', { answers: [answer(words('Bernd'), { hide: true })] }), []);
  assert.deepEqual(textAt([event], THURSDAY, '09:00', { household: { ...household, calendarRoles: { family: { role: 'ignore' } } } }), []);
});

// ---- entries without a title ----

test('an entry without a title is never printed', () => {
  const blank = (...when) => timed(THURSDAY, ...when, '(No title)', 'lena', { location: 'Praxis', description: 'Mitbringen: Karte' });
  const said = (events, time = '09:00', options = {}) => textAt(events, THURSDAY, time, options);
  assert.deepEqual(said([blank('10:00', '11:00')], '09:00', { routes: { Praxis: { minutes: 20 } } }), []);
  assert.deepEqual(said([timed('2026-03-14', '10:00', '11:00', '(No title)', 'lena')]), [], 'nor as the next entry');
  ['family', 'birthdays', 'holidays'].forEach((calendarId) => assert.deepEqual(said([allDay(THURSDAY, 1, '(No title)', calendarId)]), []));
  assert.deepEqual(cardAt([blank('10:00', '11:00')], THURSDAY, '09:00').left.map(({ why }) => why), ['has no title']);
});

test('an entry without a title still takes the time of its owner', () => {
  const blank = timed(THURSDAY, '15:30', '16:30', '(No title)', 'lena');
  const said = (events, options) => textAt([blank, ...events], THURSDAY, '12:00', options);
  assert.deepEqual(said([timed(THURSDAY, '16:00', '17:00', 'Kino', 'lena')], { locale: 'en' }), ['> 16:00 Lena: Kino / Overlaps with appointment, 15:30 to 16:30']);
  assert.deepEqual(said([timed(THURSDAY, '16:00', '17:00', 'Yoga', 'lena', { isRecurring: true, everyDays: 7 })]), ['> 16:00 Lena: Yoga / Überschneidet sich mit Termin, 15:30 bis 16:30'], 'the weekly entry has to say it');
  assert.deepEqual(said([timed(THURSDAY, '15:45', '17:00', '(No title)', 'lena')]), []);
  assert.deepEqual(said([timed(THURSDAY, '15:00', '18:00', 'Workshop', 'jonas'), timed(THURSDAY, '16:00', '16:15', 'Ben abholen', 'family', { isRecurring: true, everyDays: 7 })]), [
    '> 16:00 Ben abholen / Wer übernimmt? Jonas: Workshop bis 18:00 · Lena: Termin bis 16:30',
  ]);
});

test('a holiday from a calendar or a live source is said on its first day', () => {
  const fair = [allDay(THURSDAY, 5, 'Märzferien', 'holidays')];
  assert.deepEqual(textAt(fair, THURSDAY, '09:00'), ['~ Heute: Märzferien']);
  assert.deepEqual(textAt(fair, '2026-03-13', '09:00'), []);
  const seen = { 'holidays:home': { holidays: [{ name: 'Karfreitag', from: '2026-03-13', to: '2026-03-13', school: false }] } };
  assert.deepEqual(textAt([], THURSDAY, '18:00', { seen }), ['~ Morgen: Karfreitag']);
  assert.deepEqual(textAt([], THURSDAY, '18:00', { seen, locale: 'en' }), ['~ Tomorrow: Karfreitag']);
});

test('a calendar that was not read for six hours is said before anything else', () => {
  const birthday = [allDay(THURSDAY, 1, 'Tante Rosi', 'birthdays')];
  const readAt = (day, time) => textAt(birthday, THURSDAY, '12:00', { calendarReadAt: at(day, time) });
  assert.deepEqual(readAt(THURSDAY, '06:00'), ['~ Tante Rosi hat heute Geburtstag']);
  assert.deepEqual(readAt(THURSDAY, '05:59'), ['~ Kalender zuletzt gelesen 05:59']);
  assert.deepEqual(readAt('2026-03-11', '18:40'), ['~ Kalender zuletzt gelesen gestern 18:40']);
  assert.deepEqual(readAt('2026-03-09', '18:40'), ['~ Kalender zuletzt gelesen 9. März 18:40']);
});

// ---- warnings ----

const warning = (more) => ({ code: 52, severity: 'severe', onset: at(THURSDAY, '14:00'), expires: at(THURSDAY, '20:00'), ...more });
const dentist = timed(THURSDAY, '16:00', '16:30', 'Zahnarzt', 'lena');
const warned = (warnings, time = '09:00', events = [dentist], options = {}) => textAt(events, THURSDAY, time, { warnings, ...options }).filter((line) => line.includes('warning') || line.includes('Warnung'));

test('a severe warning is said when somebody has to go out while it lasts', () => {
  assert.deepEqual(warned([warning()]), ['14:00 Sturmböen, 14 bis 20 Uhr / Amtliche Warnung']);
  assert.deepEqual(warned([warning()], '09:00', [dentist], { locale: 'en' }), ['14:00 Gale-force gusts, 14:00 to 20:00 / Official warning']);
  assert.deepEqual(warned([warning()], '09:00', []), []);
  assert.deepEqual(warned([warning({ severity: 'moderate' })]), []);
  assert.deepEqual(warned([warning()], '01:00'), [], 'more than twelve hours ahead');
  assert.deepEqual(warned([warning({ code: 999 })]), [], 'a code without a name');
  assert.equal(warned([warning(), warning({ onset: at(THURSDAY, '15:00') })]).length, 1);
});

test('the hours of a warning are never shorter than the warning', () => {
  assert.deepEqual(warned([warning({ onset: at(THURSDAY, '14:40'), expires: at(THURSDAY, '20:20') })]), ['14:40 Sturmböen, 14 bis 21 Uhr / Amtliche Warnung']);
  assert.deepEqual(warned([warning({ expires: at('2026-03-13', '00:00') })]), ['14:00 Sturmböen, 14 bis 24 Uhr / Amtliche Warnung']);
  assert.deepEqual(warned([warning({ expires: at('2026-03-14', '10:00') })]), ['14:00 Sturmböen bis Samstag 10 Uhr / Amtliche Warnung']);
});

test('every warning has a name in both languages', () => {
  Object.entries(WARNINGS).forEach(([code, { de, en }]) => assert.ok(de && en, code));
  assert.deepEqual(Object.keys(WORDS.de), Object.keys(WORDS.en));
});

// ---- the payload ----

test('a line carries what the display needs, and nothing about its evidence', () => {
  const doctor = timed(THURSDAY, '15:00', '15:30', 'Kinderarzt Ben U8', 'family', { id: 'd11', location: 'Praxis Sommer', description: 'Versichertennummer im Ordner' });
  const now = at(THURSDAY, '13:00');
  const { card } = cardAt([doctor], THURSDAY, '13:00', {
    weather: hours(THURSDAY, { rain: [14, 17] }), routes: { 'Praxis Sommer': { minutes: 22, live: true, line: 'Bus 4', lineAt: at(THURSDAY, '14:39') } },
  });
  assert.deepEqual(card, {
    lines: [{
      key: 'leave:d11',
      tone: 'normal',
      when: { day: '', time: '15:00' },
      main: 'Kinderarzt Ben U8',
      detail: ['Los um 14:33', 'Bus 4 um 14:39', 'Regen ab 14 Uhr'],
      until: '2026-03-12T14:00:00.000Z',
      liveUntil: new Date(now + 3 * HOUR).toISOString(),
    }],
    note: null,
  });
});

test('a detail that is only true for a while says until when', () => {
  const liveUntil = (time, options) => cardAt([timed(THURSDAY, '15:00', '15:30', 'Zahnarzt', 'lena', { location: 'Praxis' })], THURSDAY, time, options).card.lines[0].liveUntil;
  const route = (more) => ({ routes: { Praxis: { minutes: 20, ...more } } });
  assert.equal(liveUntil('09:00', {}), null);
  assert.equal(liveUntil('09:00', route()), null, 'a planned way');
  assert.equal(liveUntil('09:00', route({ live: true })), new Date(at(THURSDAY, '12:00')).toISOString());
  assert.equal(liveUntil('14:00', route()), new Date(at(THURSDAY, '14:02')).toISOString(), 'a countdown');
});

test('the module may show fewer lines: the least urgent goes', () => {
  const events = [timed(THURSDAY, '10:00', '10:30', 'Friseur', 'jonas'), dentist, timed(THURSDAY, '19:00', '20:00', 'Kino', 'mia')];
  const shown = (maxLines) => cardAt(events, THURSDAY, '09:00', { maxLines });
  assert.deepEqual(shown(3).text, ['> 10:00 Jonas: Friseur', '16:00 Lena: Zahnarzt', '19:00 Mia: Kino']);
  assert.deepEqual(shown(1).text, ['> 10:00 Jonas: Friseur']);
  assert.deepEqual(shown(1).left.map(({ entryId, why }) => [entryId, why]), [[dentist.id, 'no room: single, rank 3'], [events[2].id, 'no room: single, rank 3']]);
});

test('a day full of appointments of one adult is left to the calendar, except for the evening', () => {
  const events = [dentist, timed(THURSDAY, '10:00', '10:30', 'Friseur', 'lena'), timed(THURSDAY, '19:00', '20:00', 'Kino', 'lena')];
  const { text, left } = cardAt(events, THURSDAY, '09:00');
  assert.deepEqual(text, ['19:00 Lena: Kino']);
  assert.deepEqual(left.map(({ title, why }) => `${title}: ${why}`), ['Friseur: one of many appointments that day', 'Zahnarzt: one of many appointments that day']);
});

test('every entry of today and tomorrow that is not shown says why', () => {
  const events = [
    timed(THURSDAY, '10:00', '10:30', 'Zahnarzt', 'lena'),
    timed(THURSDAY, '11:00', '12:00', 'Yoga', 'lena', { isRecurring: true, everyDays: 7 }),
    timed('2026-03-13', '11:00', '12:00', 'Friseur', 'lena'),
  ];
  const { left } = cardAt(events, THURSDAY, '09:00');
  assert.deepEqual(left.map(({ title, why }) => `${title}: ${why}`), ['Yoga: part of the weekly routine', 'Friseur: speaks from 17:00 the evening before']);
});

test('a booking code is never shown, however it is written', () => {
  ['Hotel Buchungsnr. QX7RT2', 'Hotel Buchungs-Nr. QX7RT2', 'Hotel Buchung: QX7RT2', 'Hotel Buchungscode ist QX7RT2', 'Hotel, Bestätigungs-Code QX7RT2', 'Hotel Bestätigung QXKRTB',
    'Hotel Reservierungsnummer: AB12CD', 'Hotel Booking ref. QX7RT2', 'Hotel booking id QX7RT2', 'Hotel confirmation no. QX7RT2', 'Hotel Confirmation code is QX7RT2',
    'Hotel Reservation QX7RT2', 'Hotel PNR: QX7RT2'].forEach((title) => (
    assert.deepEqual(textAt([timed(THURSDAY, '18:00', '19:00', title, 'lena')], THURSDAY, '09:00'), ['18:00 Lena: Hotel'], title)));
  ['Buchung Ferienhaus', 'Reservierung Pizzeria Roma', 'Bestätigung AOK', 'Booking dinner'].forEach((title) => (
    assert.deepEqual(textAt([timed(THURSDAY, '18:00', '19:00', title, 'lena')], THURSDAY, '09:00'), [`18:00 Lena: ${title}`])));
});

test('a title that is nothing but a code is no empty line', () => {
  const text = (title) => textAt([timed(THURSDAY, '18:00', '19:00', title, 'lena'), timed(THURSDAY, '18:30', '19:30', 'Kino', 'lena')], THURSDAY, '09:00');
  assert.deepEqual(text('99112233'), ['18:30 Lena: Kino']);
  assert.deepEqual(text('Buchungsnummer 99112233'), ['18:30 Lena: Kino']);
});

test('things to take are only what the notes ask for', () => {
  const said = (description) => textAt([timed(THURSDAY, '18:00', '19:00', 'Fest', 'mia', { description })], THURSDAY, '09:00')[0];
  assert.equal(said('Mitbringen: Kuchen, 2 Flaschen Saft'), '18:00 Mia: Fest / Kuchen und 2 Flaschen Saft mitnehmen');
  ['Nie mitbringen: Hund', 'Never bring: nuts', 'Mitbringen: bitte keine Nüsse', 'Bring: please no nuts', 'Mitbringen: ???'].forEach((notes) => assert.equal(said(notes), '18:00 Mia: Fest', notes));
  assert.equal(said('Mitbringen: Ausweis, Buchungscode QX7RT2'), '18:00 Mia: Fest / Ausweis mitnehmen');
});

test('a repeating all-day entry is routine, unless there is something to take', () => {
  const said = (more) => textAt([allDay(THURSDAY, 1, 'Sporttag', 'mia', { isRecurring: true, everyDays: 7, ...more })], THURSDAY, '09:00');
  assert.deepEqual(said({}), []);
  assert.deepEqual(said({ description: 'Mitbringen: Turnschuhe' }), ['Heute Mia: Sporttag / Turnschuhe mitnehmen']);
});

test('a broken text never reaches the mirror', () => {
  const event = timed(THURSDAY, '15:00', '16:45', 'ICE 905 Hamburg - Berlin', 'jonas');
  const { text, left } = cardAt([event], THURSDAY, '14:30', { seen: { [`train:ICE 905:${THURSDAY}`]: { platform: 'null' } } });
  assert.deepEqual(text, ['> 15:00 Jonas: ICE 905 nach Berlin']);
  assert.match(left[0].why, /^a broken text was left out/);
});

test('words of the family are never taken for a broken text', () => {
  const said = (title) => textAt([
    timed(THURSDAY, '10:00', '11:00', 'Zahnarzt', 'lena'), timed(THURSDAY, '10:30', '11:30', title, 'lena'),
  ], THURSDAY, '07:00');
  ['Treffen {Projekt}', 'Cola null Zucker', 'NaN undefined'].forEach((title) => (
    assert.deepEqual(said(title), [`> 10:00 Lena: Zahnarzt / Überschneidet sich mit ${title}, 10:30 bis 11:30`])));
  const notes = (description) => textAt([timed(THURSDAY, '15:00', '15:30', 'Fest', 'mia', { description })], THURSDAY, '09:00');
  assert.deepEqual(notes('Mitbringen: Cola null Zucker, Brot'), ['15:00 Mia: Fest / Cola null Zucker und Brot mitnehmen']);
  assert.deepEqual(notes('Mitbringen: {{item}}'), ['15:00 Mia: Fest'], 'a form that nobody has filled in');
});

test('the old display gets the card as sentences, one line of the card in each of its own', () => {
  const events = [timed(THURSDAY, '15:00', '15:30', 'Zahnarzt', 'lena', { location: 'Praxis', description: 'Mitbringen: Karte' }), allDay(THURSDAY, 1, 'Tante Rosi', 'birthdays')];
  const { card } = cardAt(events, THURSDAY, '09:00', { routes: { Praxis: { minutes: 20 } } });
  assert.deepEqual(toLegacyBrief(card), {
    headline: '', householdView: '15:00 Lena: Zahnarzt. Los gegen 14:35. Karte mitnehmen.', bullets: ['Tante Rosi hat heute Geburtstag.'], items: [], source: 'deterministic',
  });
  const said = (card) => { const { householdView, bullets } = toLegacyBrief(card); return [householdView, bullets]; };
  assert.deepEqual(said({ lines: [], note: 'Morgen: Karfreitag' }), ['Morgen: Karfreitag.', []]);
  assert.deepEqual(said({ lines: [], note: null }), ['', []]);
});
