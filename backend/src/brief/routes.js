// When somebody has to leave, and what has to be asked from outside for the next two days.

const { takesTime } = require('./entries');
const { lookupKeyOf } = require('./journeyState');
const { airportOf, cityName } = require('./journeys');
const { homeCitiesOf, isHome, isHomeward } = require('./spans');
const { fold } = require('./text');

const MIN = 60000;
const HOUR = 60 * MIN;

const NOT_LIVE_STEP = 5 * MIN;
const CAR_WITHOUT_TRAFFIC = 1.3;
const STRAIGHT_FROM_THERE = 90 * MIN;
const LOOK_AHEAD = 48 * HOUR;
const STILL_THERE = 24 * HOUR;
const LATE_AT_MOST = 12 * HOUR; // until then the delay of a journey may still be asked for

// Minutes to spare between the arrival and the start.
const bufferOf = ({ early, journey }) => early ?? ({ flight: 90, train: 10 }[journey?.mode] ?? 5);
const goalOf = ({ meet, start }) => meet ?? start;

//   route  LiveValue, `minutes` from leaving until being there. An exact minute needs live data: otherwise people get
//          the five minutes before it.
const leaveTime = ({ goal, route, bufferMinutes, now }) => {
  if (!Number.isFinite(route?.value?.minutes)) return null;
  const { minutes, mode } = route.value;
  const isLive = route.status === 'live';
  const exact = isLive && !route.approximate;
  const way = mode === 'car' && !isLive ? minutes * CAR_WITHOUT_TRAFFIC : minutes;
  const latest = goal - (way + bufferMinutes) * MIN;
  const step = exact ? MIN : NOT_LIVE_STEP;
  const at = Math.floor(latest / step) * step;
  return { at, exact, minutesLeft: Math.round((at - now) / MIN) };
};

// The entry somebody comes from, when it ends shortly before and its place is known. Else the way starts at home.
const previousOf = (entry, entries) => entries
  .filter((other) => other !== entry && takesTime(other) && other.place.value && !other.journey
    && other.end <= entry.start && entry.start - other.end < STRAIGHT_FROM_THERE
    && other.busy.some((person) => entry.busy.some(({ id }) => id === person.id)))
  .sort((a, b) => a.end - b.end)
  .at(-1) || null;

// Lena changes planes in Frankfurt: her second flight does not start at home. The same holds for a dinner on the day of
// a journey without a way back.
const startsAtHome = (entry, entries, homeCities) => {
  const last = entries
    .filter((other) => other !== entry && other.journey?.to && other.journey.evidence !== 'user' && !other.cancelled && other.end <= entry.start
      && other.busy.some((person) => entry.busy.some(({ id }) => id === person.id)))
    .sort((a, b) => a.end - b.end)
    .at(-1);
  if (!last || isHomeward(last.journey, homeCities)) return true;
  return entry.journey?.from ? isHome(entry.journey.from, entry.journey.mode, homeCities) : entry.start - last.end > STILL_THERE;
};

// The names of the settings page. 'auto' means that nobody chose.
const MODES = { car: 'car', bike: 'bike', walk: 'walk', train: 'public_transport', public_transport: 'public_transport' };

// How the people of an entry travel, or null when nobody said so. Then the mirror names the way it means.
const chosenMode = (entry, household) => {
  const adult = entry.busy.find((person) => !person.child);
  const usual = household.members?.find((member) => member.id === adult?.id)?.commute?.mode;
  return entry.mode || MODES[usual] || MODES[household.travelMode] || null;
};

// ---- what to ask ----

// Which evidence for a place may leave the house, and in which privacy mode.
const MAY_SEND = {
  user: ['full', 'cloud-redacted', 'off'],
  number: ['full', 'cloud-redacted'],
  route: ['full', 'cloud-redacted'],
  notes: ['full'],
};

