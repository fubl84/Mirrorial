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

const gridsOf = (modules, layouts, login) => {
  const settingsOf = (id) => {
    const { type, config: { pages, ...config } } = modules[id];
    if (type === 'house_check') return { ...config, ...login };
    if (type === 'home_assistant') return { ...config, enabled: true, entities: config.entityCards.map(({ entityId }) => entityId), ...login };
    return pages ? { ...config, modules: partsAt(pages) } : config;
  };
  // One phone removes a part while another one moves it. Until the settings are put right, its place stays empty.
  const partsAt = (places) => places.filter(({ id }) => modules[id]).map((place) => ({ ...place, type: modules[place.id].type, config: settingsOf(place.id) }));
  // The display takes the first part of a type for its data, and upright comes first.
  return Object.fromEntries(Object.entries(GRID).map(([side, grid]) => {
    const { gap, places } = layouts[side];
    return [side, { ...grid, gap, modules: partsAt(places) }];
  }));
};

//   homeAssistant  the stored secret { address, value }. Only the backend has it
export const forDisplay = ({ system, theme, festive, modules, layouts }, { homeAssistant } = {}) => {
  const { tryOut, ...days } = festive;
  const grids = gridsOf(modules, layouts);
  // Whether the wall is up to date can be asked from the page too, which knows neither the login nor what is only tried out.
  const shown = hashOf({ system, theme, festive: days, gridLayouts: grids, gridLayout: grids.portrait });
  const gridLayouts = homeAssistant ? gridsOf(modules, layouts, { url: homeAssistant.address, token: homeAssistant.value }) : grids;
  return { system, theme, festive, gridLayouts, gridLayout: gridLayouts.portrait, shown };
};
