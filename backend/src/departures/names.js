// Names of stops and of where a line goes, as somebody who lives there says them. "Bremen Hauptbahnhof", "Bremen Hbf" and
// "Hauptbahnhof (Bremen)" are the same stop, and with the next timetable a name can come in another of these forms.

const { foldStation } = require('../live/places');

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "Bremen Am Stern" -> "Am Stern", but "Bremen-Farge" and "Bremen" stay.
const withoutTown = (name, town) => {
  if (!town) return name;
  const word = escaped(town);
  const rest = name.replace(new RegExp(`^${word}(?:,| -)?(?=\\s)|,\\s*${word}$|\\s*\\(${word}\\)`, 'iu'), '').trim();
  return /^[\p{L}\p{N}]/u.test(rest) ? rest : name;
};

// Timetables of Berlin put an S and a U before the name. In Austin the S is the south.
const withoutMark = (name, zone) => (zone === 'Europe/Berlin' ? name.replace(/^(?:S\+U|S|U) (.+?)(?: Bhf)?(?=$| \()/u, '$1') : name);

//   about  { town, zone } of the stop
const stopName = (name, { town, zone }) => withoutTown(withoutMark(name, zone), town);
const stopKey = (name, about) => foldStation(stopName(name, about));

// Where a line goes stands in a narrow row.
const endName = (name, about) => stopName(name, about).replace(/Hauptbahnhof/g, 'Hbf');

module.exports = { endName, stopKey, stopName };
