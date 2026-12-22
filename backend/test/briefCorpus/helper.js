// Runs the brief on invented calendars and turns the card into short texts:
//   "> 10:00 Mia: Schwimmen / Mitnehmen: Badesachen, Handtuch"   > = accent colour, / = second row, · = next clause
//   "~ Jonas ist in Wien, zurück Freitag 14:20"                  ~ = the dim note

const { addDaysToKey } = require('../../src/time/zone');
const { composeCard } = require('../../src/brief/card');
const { readEntries, wallTime } = require('../../src/brief/entries');
const { collectRules } = require('../../src/brief/entryRules');

const TIME_ZONE = 'Europe/Berlin';
const HOUR = 3600000;

const at = (day, time, timeZone = TIME_ZONE) => wallTime(day, time, timeZone);

// Writes events as the calendar sync delivers them. names: calendar id -> name, days: 'YYYY-MM-DD', times: 'HH:MM'.
const createCalendar = (names) => {
  let count = 0;
  const event = (title, start, end, calendarId, more) => {
    count += 1;
    return {
      id: `e${count}`, status: 'confirmed', title, start, end, isAllDay: false, calendarId, calendarSummary: names[calendarId] || calendarId,
      location: '', description: '', attendees: [], isRecurring: false, recurringEventId: '', ...more,
    };
  };
  return {
    timed: (day, from, to, title, calendarId, { endDay = day, ...more } = {}) => (
      event(title, new Date(at(day, from)).toISOString(), new Date(at(endDay, to)).toISOString(), calendarId, more)),
    allDay: (day, days, title, calendarId, more = {}) => event(title, day, addDaysToKey(day, days), calendarId, { isAllDay: true, ...more }),
  };
};

const live = (now, value, more = {}) => ({ status: 'live', approximate: false, source: 'test', observedAt: now, validUntil: now + 3 * HOUR, value, ...more });

// One value per hour for two days. rain and snow: [from, to] in hours since 00:00 of the day.
const hours = (day, { rain = [0, 0], snow = [0, 0] } = {}, timeZone = TIME_ZONE) => Array.from({ length: 48 }, (_, index) => {
  const isIn = ([from, to]) => index >= from && index < to;
  return { t: at(day, '00:00', timeZone) + index * HOUR, mm: isIn(rain) ? 1.1 : 0, prob: isIn(rain) || isIn(snow) ? 85 : 5, snow: isIn(snow) ? 0.5 : 0 };
});

//   routes  { [place as in the calendar]: { minutes, live?, line?, lineAt?, mode? } }
//   seen    { [key of a train or flight]: value, or a whole LiveValue }
const liveValues = (entries, { now, weather, warnings, routes = {}, seen = {} }) => ({
  ...(weather && { 'hours:home': live(now, { hours: weather }) }),
  ...(warnings && { 'alerts:home': live(now, { warnings }) }),
  ...Object.fromEntries(entries.filter((entry) => routes[entry.place.value]).map((entry) => {
    const { live: isLive = false, mode = 'public_transport', ...way } = routes[entry.place.value];
    return [`route:${entry.id}`, live(now, { mode, ...way }, { status: isLive ? 'live' : 'scheduled' })];
  })),
  ...Object.fromEntries(Object.entries(seen).map(([key, value]) => [key, live(now, value.value || value, value.value && value)])),
});

//   answers      EntryRules as the admin stores them
//   lists        the old word lists
// The calendar sync does not say yet how often an entry repeats. Without a word about it, it is weekly.
const look = ({ events, household, answers = [], lists = {}, now, timeZone = TIME_ZONE, locale = 'de', readings, moved, lastWeek, cancelledIds, lateBy, calendarReadAt, maxLines, isOff, routineIsSingle, ...sources }) => {
  const rules = collectRules({ eventHintRules: answers, rules: lists, members: household.members });
  const known = events.map((event) => ({ ...event, everyDays: event.isRecurring ? event.everyDays ?? 7 : undefined }));
  const entries = readEntries({ events: known, household, rules, readings, moved, routineIsSingle, timeZone, now });
  const card = composeCard({ entries, household, live: liveValues(entries, { now, ...sources }), lastWeek, cancelledIds, lateBy, calendarReadAt, maxLines, isOff, now, timeZone, locale });
  return { ...card, entries, rules, text: textOf(card.card) };
};

// As the display joins them: a question is followed by a space only.
const joined = (detail) => detail.join(' · ').replaceAll('? · ', '? ');
const textOf = ({ lines, note }) => [
  ...lines.map(({ tone, when, main, detail }) => (
    `${tone === 'act' ? '> ' : ''}${[when.day, when.time, main].filter(Boolean).join(' ')}${detail.length ? ` / ${joined(detail)}` : ''}`)),
  ...(note ? [`~ ${note}`] : []),
];

module.exports = { HOUR, TIME_ZONE, at, createCalendar, hours, live, look, textOf };
