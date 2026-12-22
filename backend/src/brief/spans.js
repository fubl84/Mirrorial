// What needs more than one entry: when somebody is away, and when somebody's working day starts and ends.

const { AIRPORT_BY_CODE, cityName } = require('./journeys');
const { words } = require('./text');

const DAY = 24 * 3600000;
const NEAR_HOME_KM = 100;
const WORK_DAY_FROM = 3; // entries

const toRadians = (degrees) => degrees * (Math.PI / 180);
const distanceKm = (a, b) => {
  const h = Math.sin(toRadians(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(toRadians(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

// The names that mean home at the end of a journey: { town, near }. `near` holds the cities of the airports around it:
// a family in Ahrensburg comes home by flying to Hamburg.
const homeCitiesOf = (home) => {
  const { name, latitude, longitude } = home?.location || {};
  if (!name) return { town: [], near: [] };
  const near = [...AIRPORT_BY_CODE.values()]
    .filter((airport) => Number.isFinite(latitude) && distanceKm(airport, { lat: latitude, lon: longitude }) <= NEAR_HOME_KM)
    .flatMap((airport) => [airport.de, airport.en]);
  return { town: [name, 'Hause', 'home'], near: [...new Set(near)] };
};

const startsWith = (list, start) => start.length > 0 && start.every((word, index) => list[index] === word);
// "Hamburg Hbf" and "Hamburg-Altona" are Hamburg, and "Frankfurt" is Frankfurt am Main.
const isCity = (place, cities) => cities.some((city) => startsWith(words(place), words(city)) || startsWith(words(city), words(place)));

const isHome = (place, { town, near }) => isCity(place, town) || isCity(place, near);
const isSameCity = (a, b) => isCity(cityName(a, 'de'), [cityName(b, 'de')]);

// Does the journey end at home? From Cologne to Düsseldorf it does not, although Düsseldorf has the airport of Cologne.
// And from Hamburg Hbf to Hamburg-Altona nobody comes home.
const isHomeward = ({ from, to }, { town, near }) => !isCity(from, town) && (isCity(to, town) || isCity(to, near));

const LAST_LEG_WITHIN = 2 * DAY;

// Away = { person, start, arrived, place, zone, back, home, last, ids }
//   from `arrived` to `back` the person is at the place, from `start` to `last` not at home.
//   home: when a journey ends at home, null when no journey in the calendar does. Then only the day of `last` is known.
const tripsOf = (person, legs, homeCities) => {
  const trips = [];
  let trip = null;
  legs.forEach((leg) => {
    const { from, to, zone } = leg.journey;
    const goesHome = isHomeward(leg.journey, homeCities);
    const goesOn = Boolean(trip) && (!from || isSameCity(from, trip.at));
    if (trip?.back && trip.home === null && goesHome && goesOn && leg.start - trip.last <= LAST_LEG_WITHIN) {
      Object.assign(trip, { home: leg.end, last: leg.end, ids: [...trip.ids, leg.id] });
      return;
    }
    // Who starts somewhere else has travelled in between. The calendar does not say when, so that trip is unknown.
    if (!trip || trip.back || !goesOn) {
      trip = goesHome ? null : { person, start: leg.start, arrived: leg.end, place: to, at: to, zone, back: null, home: null, last: leg.end, ids: [leg.id], cameThrough: [from] };
      if (trip) trips.push(trip);
      return;
    }
    Object.assign(trip, { at: to, last: leg.end, ids: [...trip.ids, leg.id] });
    if (goesHome || trip.cameThrough.some((place) => place && isSameCity(place, to))) {
      Object.assign(trip, { back: leg.start, home: goesHome ? leg.end : null });
      return;
    }
    trip.cameThrough.push(from);
    Object.assign(trip, { arrived: leg.end, place: to, zone });
  });
  return trips.filter((each) => each.back).map(({ cameThrough, at, ...away }) => away);
};

// The user said where the trip goes. The entry does not say at what time it starts and ends, so on the first and on the
// last day nobody knows where the person is.
const confirmedTrip = (entry, person) => ({
  person,
  start: entry.start,
  arrived: entry.start + DAY,
  place: entry.journey.to,
  zone: entry.journey.zone,
  back: entry.end - DAY,
  home: null,
  last: entry.end - 1,
  ids: [entry.id],
});

const awaySpans = (entries, { members, homeCities }) => members.flatMap(({ id }) => {
  const own = entries.filter((entry) => entry.journey?.to && !entry.cancelled && entry.about.some((person) => person.id === id));
  const personIn = (entry) => entry.about.find((person) => person.id === id);
  const isConfirmed = (entry) => entry.journey.evidence === 'user';
  const legs = own.filter((entry) => !isConfirmed(entry)).sort((a, b) => a.start - b.start);
  return [
    ...(legs.length ? tripsOf(personIn(legs[0]), legs, homeCities) : []),
    ...own.filter(isConfirmed).map((entry) => confirmedTrip(entry, personIn(entry))),
  ];
});

// WorkDay = { person, day, start, end, ids }. Three or more timed entries of a work calendar are one working day.
const workDays = (entries, days) => {
  const found = new Map();
  entries
    .filter((entry) => entry.work && days.includes(entry.day) && !entry.allDay && !entry.journey && !entry.cancelled && !entry.hide && !entry.nobody)
    .forEach((entry) => entry.busy.forEach((person) => {
      const key = `${person.id}|${entry.day}`;
      const day = found.get(key) || { person, day: entry.day, start: entry.start, end: entry.end, ids: [] };
      found.set(key, { ...day, start: Math.min(day.start, entry.start), end: Math.max(day.end, entry.end), ids: [...day.ids, entry.id] });
    }));
  return [...found.values()].filter((day) => day.ids.length >= WORK_DAY_FROM);
};

module.exports = { awaySpans, homeCitiesOf, isHome, isHomeward, workDays };
