import { idOf, inOrder, weave } from '../../settings/paths.js';
import { domainOf } from '../homeassistant/tiles.js';

// What the house check looks at. `things` in its settings is [{ entityId, name }], and a thing is what Home Assistant says about it.

export const MOST_THINGS = 200; // as in backend/src/settings/moduleTypes.js

// What a thing is, by its domain and its class in Home Assistant, '*' for all other classes. The mirror has the same table, with what
// each state means (display_app/lib/models/house_check.dart), and display_app/test/house_kinds.json holds both to it.
const KINDS = {
  binary_sensor: {
    smoke: 'smoke', carbon_monoxide: 'carbonMonoxide', gas: 'gas', moisture: 'water', lock: 'lock', door: 'door', garage_door: 'garage', window: 'window',
    opening: 'opening', light: 'light', power: 'device', running: 'device', '': 'device',
  },
  lock: { '*': 'lock' },
  cover: { door: 'door', garage: 'garage', gate: 'gate', window: 'window', awning: 'awning', blind: 'blind', shutter: 'blind', shade: 'blind', curtain: 'curtain', '*': 'cover' },
  light: { '*': 'light' },
  switch: { '*': 'device' },
  input_boolean: { '*': 'device' },
};
// -> null for something that says nothing about whether the house can be left
export const kindOf = ({ id, deviceClass }) => {
  const kinds = KINDS[domainOf(id)] ?? {};
  return kinds[deviceClass ?? ''] ?? kinds['*'] ?? null;
};
export const canBeChecked = (thing) => kindOf(thing) !== null;

// What the form offers as a whole, by its id in the texts. Devices are missing here on purpose: a house has many switches, and only a
// few of them matter to somebody who leaves.
const GROUPS = {
  windows: ['window'],
  doors: ['door'],
  locks: ['lock'],
  garage: ['garage', 'gate'],
  contacts: ['opening'],
  covers: ['blind', 'awning', 'curtain', 'cover'],
  lights: ['light'],
  alarms: ['smoke', 'carbonMonoxide', 'gas', 'water'],
};
const groupOf = (thing) => Object.keys(GROUPS).find((id) => GROUPS[id].includes(kindOf(thing)));

//   house   everything in Home Assistant, null without an answer
//   chosen  the ids
//   -> [{ id, things, chosen: the ids of those that are looked at }] without the groups that this house has nothing of
export const groupsOf = (house, chosen) => Object.keys(GROUPS).map((id) => {
  const things = (house ?? []).filter((thing) => groupOf(thing) === id);
  return { id, things, chosen: things.map((thing) => thing.id).filter((each) => chosen.includes(each)) };
}).filter(({ things }) => things.length > 0);

// Adds some at once. What was in there before goes back to its place and has its name again.
//   saved  the list as the mirror has it
export const addThings = (list, saved, ids) => {
  const isIn = (id) => list.some((item) => item.entityId === id);
  const added = ids.filter((id) => !isIn(id)).map((id) => saved.find((item) => item.entityId === id) ?? { entityId: id, name: '' });
  return inOrder([...list, ...added], [...new Set([...weave(list.map(idOf), saved.map(idOf)), ...ids])]);
};
export const removeThings = (list, ids) => list.filter(({ entityId }) => !ids.includes(entityId));
