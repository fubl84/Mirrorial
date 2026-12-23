// Which entries others are asked about: a map, a timetable, an airport. Pure.
//
// The entries are read once more without the calendars of work that stay in the house. So a way or a delay of what stands only
// there is never asked for, and what stands in the calendar of the family as well is asked for as if it stood only there.

const { staysInHouse } = require('./privacy');
const { calendarOf } = require('./who');

//   entries  all entries of the brief
//   read     (events) -> entries
//   -> { asked, silent }
//      asked   entries that others may be asked about, with the ids of `entries`
//      silent  the rest. Nobody is asked about them, but who is there does not start at home
const splitByLeaving = ({ entries, events, household, read }) => {
  const open = events.filter((event) => !staysInHouse(calendarOf(event.calendarId, household, event.calendarSummary)));
  if (open.length === events.length) return { asked: entries, silent: [] };
  const wholeOf = ({ ids }) => entries.find((entry) => entry.ids.some((id) => ids.includes(id)));
  const asked = read(open).map((entry) => ({ ...entry, id: wholeOf(entry)?.id ?? entry.id }));
  const known = new Set(asked.map(({ id }) => id));
  return { asked, silent: entries.filter(({ id }) => !known.has(id)) };
};

module.exports = { splitByLeaving };
