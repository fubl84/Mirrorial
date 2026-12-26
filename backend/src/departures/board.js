// What leaves at one stop, out of the rows of Transitous (GET /stoptimes, https://transitous.org/api/). Pure.
//
//   Departure = { line, to, way, at, planned, isLive, isCancelled, platform }
//     line         what stands on the front of a bus or a train: "6", "RE1". A long-distance train has only its kind: "ICE"
//     to           where it goes
//     way          the names of everything that this line has in the same direction. Some of its trains end earlier than others
//     at, planned  epoch ms. `at` is `planned` as long as nobody has live data
//     platform     of a train, '' when nobody knows it

const { distanceKm, foldStation } = require('../live/places');
const { endName, stopKey } = require('./names');

const MIN = 60 * 1000;
const TRAINS = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_RAIL', 'REGIONAL_FAST_RAIL'];
const LONGEST_PLATFORM = 4; // characters
const SAME_SPOT_KM = 0.05;

const tidy = (text) => `${text ?? ''}`.replace(/\s+/g, ' ').trim();
const numberIn = (text) => Number(/\d+/.exec(text ?? '')?.[0]) || null;

//   Row = a Departure without `way`, and
//     stop     the name of the place, a stop has several around it. `spot` is where it is
//     product  the letters of the line, `isByNumber` when only the number of this one train follows them: "ICE 1078"
//     number   of this one train or bus
//     feed     Transitous has several timetables, and some of them know the same trains
//     turn     '0' or '1', the direction in this timetable, '' when it does not say it
//     same     what all rows of one line and one direction have in common in their timetable
//     lineKey, toKey   for comparing
const readRow = ({
  place, mode, headsign, tripTo, displayName, routeShortName, tripShortName, tripId, routeId, directionId, realTime, cancelled, tripCancelled,
  pickupDropoffType,
}) => {
  const [, name, inBrackets] = /^(.*?)\s*(?:\((\d+)\))?$/.exec(tidy(displayName) || tidy(routeShortName)) ?? [];
  const product = /^\p{L}+/u.exec(name)?.[0] ?? '';
  const number = numberIn(inBrackets) ?? numberIn(tripShortName);
  const isTrain = TRAINS.includes(mode);
  const isByNumber = isTrain && product !== '' && number !== null && numberIn(name) === number;
  const planned = Date.parse(place.scheduledDeparture ?? place.departure);
  const isCancelled = Boolean(cancelled || tripCancelled || place.cancelled);
  const platform = tidy(place.track ?? place.scheduledTrack).replace(/\s*\(.*\)$/, '');
  const feed = /^\d+_[\d:]+_([^_]+)/.exec(tripId)?.[1] ?? '';
  const line = isByNumber ? product : name;
  const to = tidy(headsign) || tidy(tripTo?.name);
  const turn = `${directionId ?? ''}`;
  return {
    line,
    to,
    at: isCancelled ? planned : Date.parse(place.departure ?? place.scheduledDeparture),
    planned,
    isLive: Boolean(realTime) && !isCancelled,
    isCancelled,
    platform: (isTrain || mode === 'SUBURBAN') && platform.length <= LONGEST_PLATFORM ? platform : '',
    canBoard: isCancelled || pickupDropoffType !== 'NOT_ALLOWED',
    stop: tidy(place.name),
    spot: { lat: place.lat, lon: place.lon },
    zone: place.tz,
    product,
    isByNumber,
    number,
    feed,
    turn,
    same: turn && `${feed} ${routeId} ${turn}`,
    lineKey: foldStation(line),
    toKey: foldStation(to),
  };
};

// "IC 2038" and "IC56 (52038)" are one train.
const isSameLine = (a, b) => (a.isByNumber === b.isByNumber ? a.lineKey === b.lineKey : a.product === b.product);

// Whether two rows are the same train. Two timetables can be a minute apart, name another end, and even another number. Within
// one timetable two numbers are two trains, and only two that nobody can tell apart are shown once.
const isSameTrain = (a, b) => {
  if (!isSameLine(a, b)) return false;
  const apart = Math.abs(a.planned - b.planned);
  if (a.number && a.number === b.number) return apart <= 3 * MIN;
  const isSameEnd = a.toKey === b.toKey;
  if (a.feed === b.feed) return isSameEnd && apart === 0 && a.isCancelled === b.isCancelled;
  return isSameEnd ? apart <= MIN : a.turn !== '' && a.turn === b.turn && apart === 0;
};

// Who sees the train on its way knows more than who has only heard that it does not run, and both know more than the timetable.
const trust = ({ isLive, isCancelled, platform }) => (isLive ? 4 : 0) + (isCancelled ? 2 : 0) + (platform ? 1 : 0);

