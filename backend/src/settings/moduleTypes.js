// The parts of the mirror: which settings each has, how large a new one is, how small it can be to be read, and at which times of
// day it is seen. Sizes are in cells of the grid, 24 x 48 upright and 30 x 20 sideways. A new kind of part is one more entry here.

const { POLLEN } = require('../air/levels');
const {
  choice, flag, group, list, maybe, number, text,
} = require('./schema');

const GRID = { portrait: { columns: 24, rows: 48 }, landscape: { columns: 30, rows: 20 } };

const ALIGN = ['stretch', 'start', 'center', 'end'];
const align = choice('stretch', ALIGN);

const TILE_NAME = 40; // characters
const isTidy = (name) => name === name.replace(/\s+/g, ' ').trim();
const thing = {
  entityId: text('', { isReadable: Boolean }),
  name: text('', { most: TILE_NAME, isReadable: isTidy }), // '' stands for the name from Home Assistant
};
const tile = group({
  ...thing,
  icon: text('auto'),
  displayType: choice('medium', ['small', 'medium', 'large']),
  color: text('', { isReadable: (color) => /^(#[0-9a-f]{6})?$/.test(color) }), // '' stands for the usual colours
});

const NEAR_US = ['home_airport', 'closest_train_station', 'closest_bus_station', 'closest_tube_station'];
const anchor = (usual) => choice(usual, ['home', 'custom', 'saved_place', 'member_work', 'member_school', ...NEAR_US]);
const way = group({
  id: text('', { isReadable: Boolean }),
  label: text(),
  enabled: flag(true),
  originType: anchor('home'),
  originReferenceId: text(),
  originLabel: text(),
  originAddress: text(),
  destinationType: anchor('custom'),
  destinationReferenceId: text(),
  destinationLabel: text(),
  destinationAddress: text(),
  mode: choice('car', ['car', 'bike', 'walk', 'public_transport']),
});

const MOST_PAGES = 3;

const spot = { lat: maybe(number(null, { from: -90, to: 90, isWhole: false })), lon: maybe(number(null, { from: -180, to: 180, isWhole: false })) };
const isWholeSpot = ({ lat, lon }, path) => ((lat === null) === (lon === null) ? [] : [{ path: `${path}/${lat === null ? 'lat' : 'lon'}`, code: 'missing' }]);

const MOST_THINGS = 200; // of a house check. The live picture asks for all of them in one address

const MOST_LINES = 60;
const MOST_ENDS = 60; // of one line

const ALWAYS = { morning: true, day: true, night: true };
const NOT_AT_NIGHT = { morning: true, day: true, night: false };
const BY_DAY = { morning: false, day: true, night: false };

const TYPES = {
  clock: {
    config: group({ showSeconds: flag(false) }),
    size: { portrait: [12, 9], landscape: [10, 8] },
    smallest: { portrait: [6, 4], landscape: [5, 3] },
    seen: ALWAYS,
  },
  weather: {
    // Without coordinates the place is only a text, and is looked up.
    config: group({ displayName: text(), location: text(), ...spot }, { also: isWholeSpot }),
    size: { portrait: [12, 12], landscape: [10, 10] },
    smallest: { portrait: [6, 4], landscape: [5, 3] },
    seen: NOT_AT_NIGHT,
  },
  calendar: {
    config: group({ viewMode: choice('list', ['list', 'day_cards']), maxItems: number(5, { from: 1, to: 10 }), daysToShow: number(4, { from: 1, to: 7 }) }),
    size: { portrait: [12, 12], landscape: [10, 10] },
    smallest: { portrait: [8, 8], landscape: [6, 6] },
    seen: BY_DAY,
  },
  daily_brief: {
    config: group({}),
    size: { portrait: [24, 12], landscape: [15, 8] },
    smallest: { portrait: [10, 5], landscape: [8, 4] },
    seen: ALWAYS,
  },
  bins: {
    // The dates belong to the household and not to a part, so the brief reminds of them without any.
    config: group({}),
    size: { portrait: [12, 6], landscape: [10, 5] },
    smallest: { portrait: [6, 3], landscape: [5, 3] },
    seen: NOT_AT_NIGHT, // the evening before, the brief says it
  },
  hours_ahead: {
    // The town is that of the weather part, and the entries are those of the calendar.
    config: group({}),
    size: { portrait: [12, 8], landscape: [10, 6] },
    smallest: { portrait: [6, 4], landscape: [5, 3] },
    seen: NOT_AT_NIGHT,
  },
  air: {
    // The place is that of the weather part.
    config: group({ pollen: group(Object.fromEntries(POLLEN.map((kind) => [kind, flag(true)]))), uv: flag(true), air: flag(true) }),
    size: { portrait: [12, 6], landscape: [10, 5] },
    smallest: { portrait: [8, 4], landscape: [6, 3] },
    seen: NOT_AT_NIGHT,
  },
  departures: {
    config: group({
      stop: group({ name: text(), town: text(), ...spot }, { also: isWholeSpot }), // '' stands for no stop yet
      walkMinutes: number(0, { from: 0, to: 60 }),
      // The id of a line is its name. Without an end it is both directions, and without a line it is everything.
      lines: list(group({ id: text('', { isReadable: Boolean }), to: list(text('', { isReadable: Boolean }), { most: MOST_ENDS, isOnce: true }) }), { most: MOST_LINES }),
    }),
    size: { portrait: [12, 8], landscape: [10, 6] },
    smallest: { portrait: [8, 4], landscape: [6, 3] },
    seen: NOT_AT_NIGHT,
  },
  home_assistant: {
    config: group({ entityCards: list(tile) }),
    size: { portrait: [12, 10], landscape: [10, 8] },
    smallest: { portrait: [5, 4], landscape: [4, 3] },
    seen: BY_DAY,
  },
  house_check: {
    // Each thing stands there by itself and not as "all windows", so one that Home Assistant has lost is missed.
    config: group({ things: list(group(thing), { most: MOST_THINGS }) }),
    size: { portrait: [12, 6], landscape: [10, 5] },
    smallest: { portrait: [8, 4], landscape: [6, 3] },
    seen: NOT_AT_NIGHT, // as long as somebody is up, lamps are on, and that would be a long list
  },
  travel_time: {
    config: group({ items: list(way) }),
    size: { portrait: [12, 7], landscape: [10, 6] },
    smallest: { portrait: [8, 5], landscape: [6, 3] },
    seen: NOT_AT_NIGHT,
  },
  notes: {
    // The notes are no settings (notes/store.js). Without one, nothing of this part is to be seen.
    config: group({}),
    size: { portrait: [24, 10], landscape: [15, 7] },
    smallest: { portrait: [10, 6], landscape: [8, 4] }, // for a note of 140 letters
    seen: ALWAYS,
  },
  // Seen when one of its pages is.
  module_rotator: {
    config: group({
      rotationSeconds: number(10, { from: 3, to: 120 }),
      animation: choice('swipe', ['swipe', 'blend', 'lift', 'none']),
      pages: list(group({ id: text('', { isReadable: Boolean }), align }), { most: MOST_PAGES }),
    }),
    size: { portrait: [12, 12], landscape: [10, 10] },
    smallest: { portrait: [8, 6], landscape: [6, 5] },
  },
};

const inCells = (sides) => Object.fromEntries(Object.entries(sides).map(([side, [w, h]]) => [side, { w, h }]));

// For the page: { [type]: { config, seen, size, smallest } }. `config` and `seen` are what a new part starts with.
const moduleTypes = Object.fromEntries(Object.entries(TYPES).map(([type, { config, seen, size, smallest }]) => [
  type, { config: config.read({}), ...(seen && { seen }), size: inCells(size), smallest: inCells(smallest) },
]));

const configRules = Object.fromEntries(Object.entries(TYPES).map(([type, { config }]) => [type, config]));

module.exports = { GRID, align, configRules, moduleTypes };
