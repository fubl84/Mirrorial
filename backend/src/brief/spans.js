// What needs more than one entry: when somebody is away, and when somebody's working day starts and ends.

const { AIRPORT_BY_CODE, cityName } = require('./journeys');
const { words } = require('./text');

const DAY = 24 * 3600000;
// People drive to an airport of the next city, but a train to there does not bring them home.
const NEAR_HOME_KM = { train: 50, flight: 100 };
const WORK_DAY_FROM = 3; // entries

const toRadians = (degrees) => degrees * (Math.PI / 180);
const distanceKm = (a, b) => {
  const h = Math.sin(toRadians(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(toRadians(b.lon - a.lon) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};

// The names that mean home at the end of a journey: { town, near: { train, flight } }. `near` holds the cities of the
// airports around it: a family in Ahrensburg comes home by flying to Hamburg.
const citiesAround = ({ name, latitude, longitude }) => {
  const airports = Number.isFinite(latitude)
    ? [...AIRPORT_BY_CODE.values()].map((airport) => ({ ...airport, km: distanceKm(airport, { lat: latitude, lon: longitude }) }))
    : [];
  const citiesWithin = (limit) => [...new Set(airports.filter(({ km }) => km <= limit).flatMap(({ de, en }) => [de, en]))];
  return {
    town: [name, 'Hause', 'home'],
    near: { train: citiesWithin(NEAR_HOME_KM.train), flight: citiesWithin(NEAR_HOME_KM.flight) },
  };
};

// Every card needs them, and there are thousands of airports.
const knownAround = new WeakMap(); // by location
const homeCitiesOf = (home) => {
  const location = home?.location;
  if (!location?.name) return { town: [], near: { train: [], flight: [] } };
  if (!knownAround.has(location)) knownAround.set(location, citiesAround(location));
  return knownAround.get(location);
};

const startsWith = (list, start) => start.length > 0 && start.every((word, index) => list[index] === word);
// "Hamburg Hbf" and "Hamburg-Altona" are Hamburg, and "Frankfurt" is Frankfurt am Main.
const isCity = (place, cities) => cities.some((city) => startsWith(words(place), words(city)) || startsWith(words(city), words(place)));

//   mode  of the journey that starts or ends there. A trip that the user confirmed has no number and counts like a train.
const isHome = (place, mode, { town, near }) => isCity(place, town) || isCity(place, near[mode] || near.train);
const isSameCity = (a, b) => isCity(cityName(a, 'de'), [cityName(b, 'de')]);

// Does the journey end at home? From Cologne to Düsseldorf it does not, although Düsseldorf has the airport of Cologne.
// And from Hamburg Hbf to Hamburg-Altona nobody comes home.
const isHomeward = ({ from, to, mode }, homeCities) => !isCity(from, homeCities.town) && isHome(to, mode, homeCities);

const LAST_LEG_WITHIN = 2 * DAY;

// Away = { person, start, arrived, place, zone, back, home, last, ids }
//   from `arrived` to `back` the person is at the place, from `start` to `last` not at home.
//   A journey that was cancelled took nobody anywhere, and a late one only when it arrived. After one that is not fixed
//   nobody knows where the person is.
//   home: when a journey ends at home, null when no journey in the calendar does. Then only the day of `last` is known.
const tripsOf = (person, legs, { homeCities, isCancelled, arrivalOf }) => {
  const trips = [];
  let trip = null;
  let missed = null; // the last journey, if it was cancelled: { to, goesHome }
  legs.forEach((leg) => {
    const { from, to, zone } = leg.journey;
    const goesHome = isHomeward(leg.journey, homeCities);
    if (isCancelled(leg)) {
      missed = { to, goesHome };
      return;
    }
    if (leg.tentative) {
      trip = null;
      return;
    }
    const goesOn = Boolean(trip) && (!from || isSameCity(from, trip.at));
    const before = missed;
    missed = null;
    // Who did not get to a place does not go on from there, unless this journey is the replacement.
    if (before && !before.goesHome && (from ? !goesOn && isSameCity(from, before.to) : !isSameCity(to, before.to))) {
      trip = null;
      missed = goesHome ? null : { to, goesHome };
      return;
    }
    // Whose way home was cancelled came home some other way, before the next journey to somewhere else.
    if (before?.goesHome && !goesHome) trip = null;
    if (trip?.back && trip.home === null && goesHome && goesOn && leg.start - trip.last <= LAST_LEG_WITHIN) {
      Object.assign(trip, { home: leg.end, last: leg.end, ids: [...trip.ids, leg.id] });
      return;
    }
    // Who starts somewhere else has travelled in between. The calendar does not say when, so that trip is unknown.
    if (!trip || trip.back || !goesOn) {
      trip = goesHome ? null : { person, start: leg.start, arrived: arrivalOf(leg), place: to, at: to, zone, back: null, home: null, last: leg.end, ids: [leg.id], cameThrough: [from] };
      if (trip) trips.push(trip);
      return;
    }
    Object.assign(trip, { at: to, last: leg.end, ids: [...trip.ids, leg.id] });
    if (goesHome || trip.cameThrough.some((place) => place && isSameCity(place, to))) {
      Object.assign(trip, { back: leg.start, home: goesHome ? leg.end : null });
      return;
    }
    trip.cameThrough.push(from);
    Object.assign(trip, { arrived: arrivalOf(leg), place: to, zone });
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

//   isCancelled, arrivalOf  from journeyStates()
const awaySpans = (entries, { members, ...known }) => members.flatMap(({ id }) => {
  const own = entries.filter((entry) => entry.journey?.to && entry.about.some((person) => person.id === id));
  const personIn = (entry) => entry.about.find((person) => person.id === id);
  const isConfirmed = (entry) => entry.journey.evidence === 'user';
  const legs = own.filter((entry) => !isConfirmed(entry)).sort((a, b) => a.start - b.start);
  // Without a known home every way home looks like a trip to there.
  const isHomeKnown = known.homeCities.town.length > 0;
  return [
    ...(legs.length && isHomeKnown ? tripsOf(personIn(legs[0]), legs, known) : []),
    ...own.filter((entry) => isConfirmed(entry) && !entry.cancelled && !entry.tentative).map((entry) => confirmedTrip(entry, personIn(entry))),
  ];
});

// WorkDay = { person, day, start, end, ids }. Three or more timed entries of a work calendar are one working day.
const workDays = (entries, days) => {
  const found = new Map();
  entries
    .filter((entry) => entry.work && days.includes(entry.day) && !entry.allDay && !entry.journey && !entry.cancelled && !entry.tentative && !entry.hide && !entry.nobody)
    .forEach((entry) => entry.busy.forEach((person) => {
      const key = `${person.id}|${entry.day}`;
      const day = found.get(key) || { person, day: entry.day, start: entry.start, end: entry.end, ids: [] };
      found.set(key, { ...day, start: Math.min(day.start, entry.start), end: Math.max(day.end, entry.end), ids: [...day.ids, entry.id] });
    }));
  return [...found.values()].filter((day) => day.ids.length >= WORK_DAY_FROM);
};

module.exports = { awaySpans, homeCitiesOf, isHome, isHomeward, workDays };
