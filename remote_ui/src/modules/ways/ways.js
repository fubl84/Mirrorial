// A way goes from one end to the other. In the settings each end is four values: originType, originReferenceId, originLabel,
// originAddress, and the same with "destination". Here it is { type, id, label, address }.

const SIDES = { from: 'origin', to: 'destination' };
export const OTHER = 'custom'; // the only end with an address of its own

export const endOf = (way, side) => ({
  type: way[`${SIDES[side]}Type`], id: way[`${SIDES[side]}ReferenceId`], label: way[`${SIDES[side]}Label`], address: way[`${SIDES[side]}Address`],
});
export const withEnd = (way, side, { type, id = '', label = '', address = '' }) => ({
  ...way, [`${SIDES[side]}Type`]: type, [`${SIDES[side]}ReferenceId`]: id, [`${SIDES[side]}Label`]: label, [`${SIDES[side]}Address`]: address,
});

export const isChosen = (end) => Boolean(end) && (end.type !== OTHER || Boolean(end.address));

export const keyOf = ({ type, id }) => (id ? `${type} ${id}` : type);
export const endFrom = (key) => {
  const [type, ...id] = key.split(' ');
  return { type, id: id.join(' ') };
};

const NEAR_US = [['home_airport', 'homeAirport', 'airport'], ['closest_train_station', 'closestTrainStation', 'trainStation'], ['closest_bus_station', 'closestBusStation', 'busStation'], ['closest_tube_station', 'closestTubeStation', 'tubeStation']];

// What nobody has named is stored with the English word.
const NAMELESS = { home: 'Home', work: 'Work', school: 'School' };

// Every place of the settings that a way can begin or end at, also one without an address.
//   -> [{ key, name, onMirror, address, page }]
//      onMirror  what the mirror calls a way that goes there (nameOf() in backend/src/travel/items.js)
//      page      where its address is entered
export const placesIn = ({ household, services }, { people: { names, settings: labels }, modules: { ways: texts } }) => {
  const place = (key, name, { label, address = '', location }, page) => ({ key, name, onMirror: label || location?.label || address, address, page });
  const labelOf = (kind, { label }) => (label && label !== NAMELESS[kind] ? label : texts[kind]);
  const ofPerson = ({ id, name, places }) => ['work', 'school'].map((kind) => {
    const label = labelOf(kind, places[kind]);
    return place(keyOf({ type: `member_${kind}`, id }), texts.placeOf(name, label), { ...places[kind], label }, `people/${id}`);
  });
  return [
    place('home', names.home, { ...household.home, label: labelOf('home', household.home) }, 'people/home'),
    ...household.members.flatMap(ofPerson),
    ...household.savedPlaces.map((one) => place(keyOf({ type: 'saved_place', id: one.id }), one.name, { ...one, label: one.name }, `people/${one.id}`)),
    ...NEAR_US.map(([type, setting, label]) => place(type, labels[label], { address: services.travel[setting] }, 'people/near')),
  ];
};
const placeOf = (end, places) => places.find(({ key }) => key === keyOf(end));

export const nameOfEnd = (end, places, texts) => {
  if (end.type === OTHER) return end.label || end.address || texts.modules.ways.other;
  return placeOf(end, places)?.name ?? texts.modules.ways.gone;
};
// The name of a way that has none of its own: as the mirror calls it, so that nobody looks for another one on the wall.
export const nameByGoal = (way, places, texts) => placeOf(endOf(way, 'to'), places)?.onMirror || nameOfEnd(endOf(way, 'to'), places, texts);
export const nameOfWay = (way, places, texts) => way.label.trim() || nameByGoal(way, places, texts);

// How the person who goes there usually travels, or else the family.
const MODES = ['car', 'public_transport', 'bike', 'walk'];
export const usualMode = ({ household }, { id }) => {
  const person = household.members.find((member) => member.id === id);
  const usual = person?.commute.mode === 'train' ? 'public_transport' : person?.commute.mode;
  return [usual, household.travelMode].find((mode) => MODES.includes(mode)) ?? 'car';
};

export const newWay = (id, { from, to, mode }) => withEnd(withEnd({ id, label: '', enabled: true, mode }, 'from', from), 'to', to);

// What the times depend on. A name is not part of it, and a way that is not shown is not asked for: a service can charge for it.
export const questionOf = (ways) => ways.filter(({ enabled }) => enabled).map((way) => ({ ...way, label: '' }));

// What is not saved yet, and the mirror cannot know: it works with what it has.
const unsavedAt = (way, side, places, before) => {
  const [now, old] = [places, before].map((all) => placeOf(endOf(way, side), all)?.address?.trim() ?? '');
  if (now === old) return null;
  return now ? 'after_save' : `no_${side}`;
};

// Why a way has no time, or only an estimate, and where that can be put right.
//   answer  of the mirror for this way, or null while it is not there yet
//   before  the places as they are saved
//   -> { text, page, button, isWithoutTime }, or null. `isWithoutTime`: the time in the answer is for another address
export const problemOfWay = (way, answer, places, before, texts) => {
  const unsaved = unsavedAt(way, 'from', places, before) ?? unsavedAt(way, 'to', places, before);
  const code = unsaved ?? answer?.code;
  if (!code) return null;
  const { brief, ways } = texts.modules;
  const { service = '', durationMinutes = null } = answer ?? {};
  const say = (problem) => (ways.problems[problem] ?? ways.problems.format)(ways.services[service] ?? ways.map);
  const isWithoutTime = Boolean(unsaved);
  if (code === 'after_save') return { text: say(code), isWithoutTime };
  if (code === 'search_off') return { text: say(code), page: 'brief', button: brief.open };
  const [, side] = /_(from|to)$/.exec(code) ?? [];
  if (side) {
    const end = endOf(way, side);
    const place = placeOf(end, places);
    if (place) return { text: say(code), isWithoutTime, page: place.page, button: ways.toAddress };
    return { text: say(end.type === OTHER ? code : 'gone'), isWithoutTime }; // chosen or entered in the row itself
  }
  const text = [say(code), durationMinutes === null ? '' : ways.isEstimate].filter(Boolean).join(' ');
  if (code === 'not_found' || (!service && code !== 'no_transit')) return { text };
  const page = service === 'openrouteservice' ? 'openRouteService' : 'googleRoutes';
  return { text, page: `connections/${page}`, button: ways.toService(texts.connections.names[page]) };
};

// Google is there, and is not asked for a way by bike or on foot.
export const isGoogleLeftOut = ({ mode }, { googleRoutesEnabled, googleRoutesForAllModes }, secrets) => ['bike', 'walk'].includes(mode)
  && Boolean(googleRoutesEnabled && secrets['routes.google']) && !googleRoutesForAllModes;
