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
