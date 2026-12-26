// The bins whose dates the family has entered by hand: `household.bins`. Pure, for the backend and for the settings page in the
// browser, which shows the next dates before they are saved.
//
//   bin = { id, name, color, first, everyWeeks, moved: [{ from, to }] }
//     color  '' = the usual one for its name
//     first  'YYYY-MM-DD', the first collection. All others follow from it
//     everyWeeks  0 = it is collected on that one day only, like a Christmas tree
//     moved  the dates that are not like the others, for example after a holiday. to: '' = there is no collection

const DAY = 24 * 3600 * 1000;
const NEUTRAL = '#d4d4d8';

// Days are counted in UTC, where each of them has 24 hours. So the change to summer time shifts nothing.
const numberOf = (day) => Date.parse(`${day}T00:00:00Z`) / DAY;
const dayOf = (number) => new Date(number * DAY).toISOString().slice(0, 10);
export const addDays = (day, count) => dayOf(numberOf(day) + count);

// ---- dates ----

// The days that follow from the first one, with nothing moved. What an edit by hand has spoiled has no days.
const plannedIn = ({ first, everyWeeks }, from, to) => {
  const [start, step] = [numberOf(first), everyWeeks * 7];
  if (step === 0) return start >= numberOf(from) && start <= numberOf(to) ? [first] : [];
  if (!(step >= 7)) return [];
  const days = [];
  for (let day = start + Math.max(0, Math.ceil((numberOf(from) - start) / step)) * step; day <= numberOf(to); day += step) days.push(dayOf(day));
  return days;
};

// With another first date an earlier move can be about a day that is no collection any more. Then it does not count. Neither does
// one of a bin that is collected only once: its day is the first date itself.
const movesOf = (bin) => (bin.everyWeeks === 0 ? [] : bin.moved.filter(({ from }) => plannedIn(bin, from, from).length > 0));

const daysOf = (bin, from, to) => {
  const moves = movesOf(bin);
  const asPlanned = plannedIn(bin, from, to).filter((day) => !moves.some((move) => move.from === day));
  const moved = moves.map((move) => move.to).filter((day) => day >= from && day <= to);
  return [...new Set([...asPlanned, ...moved])];
};

// All collections from one day to another, both included. -> [{ id, name, color, day }], the next one first
export const collectionsOf = (bins, from, to) => bins
  .flatMap((bin) => daysOf(bin, from, to).map((day) => ({ id: bin.id, name: bin.name, color: colorOf(bin), day })))
  .sort((a, b) => a.day.localeCompare(b.day));

// The next dates of one bin as they are planned, and what has become of them. -> [{ planned, day }], day: '' = there is no collection
export const nextDates = (bin, today, count) => {
  const moves = movesOf(bin);
  const isStillAhead = ({ from, to }) => from < today && to >= today;
  const start = numberOf(bin.first) > numberOf(today) ? bin.first : today;
  return [...moves.filter(isStillAhead).map(({ from }) => from), ...plannedIn(bin, start, addDays(start, count * bin.everyWeeks * 7))]
    .slice(0, count)
    .map((planned) => ({ planned, day: (moves.find(({ from }) => from === planned) ?? { to: planned }).to }));
};

// ---- names and colours ----

// [kind, its usual colour, the words in its name]. The first one counts: "Paper recycling" is paper. On a mirror black is
// invisible, so what nobody can use again is grey.
const KINDS = [
  ['paper', '#60a5fa', /papier|pappe|karton|paper|cardboard|blau|blue/],
  ['packaging', '#facc15', /gelb|yellow|verpackung|plastik|plastic|packaging/],
  ['glass', '#2dd4bf', /glas|bottle/],
  ['tree', '#4ade80', /baume?\b|\btrees?\b/],
  ['garden', '#4ade80', /garten|grunschnitt|grunabfall|grungut|garden|yard/],
  ['food', '#4ade80', /speise|food/],
  ['organic', '#4ade80', /bio|kompost|organic|compost|braun|brown|grun|green/],
  ['rest', '#a1a1aa', /rest|hausmull|grau|schwarz|general|household|landfill|trash|garbage|rubbish|refuse|black|grey|gray/],
  ['recyclables', '#fb923c', /wertstoff|recycl|orange/],
];
const NO_NAME = /\b(?:abholung|abfuhr|leerung|collection)\b|[^\p{L}\p{N}]/gu;

const plain = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const kindOf = (name) => KINDS.find(([, , words]) => words.test(plain(name))) ?? [plain(name).replace(NO_NAME, ''), NEUTRAL];

export const usualColorOf = (name) => kindOf(name)[1];
const colorOf = ({ name, color }) => color || usualColorOf(name);

// "Papier" and "Altpapier Abfuhr" are one bin.
export const isSameBin = (name, other) => kindOf(name)[0] === kindOf(other)[0];
