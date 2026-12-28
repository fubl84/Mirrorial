// The part of config.json that only the display reads: each layout with the settings of its parts written into it. Pure, for the backend
// and for the live picture in the browser. What goes in and out stands in test/fixtures/contract/README.md.

const GRID = { portrait: { columns: 24, rows: 48 }, landscape: { columns: 30, rows: 20 } };

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  return value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
};

// FNV-1a. A page on plain http:// has no crypto.subtle.
const hashOf = (value) => new TextEncoder().encode(JSON.stringify(sorted(value)))
  .reduce((hash, byte) => Math.imul(hash ^ byte, 0x01000193) >>> 0, 0x811c9dc5).toString(16).padStart(8, '0');

const everyTime = (isSeen) => ({ morning: isSeen('morning'), day: isSeen('day'), night: isSeen('night') });

// At which times of day a part is seen. Slides are seen when one of them is, and without any they are always there.
export const seenOf = (modules, id) => {
  const { seen, config: { pages } } = modules[id];
  if (!pages) return seen;
  const inside = pages.filter((page) => modules[page.id]).map((page) => seenOf(modules, page.id));
  return everyTime((time) => !inside.length || inside.some((each) => each[time]));
};

const gridsOf = ({ modules, layouts, scenes }, login) => {
  const settingsOf = (id) => {
    const { type, config: { pages, ...config } } = modules[id];
    if (type === 'house_check') return { ...config, ...login };
    if (type === 'home_assistant') return { ...config, enabled: true, entities: config.entityCards.map(({ entityId }) => entityId), ...login };
    return pages ? { ...config, modules: partsAt(pages) } : config;
  };
  // One phone removes a part while another one moves it. Until the settings are put right, its place stays empty.
  const partsAt = (places) => places.filter(({ id }) => modules[id]).map((place) => ({
    ...place, type: modules[place.id].type, config: settingsOf(place.id), ...(scenes && { seen: seenOf(modules, place.id) }),
  }));
  // The display takes the first part of a type for its data, and upright comes first.
  return Object.fromEntries(Object.entries(GRID).map(([side, grid]) => {
    const { gap, places } = layouts[side];
    return [side, { ...grid, gap, modules: partsAt(places) }];
  }));
};

//   homeAssistant  the stored secret { address, value }. Only the backend has it
// The updates are nothing for the wall. So this switch does not change `shown`.
export const forDisplay = ({ system: { updates, ...system }, theme, festive, scenes: times, modules, layouts }, { homeAssistant } = {}) => {
  const { tryOut, ...days } = festive;
  const scenes = times?.enabled ? times : null; // switched off, the display gets nothing new
  const { now, ...starts } = scenes ?? {};
  const grids = gridsOf({ modules, layouts, scenes });
  // Whether the wall is up to date can be asked from the page too, which knows neither the login nor what is only for a while.
  const shown = hashOf({ system, theme, festive: days, ...(scenes && { scenes: starts }), gridLayouts: grids, gridLayout: grids.portrait });
  const gridLayouts = homeAssistant ? gridsOf({ modules, layouts, scenes }, { url: homeAssistant.address, token: homeAssistant.value }) : grids;
  return { system, theme, festive, scenes, gridLayouts, gridLayout: gridLayouts.portrait, shown };
};
