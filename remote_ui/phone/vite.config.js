import react from '@vitejs/plugin-react';
import autoprefixer from 'autoprefixer';
import { fileURLToPath } from 'node:url';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import tailwind from './tailwind.config.js';

// The page for the phones: `npm run build:phone`. It is no part of the mirror. A web server gives it out beside the relay, and the
// folder relay/dist has all that belongs there.
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('.'),
  publicDir: here('../public'),
  plugins: [react()],
  css: { postcss: { plugins: [tailwindcss(tailwind), autoprefixer()] } },
  // letters.mjs stands in the folder of the backend and would take the one from there. Both are the same version (test/phone.test.js).
  resolve: { dedupe: ['hpke'] },
  build: {
    outDir: here('../../relay/dist'),
    emptyOutDir: true,
    assetsInlineLimit: 0, // the rules of the page allow nothing that stands in the page itself
    modulePreload: { polyfill: false },
  },
});
