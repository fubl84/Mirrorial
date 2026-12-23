// The colours of a tile, worked out as the display does it in display_app/lib/models/ha_tile_colors.dart. The reasons for the
// numbers are there, and display_app/test/ha_tiles.json holds both to the same results.
//   ink            name and value
//   accent         icon, dot and state
//   badge          behind the icon
//   border, top, bottom

export const STANDARD_COLORS = {
  on: { ink: '#ffffff', accent: '#86efac', badge: '#86efac29', border: '#34d39933', top: '#0f2419cc', bottom: '#07130ecc' },
  off: { ink: '#ffffff', accent: '#cbd5e1', badge: '#cbd5e129', border: '#e2e8f026', top: '#151b2acc', bottom: '#080c12cc' },
  temperature: { ink: '#ffffff', accent: '#fbbf24', badge: '#fbbf2429', border: '#f59e0b33', top: '#271507cc', bottom: '#120903cc' },
  humidity: { ink: '#ffffff', accent: '#7dd3fc', badge: '#7dd3fc29', border: '#38bdf833', top: '#081d2dcc', bottom: '#04111bcc' },
  value: { ink: '#ffffff', accent: '#67e8f9', badge: '#67e8f929', border: '#22d3ee33', top: '#0b2027cc', bottom: '#061217cc' },
};
export const QUIET_COLORS = { ink: '#ffffffc7', accent: '#ffffff99', badge: '#ffffff0f', border: '#ffffff1a', top: '#ffffff0a', bottom: '#ffffff0a' };

const BLACK = [0, 0, 0];
const WHITE = [1, 1, 1];

export const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value ?? '');
const read = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);
const write = (color) => `#${color.map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('')}`;

const mix = (from, to, share) => from.map((part, index) => part + (to[index] - part) * share);

const luminance = (color) => {
  const [red, green, blue] = color.map((part) => (part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
// WCAG 2.2, from 1 to 21
const contrast = (a, b) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};
export const contrastBetween = (a, b) => contrast(read(a), read(b));

const STEPS = 20;
const lighten = (color, against, atLeast) => {
  for (let step = 0; step < STEPS; step += 1) {
    const lighter = mix(color, WHITE, step / STEPS);
    if (contrast(lighter, against) >= atLeast) return lighter;
  }
  return WHITE;
};

//   color  '#3b82f6'
//   tone   'on', 'off' or 'value'
export const ownColors = (color, tone) => {
  const own = read(color);
  const off = mix(BLACK, own, 0.12);
  const base = { on: () => lighten(own, off, 3.1), off: () => off, value: () => mix(BLACK, own, 0.4) }[tone]();
  const ink = contrast(WHITE, base) >= contrast(BLACK, base) ? WHITE : BLACK;
  const shade = mix(base, ink === WHITE ? BLACK : WHITE, 0.25);
  const colors = {
    ink, accent: tone === 'on' ? ink : lighten(own, base, 4.6), badge: shade, border: mix(base, own, 0.4), top: base, bottom: shade,
  };
  return Object.fromEntries(Object.entries(colors).map(([name, value]) => [name, write(value)]));
};

// Differ clearly from each other on the mirror.
export const GOOD_COLORS = [
  { id: '#ef4444', label: 'Red' },
  { id: '#f97316', label: 'Orange' },
  { id: '#facc15', label: 'Yellow' },
  { id: '#22c55e', label: 'Green' },
  { id: '#14b8a6', label: 'Turquoise' },
  { id: '#3b82f6', label: 'Blue' },
  { id: '#a855f7', label: 'Purple' },
  { id: '#ec4899', label: 'Pink' },
];
