import { COLORS } from '../src/ui/tokens.js';

// The colours of the page for the phone. In the dark it looks like the settings page, and by day it is bright: somebody writes outside.
// The names are those of src/ui/tokens.js, so its parts can be used here too.
export const LIGHT = {
  page: '#fbf2ec',
  card: '#fffaf6',
  raised: '#f6e8df',
  input: '#fffaf6',
  line: '#ecdcd3',
  control: '#8a7180',
  ink: '#2b1722',
  soft: '#6e5562',
  pink: '#a8245f',
  amber: '#7a4d00',
  green: '#17714a',
  red: '#a3262a',
  frame: '#e9d6ca',
};
export const DARK = { ...Object.fromEntries(Object.keys(LIGHT).map((name) => [name, COLORS[name]])), frame: COLORS.line };

// The main button is the same in both.
export const MAIN = { behind: COLORS.pink, ink: COLORS.onpink };

const BACKGROUNDS = ['page', 'card', 'raised', 'input'];
export const PAIRS = [
  ...['ink', 'soft', 'pink', 'amber', 'green', 'red'].flatMap((color) => BACKGROUNDS.map((behind) => [color, behind, 4.5])),
  ...['page', 'card', 'input'].map((behind) => ['control', behind, 3]),
];
