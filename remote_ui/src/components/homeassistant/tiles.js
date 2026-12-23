import { STANDARD_COLORS, isColor, ownColors } from './tileColors.js';

// The tiles of Home Assistant on the mirror. A tile is one entry of moduleSettings.home_assistant.entityCards:
//   { entityId, icon, displayType, name?, color? }
// A thing is what Home Assistant says about it: { id, name, state, domain, unit, deviceClass }

export const MAX_NAME = 40; // as in backend/src/config/normalize.js

export const SIZES = [
  { id: 'small', label: 'Small' },
  { id: 'medium', label: 'Medium' },
  { id: 'large', label: 'Large' },
];

const ON_OFF_DOMAINS = ['light', 'switch', 'binary_sensor', 'input_boolean', 'fan', 'lock', 'cover'];
const ON_STATES = ['on', 'active', 'home', 'open', 'unlocked'];
const STATES_TO_SHOW = { lock: ['unlocked', 'locked'], cover: ['open', 'closed'] };

export const domainOf = (entityId) => entityId.split('.')[0];
export const isOnOff = (entityId) => ON_OFF_DOMAINS.includes(domainOf(entityId));
// How a thing that can be on and off is called in both states.
export const bothStates = (entityId) => STATES_TO_SHOW[domainOf(entityId)] ?? ['on', 'off'];

const kindOf = ({ domain, unit, deviceClass }) => {
  if (domain === 'climate' || deviceClass?.toLowerCase() === 'temperature' || unit?.includes('°')) return 'temperature';
  if (deviceClass?.toLowerCase() === 'humidity' || unit === '%') return 'humidity';
  return 'value';
};

const iconFor = ({ id, domain, ...thing }) => {
  const known = { light: 'lightbulb', switch: 'power', input_boolean: 'power', fan: 'fan', lock: 'lock' }[domain];
  if (known) return known;
  if (isOnOff(id)) return 'toggle';
  return { temperature: 'thermometer', humidity: 'droplets', value: 'activity' }[kindOf({ domain, ...thing })];
};

// Without a colour of its own a tile is coloured by what it is.
const colorsFor = (tile, thing, tone) => (
  isColor(tile.color) ? ownColors(tile.color, tone) : STANDARD_COLORS[tone === 'value' ? kindOf(thing) : tone]
);

export const nameOf = (tile, thing) => tile.name || thing?.name || tile.entityId;

export const hasValue = (thing) => Boolean(thing) && !['unavailable', 'unknown'].includes(thing.state);

// What the tile says on the mirror, as HATileContent in display_app/lib/widgets/modules/ha_tile.dart. Null without a value.
//   icons  the ids that exist
export const contentOf = (tile, thing, icons) => {
  if (!hasValue(thing)) return null;
  const isOn = ON_STATES.includes(thing.state.toLowerCase());
  const tone = isOnOff(tile.entityId) ? (isOn ? 'on' : 'off') : 'value';
  return {
    name: nameOf(tile, thing),
    value: tone === 'value' ? `${thing.state}${thing.unit ?? ''}` : thing.state.replaceAll('_', ' ').toUpperCase(),
    icon: icons.includes(tile.icon) ? tile.icon : iconFor(thing),
    tone,
    colors: colorsFor(tile, thing, tone),
  };
};

// A size at which the text finds room in a row, as fittingSize in display_app/lib/models/ha_tile_colors.dart.
export const fittingSize = (letters, { size, room, atLeast }) => Math.max(atLeast, Math.min(size, room / (0.6 * Math.max(1, letters))));

const sizeFor = (thing) => {
  if (isOnOff(thing.id)) return 'small';
  return thing.domain === 'climate' ? 'large' : 'medium';
};

// Everything below takes the list of tiles and gives a new one.

export const addTile = (tiles, thing) => (
  tiles.some(({ entityId }) => entityId === thing.id) ? tiles : [...tiles, { entityId: thing.id, icon: 'auto', displayType: sizeFor(thing) }]
);

export const removeTile = (tiles, entityId) => tiles.filter((tile) => tile.entityId !== entityId);

const insert = (tiles, index, tile) => [...tiles.slice(0, index), tile, ...tiles.slice(index)];

// Puts a removed tile back to where it was.
export const restoreTile = (tiles, tile, index) => (
  tiles.some(({ entityId }) => entityId === tile.entityId) ? tiles : insert(tiles, index, tile)
);

export const moveTile = (tiles, entityId, to) => {
  const tile = tiles.find((other) => other.entityId === entityId);
  return tile ? insert(removeTile(tiles, entityId), Math.max(0, to), tile) : tiles;
};

// An empty name or colour goes away, and with it the choice of the family.
export const changeTile = (tiles, entityId, changes) => tiles.map((tile) => (
  tile.entityId === entityId ? Object.fromEntries(Object.entries({ ...tile, ...changes }).filter(([, value]) => value !== '')) : tile
));

export const withTiles = (settings, entityCards) => ({ ...settings, entityCards, entities: entityCards.map(({ entityId }) => entityId) });
