import { STANDARD_COLORS, isColor, ownColors } from './tileColors.js';

// The tiles of Home Assistant on the mirror. A tile is one entry of `entityCards` in the settings of the part:
//   { entityId, icon, displayType, name, color }   name and color are '' for those from Home Assistant and the standard ones
// A thing is what Home Assistant says about it: { id, name, state, domain, unit, deviceClass, temperature }, the last one for a thermostat

export const MAX_NAME = 40; // as in backend/src/settings/moduleTypes.js
// The mirror stores a name without blanks around it and with single ones inside.
export const tidyName = (text) => text.replace(/\s+/g, ' ').trim();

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

//   origin  its name in Home Assistant, when it is known
export const nameOf = (tile, origin) => tile.name.trim() || origin || tile.entityId;

export const hasValue = (thing) => Boolean(thing) && !['unavailable', 'unknown'].includes(thing.state);

// What Home Assistant calls a state, in the words of the mirror. _stateWords in ha_tile.dart has the same.
const STATES = {
  en: { not_home: 'away', home: 'at home', heat: 'heat', cool: 'cool', heat_cool: 'heat/cool', auto: 'automatic', dry: 'dry', fan_only: 'fan' },
  de: {
    on: 'an', off: 'aus', open: 'offen', closed: 'zu', opening: 'geht auf', closing: 'geht zu',
    locked: 'abgeschlossen', unlocked: 'aufgeschlossen', locking: 'wird abgeschlossen', unlocking: 'wird aufgeschlossen', jammed: 'klemmt',
    not_home: 'unterwegs', home: 'zu Hause', heat: 'heizen', cool: 'kühlen', heat_cool: 'heizen/kühlen', auto: 'automatisch', dry: 'trocknen', fan_only: 'lüften',
  },
};
// A contact at a door only says on and off, and means open and closed.
const OPENING = { on: 'open', off: 'closed' };
const CONTACTS = { door: OPENING, garage_door: OPENING, window: OPENING, opening: OPENING, lock: { on: 'unlocked', off: 'locked' } };
const wordFor = ({ state, domain, deviceClass }, language) => {
  const plain = state.toLowerCase();
  const meant = (domain === 'binary_sensor' && CONTACTS[deviceClass?.toLowerCase()]?.[plain]) || plain;
  return STATES[language === 'de' ? 'de' : 'en'][meant] ?? meant.replaceAll('_', ' ');
};
const capital = (text) => text.replace(/^./, (first) => first.toUpperCase());
const numberIn = (language, text) => (language === 'de' && /^-?\d+\.\d+$/.test(text) ? text.replace('.', ',') : text);

// "18.5°C", and on a mirror that speaks German "18,5°C".
//   language  of the mirror, not of the page
export const valueText = (thing, language) => {
  const { state, domain, unit, temperature } = thing;
  // The state of a thermostat is its mode. How warm it is stands beside it, without a unit.
  if (domain === 'climate') return Number.isFinite(temperature) ? `${numberIn(language, String(temperature))}°` : capital(wordFor(thing, language));
  // Somebody who is neither at home nor away is in a place that the family has named.
  if (domain === 'person' || domain === 'device_tracker') return ['home', 'not_home'].includes(state) ? capital(wordFor(thing, language)) : state;
  return `${numberIn(language, state)}${unit ?? ''}`;
};

// What the tile says on the mirror, as HATileContent in display_app/lib/widgets/modules/ha_tile.dart. Null without a value.
//   icons  the ids that exist
export const contentOf = (tile, thing, icons, language) => {
  if (!hasValue(thing)) return null;
  const isOn = ON_STATES.includes(thing.state.toLowerCase());
  const tone = isOnOff(tile.entityId) ? (isOn ? 'on' : 'off') : 'value';
  return {
    name: nameOf(tile, thing.name),
    value: tone === 'value' ? valueText(thing, language) : wordFor(thing, language).toUpperCase(),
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

// -> the tiles with a new one at the end
export const addTile = (tiles, thing) => (
  tiles.some(({ entityId }) => entityId === thing.id) ? tiles : [...tiles, { entityId: thing.id, icon: 'auto', displayType: sizeFor(thing), name: '', color: '' }]
);