// OpenHolidays asks for the state. The household form stores its name.
const GERMAN_STATES = {
  'baden-wurttemberg': 'BW', bayern: 'BY', bavaria: 'BY', berlin: 'BE', brandenburg: 'BB', bremen: 'HB', hamburg: 'HH', hessen: 'HE', hesse: 'HE',
  'mecklenburg-vorpommern': 'MV', niedersachsen: 'NI', 'lower saxony': 'NI', 'nordrhein-westfalen': 'NW', 'north rhine-westphalia': 'NW',
  'rheinland-pfalz': 'RP', 'rhineland-palatinate': 'RP', saarland: 'SL', sachsen: 'SN', saxony: 'SN', 'sachsen-anhalt': 'ST', 'saxony-anhalt': 'ST',
  'schleswig-holstein': 'SH', thuringen: 'TH', thuringia: 'TH',
};

const isDefined = ([, value]) => value !== null && value !== undefined;
const present = (object) => Object.fromEntries(Object.entries(object).filter(isDefined));

const canBecomeLine = (entry, now) => entry.label && takesTime(entry) && entry.start - now <= LOOK_AHEAD
  && (entry.journey ? entry.end + LATE_AT_MOST > now : entry.start > now && (entry.pin || !entry.often));

//   places  Map: text of a place -> { lat, lon }, already looked up. What is not in it is unknown. The town of the home is
//           enough for the weather, but a way starts at its door.
//   silent  entries that nobody is asked about (leaving.js). Who comes from one of them does not start at home, and from where
//           stays in the house, also when another entry has the same place
const planLookups = ({ entries, silent = [], household, places = new Map(), privacyMode, now }) => {
  const { latitude, longitude, admin1 } = household.home?.location || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
  const spotOf = (text) => {
    const { lat, lon } = places.get(text) || {};
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  };
  const door = spotOf(household.home.address);
  const nearHome = { lat: Number(latitude.toFixed(2)), lon: Number(longitude.toFixed(2)) };
  const state = GERMAN_STATES[fold(admin1)];
  const homeCities = homeCitiesOf(household.home);
  const all = [...entries, ...silent];

  const maySend = (evidence) => MAY_SEND[evidence]?.includes(privacyMode);
  const pointOf = ({ value, evidence }) => {
    if (!value || !maySend(evidence)) return null;
    const airport = evidence === 'route' && airportOf(value);
    return airport ? { lat: airport.lat, lon: airport.lon } : spotOf(value);
  };

  const wayTo = (entry) => {
    if (entry.journey && isHomeward(entry.journey, homeCities)) return [];
    const previous = previousOf(entry, all);
    if (previous ? silent.includes(previous) : !startsAtHome(entry, all, homeCities)) return [];
    const from = previous ? pointOf(previous.place) : door;
    const to = pointOf(entry.place);
    if (!from || !to || (from.lat === to.lat && from.lon === to.lon)) return [];
    const arriveBy = goalOf(entry) - bufferOf(entry) * MIN;
    return [{
      key: `route:${entry.id}`, entryId: entry.id, kind: 'route', eventAt: goalOf(entry), params: present({ from, to, arriveBy, mode: chosenMode(entry, household) }),
    }];
  };

  const stateOfJourney = ({ id, day, start, end, journey, place }) => {
    if (!journey?.number || !maySend('number')) return [];
    // The stations of the source have their German names.
    const params = journey.mode === 'train'
      ? { number: journey.number, from: pointOf(place), to: journey.to && cityName(journey.to, 'de'), arriveBy: end }
      : { number: journey.number, arriveBy: end };
    return [{ key: lookupKeyOf({ journey, day }), entryId: id, kind: journey.mode, eventAt: start, params: present(params) }];
  };

  const standing = [
    { key: 'hours:home', kind: 'hours', params: { from: nearHome } },
    { key: 'alerts:home', kind: 'alerts', params: { from: nearHome } },
    ...(state ? [{ key: 'holidays:home', kind: 'holidays', params: { region: `DE-${state}` } }] : []),
  ].map((lookup) => ({ ...lookup, entryId: null, eventAt: now }));

  const open = entries.filter((entry) => canBecomeLine(entry, now));
  return [...standing, ...open.flatMap((entry) => [...stateOfJourney(entry), ...(entry.start > now ? wayTo(entry) : [])])];
};

module.exports = { bufferOf, chosenMode, goalOf, leaveTime, planLookups, previousOf };
