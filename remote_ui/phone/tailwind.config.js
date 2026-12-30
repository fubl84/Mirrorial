import base from '../tailwind.config.js';
import { DARK, LIGHT, MAIN } from './colors.js';

const numbers = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(' ');
const variables = (colors) => Object.fromEntries(Object.entries(colors).map(([name, hex]) => [`--${name}`, numbers(hex)]));

/** @type {import('tailwindcss').Config} */
export default {
  future: base.future,
  // From the folder remote_ui, where the page is built. Of the parts only those that are used here.
  content: ['./phone/index.html', './phone/*.{js,jsx}', ...['NoteField', 'Handwriting', 'Lead', 'Announce'].map((name) => `./src/ui/${name}.jsx`), './src/ui/styles.js'],
  theme: { extend: { ...base.theme.extend, colors: { ...Object.fromEntries(Object.keys(LIGHT).map((name) => [name, `rgb(var(--${name}) / <alpha-value>)`])), main: MAIN.behind, onmain: MAIN.ink } } },
  plugins: [({ addBase }) => addBase({
    ':root': { 'color-scheme': 'light', ...variables(LIGHT) },
    '@media (prefers-color-scheme: dark)': { ':root': { 'color-scheme': 'dark', ...variables(DARK) } },
    // A piece of the mirror is black by day too.
    '.glass': { 'color-scheme': 'dark', ...variables(DARK) },
  })],
};
