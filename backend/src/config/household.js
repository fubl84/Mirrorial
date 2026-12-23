// Turns whatever is in household.json into a complete household: who lives here, whose calendar is whose, and the
// places the family saved. What cannot be read is left out, so an old or a broken file still loads.
//
//   calendarRoles  { [calendarId]: { role: 'person' | 'shared' | 'info' | 'ignore', info, work } }. The owners of a
//                  calendar are in members[].calendarIds
//   travelMode     how the family usually travels, '' = nobody said so

const { parseOwnerEmails } = require('../calendar/icsMeta');

const ROLES = ['person', 'shared', 'info', 'ignore'];
const INFO = ['birthdays', 'holidays', 'school_holidays', 'bins', 'other'];
const TRAVEL_MODES = ['car', 'bike', 'walk', 'public_transport'];

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const objectOf = (value) => (isObject(value) ? value : {});
const objectsIn = (value) => (Array.isArray(value) ? value.filter(isObject) : []);
const textsIn = (value) => (Array.isArray(value) ? value.filter((entry) => typeof entry === 'string' && entry) : []);

const placeOf = (value, label) => {
  const place = objectOf(value);
  return { label: place.label || label, address: place.address || '', location: place.location || null };
};

const memberOf = (member, index) => ({
  id: member.id || `member_${index + 1}`,
  name: member.name || '',
  nickname: member.nickname || '',
  birthdate: member.birthdate || '',
  emails: parseOwnerEmails(member.emails),
  calendarIds: textsIn(member.calendarIds),
  tags: textsIn(member.tags),
  shareInBrief: member.shareInBrief !== false,
  allowAgeReveal: member.allowAgeReveal === true,
  commute: { mode: objectOf(member.commute).mode || 'auto' },
  places: {
    work: placeOf(objectOf(member.places).work, 'Work'),
    school: placeOf(objectOf(member.places).school, 'School'),
  },
});

const savedPlaceOf = (place, index) => ({
  id: place.id || `place_${index + 1}`,
  name: place.name || '',
  address: place.address || '',
  category: place.category || 'general',
  indoor: place.indoor === true,
  tags: textsIn(place.tags),
  location: place.location || null,
});

const calendarRolesOf = (roles) => Object.fromEntries(Object.entries(objectOf(roles))
  .filter(([, mark]) => ROLES.includes(mark?.role))
  .map(([calendarId, { role, info, work, mayLeave }]) => [calendarId, {
    role,
    info: role === 'info' ? (INFO.includes(info) ? info : 'other') : null,
    work: work === true,
    // Of a calendar of work, up to version 1 nobody could say it. Without it nothing leaves the house (brief/privacy.js).
    ...(mayLeave !== undefined && { mayLeave: mayLeave === true }),
  }]));

const normalizeHousehold = (rawHousehold) => {
  const household = objectOf(rawHousehold);
  return {
    ...household,
    home: placeOf(household.home, 'Home'),
    members: objectsIn(household.members).map(memberOf),
    savedPlaces: objectsIn(household.savedPlaces).map(savedPlaceOf),
    calendarRoles: calendarRolesOf(household.calendarRoles),
    travelMode: TRAVEL_MODES.includes(household.travelMode) ? household.travelMode : '',
  };
};

// What a settings page sends -> the new household. A page that was opened before an update does not know the newer fields,
// so what it does not mention stays as it is.
const updateHousehold = (stored, rawHousehold) => {
  const household = objectOf(rawHousehold);
  const known = new Map(stored.members.map((member) => [member.id, member]));
  const members = household.members === undefined
    ? stored.members
    : objectsIn(household.members).map((member) => ({ ...known.get(member.id), ...member }));
  const roles = objectOf(household.calendarRoles ?? stored.calendarRoles);
  const calendarRoles = Object.fromEntries(Object.entries(roles).map(([id, role]) => [id, { ...stored.calendarRoles[id], ...objectOf(role) }]));
  return normalizeHousehold({ ...stored, ...household, members, calendarRoles });
};

module.exports = {
  INFO, ROLES, TRAVEL_MODES, normalizeHousehold, updateHousehold,
};
