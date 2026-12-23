import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PAGE = 'test/modules/site.html';

// Builds the page with ModulePage.jsx in the place of the page Mirror. -> { folder, remove }
export const buildModules = async () => {
  const folder = mkdtempSync(join(tmpdir(), 'mirrorial-modules-'));
  process.chdir(ROOT); // Tailwind looks for its files from here
  await build({ root: ROOT, logLevel: 'error', build: { outDir: folder, emptyOutDir: true, rollupOptions: { input: join(ROOT, PAGE) } } });
  renameSync(join(folder, PAGE), join(folder, 'index.html'));
  return { folder, remove: () => rmSync(folder, { recursive: true, force: true }) };
};
