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

// Every place of the settings that a way can begin or end at, also one without an address.
//   -> [{ key, name, address, page }]. `page` is where its address is entered
export const placesIn = ({ household, services }, { people: { names, settings: labels }, modules: { ways: texts } }) => {
  const ofPerson = ({ id, name, places }) => [['member_work', places.work, labels.work], ['member_school', places.school, labels.school]]
    .map(([type, { address }, label]) => ({ key: keyOf({ type, id }), name: texts.placeOf(name, label), address, page: `people/${id}` }));
  return [
    { key: 'home', name: names.home, address: household.home.address, page: 'people/home' },
    ...household.members.flatMap(ofPerson),
    ...household.savedPlaces.map(({ id, name, address }) => ({ key: keyOf({ type: 'saved_place', id }), name, address, page: `people/${id}` })),
    ...NEAR_US.map(([type, setting, label]) => ({ key: type, name: labels[label], address: services.travel[setting], page: 'people/near' })),
  ];
};
const placeOf = (end, places) => places.find(({ key }) => key === keyOf(end));

export const nameOfEnd = (end, places, texts) => {
  if (end.type === OTHER) return end.label || end.address || texts.modules.ways.other;
  return placeOf(end, places)?.name ?? texts.modules.ways.gone;
};
export const nameOfWay = (way, places, texts) => way.label.trim() || nameOfEnd(endOf(way, 'to'), places, texts);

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

// Why a way has no time, or only an estimate, and where that can be put right.
//   answer  of the mirror for this way
//   -> { text, page, button }, or null
export const problemOfWay = (way, { code, service, durationMinutes }, places, texts) => {
  if (!code) return null;
  const { ways } = texts.modules;
  const [, side] = /_(from|to)$/.exec(code) ?? [];
  const say = (problem) => ways.problems[problem]?.(ways.services[service]) ?? ways.problems.format(ways.services[service]);
  if (side) {
    const place = placeOf(endOf(way, side), places);
    // The mirror works with what is saved.
    if (code.startsWith('no_') && (place ?? endOf(way, side)).address?.trim()) return { text: say('after_save') };
    return { text: say(code), ...(place ? { page: place.page, button: ways.toPlace(place.name) } : {}) };
  }
  const page = service === 'openrouteservice' ? 'openRouteService' : 'googleRoutes';
  const text = [say(code), durationMinutes === null ? '' : ways.isEstimate].filter(Boolean).join(' ');
  return code === 'not_found' ? { text } : { text, page: `connections/${page}`, button: ways.toPlace(texts.connections.names[page]) };
};
