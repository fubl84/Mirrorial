// The bins of the family, whether a calendar names the dates or somebody has entered them by hand (household.bins).

const { addDaysToKey, getEventDayKey, getLocalDateKey } = require('../time/zone');
const { isBins } = require('./entries');
const { BINS_BY_HAND, calendarOf } = require('./who');

const AHEAD = 8 * 7; // days. No rhythm is longer than eight weeks, so the next date of each bin that comes again is among them

// The dates and the colours, which the settings page works out in the same way. Both functions below get them as `rules`.
const loadBinRules = () => import('../settings/bins.mjs');

// "Papier Abholung" -> "Papier"
const binNameOf = ({ label }) => label.replace(/\s+(Abholung|Abfuhr|collection)$/i, '');

// Puts the dates that were entered by hand among the entries of the calendars. From here on they are bins like all others. It is
// only done for the brief: the calendars on the mirror and their list do not get them. What a calendar says about the same bin on
// the same day comes first, because the waste company knows whether it is cancelled.
const withBinsByHand = (events, { household, timeZone }, { now, rules: { collectionsOf, isSameBin } }) => {
  const today = getLocalDateKey(now, timeZone);
  const isBinOfCalendar = (event) => {
    const { role, info } = calendarOf(event.calendarId, household, event.calendarSummary);
    return role !== 'ignore' && event.status !== 'cancelled' && !event.declined && (info === 'bins' || isBins(event));
  };
  const known = events.filter(isBinOfCalendar).map((event) => ({ day: getEventDayKey(event, timeZone), title: event.title }));
  const byHand = collectionsOf(household.bins, today, addDaysToKey(today, AHEAD))
    .filter(({ name, day }) => !known.some((other) => other.day === day && isSameBin(other.title, name)));
  return [...events, ...byHand.map(({ id, name, day }) => ({
    id: `${BINS_BY_HAND}:${id}:${day}`,
    calendarId: BINS_BY_HAND,
    calendarSummary: '',
    status: 'confirmed',
    title: name,
    description: '',
    location: '',
    start: day,
    end: addDaysToKey(day, 1),
    isAllDay: true,
    isRecurring: false,
    recurringEventId: '',
    attendees: [],
  }))];
};

// For the part of the mirror that shows them: [{ day: '2027-01-07', name, color }], the next one first. The mirror counts the days
// itself, with its own clock.
//   entries  from readEntries()
const nextBins = (entries, { bins }, { now, timeZone, rules: { isSameBin, usualColorOf } }) => {
  const today = getLocalDateKey(now, timeZone);
  // The colour that the family has chosen also counts when a calendar names the date.
  const colorOf = (name) => (bins.find((bin) => bin.name === name) ?? bins.find((bin) => isSameBin(bin.name, name)))?.color || usualColorOf(name);
  return entries
    .filter((entry) => entry.kind.value === 'bins' && entry.role !== 'ignore' && !entry.hide && !entry.cancelled && entry.label && entry.day >= today)
    .map((entry) => ({ day: entry.day, name: binNameOf(entry), color: colorOf(binNameOf(entry)) }))
    .filter(({ day, name }, index, all) => index === all.findIndex((other) => other.day === day && isSameBin(other.name, name)))
    .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name)); // each week in the same order
};

module.exports = { binNameOf, loadBinRules, nextBins, withBinsByHand };
