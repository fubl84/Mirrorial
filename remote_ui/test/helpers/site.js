import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { keyOf } from './mirror.js';

export { openBrowser } from './browser.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// Builds the page as the mirror gets it, into a folder for the test.
//   withTestPages  pages with every part of ui/ stand in the place of some real ones (TestPages.jsx)
// -> { folder, remove }
export const buildSite = async ({ withTestPages = false } = {}) => {
  const folder = mkdtempSync(join(tmpdir(), 'mirrorial-page-'));
  process.chdir(ROOT); // Tailwind looks for its files from here
  if (withTestPages) process.env.MIRRORIAL_TEST_PAGES = '1';
  await build({ root: ROOT, logLevel: 'error', build: { outDir: folder, emptyOutDir: true, ...(withTestPages ? { rollupOptions: { input: join(ROOT, 'test/helpers/site.html') } } : {}) } });
  if (withTestPages) renameSync(join(folder, 'test/helpers/site.html'), join(folder, 'index.html'));
  return { folder, remove: () => rmSync(folder, { recursive: true, force: true }) };
};

export const SIZES = { computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

// No page of a test reaches the internet: everything but this computer goes to a proxy that is not there. A route of Playwright
// alone does not help, it does not see where a redirect leads.
const ONLY_HERE = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost' };

// Opens the page of a mirror like a new device, or like one that is in: with the key for `token`.
//   problems  what the browser complained about
export const openPage = async (browser, mirror, { size = 'computer', language = 'en', address = '', token = mirror.token, ...more } = {}) => {
  const isPhone = size === 'phone';
  const context = await browser.newContext({ viewport: SIZES[size] ?? size, locale: language === 'de' ? 'de-DE' : 'en-GB', timezoneId: 'Europe/Berlin', hasTouch: isPhone, isMobile: isPhone, proxy: ONLY_HERE, ...more });
  if (token) await context.addInitScript((key) => { localStorage.setItem('mirrorial.deviceKey', key); }, keyOf(token));
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  await page.goto(`${mirror.url}#/${address}`);
  return Object.assign(page, { problems });
};
