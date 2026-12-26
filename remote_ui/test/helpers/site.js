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
//   start  another first file than index.html, for a page with something of the test in it: test/helpers/site.html has pages with
//          every part of ui/ in the place of some real ones, test/modules/site.html one page for the forms of the parts, and
//          test/newPart/site.html a kind of part that does not exist
// -> { folder, remove }
export const buildSite = async (start = 'index.html') => {
  const folder = mkdtempSync(join(tmpdir(), 'mirrorial-page-'));
  process.chdir(ROOT); // Tailwind looks for its files from here
  if (start !== 'index.html') process.env.MIRRORIAL_TEST_PAGES = '1';
  await build({ root: ROOT, logLevel: 'error', build: { outDir: folder, emptyOutDir: true, rollupOptions: { input: join(ROOT, start) } } });
  if (start !== 'index.html') renameSync(join(folder, start), join(folder, 'index.html'));
  return { folder, remove: () => rmSync(folder, { recursive: true, force: true }) };
};

export const SIZES = { computer: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

// No page of a test reaches the internet: everything but this computer goes to a proxy that is not there. A route of Playwright
// alone does not help, it does not see where a redirect leads.
const ONLY_HERE = { server: 'http://127.0.0.1:9', bypass: '127.0.0.1,localhost' };

// The live picture is a second app, which has tests of its own (test/pages/picture.test.js). Without a graphics card it keeps the
// page busy, twice as much on Christmas Eve, and then a test would depend on the day. In a page of this
// browser boxes stand in its place, as on a mirror that has none.
export const withoutPicture = (browser) => ({
  newContext: async (options) => {
    const context = await browser.newContext(options);
    await context.route('**/preview/**', (route) => route.fulfill({ status: 404 }));
    return context;
  },
});

// Whether a person sees it: inside of the window, and not under the bars at its lower edge.
export const isInView = (locator) => locator.evaluate((element) => {
  const { top, bottom } = element.getBoundingClientRect();
  const edges = [...document.querySelectorAll('nav, [data-over-page]')].filter((bar) => bar.checkVisibility() && getComputedStyle(bar).position === 'fixed').map((bar) => bar.getBoundingClientRect().top).filter((edge) => edge > innerHeight / 2);
  return top >= 0 && bottom <= Math.min(innerHeight, ...edges);
});
export const comesIntoView = async (locator, what) => {
  for (let turn = 0; turn < 40; turn += 1) {
    if (await isInView(locator)) return;
    await locator.page().waitForTimeout(50);
  }
  throw new Error(`It is out of sight: ${what}`);
};

// Opens the page of a mirror like a new device, or like one that is in: with the key for `token`.
//   problems    what the browser complained about
//   answered()  waits until the mirror has answered everything that the page has asked
export const openPage = async (browser, mirror, { size = 'computer', language = 'en', address = '', token = mirror.token, ...more } = {}) => {
  const isPhone = size === 'phone';
  const context = await browser.newContext({ viewport: SIZES[size] ?? size, locale: language === 'de' ? 'de-DE' : 'en-GB', timezoneId: 'Europe/Berlin', hasTouch: isPhone, isMobile: isPhone, proxy: ONLY_HERE, ...more });
  if (token) await context.addInitScript((key) => { localStorage.setItem('mirrorial.deviceKey', key); }, keyOf(token));
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) problems.push(message.text()); });
  const asked = new Set();
  page.on('request', (request) => { if (request.url().startsWith(`${mirror.url}api/`)) asked.add(request); });
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (request) => asked.delete(request));
  const answered = async (most = Infinity) => {
    const end = Date.now() + most;
    // One answer can lead to the next question.
    do await page.waitForTimeout(100); while (asked.size && Date.now() < end);
  };
  await page.goto(`${mirror.url}#/${address}`);
  // What comes late moves the page, and then a click lands beside its button. An answer that a test holds back never comes.
  await answered(2000);
  return Object.assign(page, { answered, problems });
};

// The mirror under a name, as a phone in the Wi-Fi sees it. At `localhost` the page takes itself for the mirror and shows no code.
export const HOST = 'http://mirror.example:3000';
export const openByName = async (browser, mirror, address, options) => {
  const context = await browser.newContext({ viewport: SIZES.computer, locale: 'en-GB', ...options });
  context.setDefaultTimeout(8000);
  let isOver = false;
  context.on('close', () => { isOver = true; });
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (!url.startsWith(`${HOST}/`)) return route.abort();
    try {
      return await route.fulfill({ response: await route.fetch({ url: url.replace(`${HOST}/`, mirror.url) }) });
    } catch (error) {
      if (isOver) return undefined; // the test has ended before the answer
      throw error;
    }
  });
  const page = await context.newPage();
  page.problems = [];
  await page.goto(`${HOST}/${address}`);
  return page;
};
