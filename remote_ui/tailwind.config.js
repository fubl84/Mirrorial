import process from 'node:process'
import { COLORS } from './src/ui/tokens.js'

// The pages with every kind of field are only in the build for the tests (test/helpers/site.js).
const testPages = process.env.MIRRORIAL_TEST_PAGES ? ['./test/helpers/*.jsx'] : []

/** @type {import('tailwindcss').Config} */
export default {
  // A finger does not hover. Without this the last thing that was tapped stays lit.
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{js,jsx}', ...testPages],
  theme: {
    extend: {
      colors: COLORS,
      fontFamily: { hand: ['NoteSigns', 'Handwriting', 'cursive'] },
      borderRadius: { card: '18px', control: '13px' },
      // In rem, so that they follow the text size that somebody has set in the browser. 16 px are 1rem.
      fontSize: { tiny: '0.78rem', small: ['0.844rem', '1.45'], label: '0.9rem', title: '1.125rem', heading: '1.25rem', 'heading-large': '1.6875rem' },
    },
  },
  plugins: [],
}