//   -> [[Row]], the rows of each train with the best one first
const trainsIn = (rows) => [...rows].sort((a, b) => trust(b) - trust(a)).reduce((trains, row) => {
  const known = trains.find(([best]) => isSameTrain(best, row));
  if (known) known.push(row);
  else trains.push([row]);
  return trains;
}, []);

const lineOf = (train) => (train.find(({ isByNumber }) => !isByNumber) ?? train[0]).line;

// Which ends are in the same direction. The timetables say it with a number that means nothing outside of them, so what has a
// name, a number or a train in common belongs together.
//   -> (line, to) => [to], the most frequent one first
const directionsOf = (trains) => {
  const groups = []; // { marks: Set, ends: Map of the end -> { name, count } }
  trains.forEach((train) => {
    const line = foldStation(lineOf(train));
    const marks = train.flatMap(({ to, same }) => [`${line} to ${foldStation(to)}`, ...(same ? [`${line} ${same}`] : [])]);
    const [group, ...others] = groups.filter((one) => marks.some((mark) => one.marks.has(mark)));
    const mine = group ?? { marks: new Set(), ends: new Map() };
    if (!group) groups.push(mine);
    others.forEach((other) => {
      other.marks.forEach((mark) => mine.marks.add(mark));
      other.ends.forEach(({ name, count }, end) => mine.ends.set(end, { name, count: count + (mine.ends.get(end)?.count ?? 0) }));
      groups.splice(groups.indexOf(other), 1);
    });
    marks.forEach((mark) => mine.marks.add(mark));
    const [{ to }] = train; // only what is shown
    const end = foldStation(to);
    mine.ends.set(end, { name: mine.ends.get(end)?.name ?? to, count: 1 + (mine.ends.get(end)?.count ?? 0) });
  });
  return (line, to) => {
    const { ends } = groups.find(({ marks }) => marks.has(`${foldStation(line)} to ${foldStation(to)}`));
    return [...ends.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).map(({ name }) => name);
  };
};

const readRows = (stopTimes) => stopTimes.map(readRow).filter(({ at, planned, to, canBoard }) => Number.isFinite(at) && Number.isFinite(planned) && to && canBoard);

// A new timetable can give a stop another name. Then it is the one that stands on its spot.
const rowsAt = (rows, { name, town, lat, lon }) => {
  const called = (words) => rows.filter(({ stop, zone }) => stopKey(stop, { town, zone }) === stopKey(words, { town, zone }));
  const here = called(name);
  if (here.length > 0) return here;
  const [nearest] = rows.map(({ stop, spot }) => ({ stop, km: distanceKm(spot, { lat, lon }) })).filter(({ km }) => km < SAME_SPOT_KM).sort((a, b) => a.km - b.km);
  return nearest ? called(nearest.stop) : [];
};

//   rows  of readRows(), in any order
//   stop  { name, town, lat, lon }, as it stands in the settings
const departuresAt = (rows, stop) => {
  const { town } = stop;
  const trains = trainsIn(rowsAt(rows, stop));
  const wayOf = directionsOf(trains);
  return trains.map((train) => {
    const [{ to, at, planned, isLive, isCancelled, zone }] = train;
    const short = (end) => endName(end, { town, zone });
    const line = lineOf(train);
    return {
      line, to: short(to), way: [...new Set(wayOf(line, to).map(short))], at, planned, isLive, isCancelled, platform: train.find(({ platform }) => platform)?.platform ?? '',
    };
  }).sort((a, b) => a.at - b.at || a.line.localeCompare(b.line, 'de', { numeric: true }) || a.to.localeCompare(b.to));
};

// Only what somebody has chosen: [{ id: the line, to: [...] }]. Without an end it is the whole line, and without a line
// everything. An end stands for its direction, so a train that ends earlier today is there too.
const chosenOf = (departures, lines) => {
  const chosen = new Map(lines.map(({ id, to }) => [foldStation(id), to.map(foldStation)]));
  return lines.length === 0 ? departures : departures.filter(({ line, way }) => {
    const ends = chosen.get(foldStation(line));
    return ends && (ends.length === 0 || way.some((end) => ends.includes(foldStation(end))));
  });
};

// What can be chosen: [{ line, ways: [[to]] }].
const linesOf = (departures) => {
  const lines = new Map();
  departures.forEach(({ line, way }) => {
    const ways = lines.get(line) ?? [];
    if (!ways.some(([first]) => first === way[0])) lines.set(line, [...ways, way]);
  });
  return [...lines].sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true }))
    .map(([line, ways]) => ({ line, ways: ways.sort(([a], [b]) => a.localeCompare(b)) }));
};

module.exports = { chosenOf, departuresAt, linesOf, readRows };
