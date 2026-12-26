import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import process from 'node:process';
import { after, before, beforeEach, test } from 'node:test';
import { forDisplay } from '../../../backend/src/settings/forDisplay.mjs';
import { setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { buildSite, openBrowser, openPage } from '../helpers/site.js';

// Everything together in a real browser: the page, the live picture in it, the backend, saving, Undo and going back. What the
// picture itself has to do is in test/livePicture.test.js. Without a built picture (scripts/build_preview.sh) these are left out.

const PICTURE = new URL('../../dist/preview/', import.meta.url);
const hasPicture = existsSync(PICTURE) && readdirSync(PICTURE).length > 0;
const options = { skip: !hasPicture && !process.env.MIRRORIAL_NEEDS_PICTURE && 'build the picture first: scripts/build_preview.sh', timeout: 90_000 };

const { en } = TEXTS;
const COLOR = '/theme/accentColor';
const GREEN = [34, 197, 94];

let site;
let browser;
let mirror;
before(async () => {
  if (options.skip) return;
  site = await buildSite('test/helpers/site.html');
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
beforeEach(async (t) => {
  if (options.skip) return;
  mirror = await startMirror({ folder: site.folder });
  await mirror.edit((tree) => setAt(tree, '/festive/christmas/enabled', false)); // its lights are green too
  t.after(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()));
    await mirror.close();
  });
});

const open = () => openPage(browser, mirror, { address: 'mirror/picture' });
const picture = (page) => page.getByRole('img', { name: en.picture.label });
const isDrawn = (page) => page.waitForFunction(() => document.querySelector('iframe') && !document.querySelector('[role="img"] + .bg-black'), null, { timeout: 60_000 });
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const press = (page, name) => bar(page).getByRole('button', { name, exact: true }).click();
const says = (page, words) => bar(page).getByText(words).waitFor();
const pick = (page, name) => page.locator(`[data-setting="${COLOR}"]`).getByRole('radio', { name, exact: true }).click();
const colorOf = async () => (await mirror.tree()).theme.accentColor;

// How much of the picture has this colour, in pixels.
const amountOf = async (page, color) => {
  const shot = (await picture(page).screenshot()).toString('base64');
  return page.evaluate(async ([data, wanted]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    let count = 0;
    for (let at = 0; at < pixels.length; at += 4) count += wanted.every((part, index) => Math.abs(pixels[at + index] - part) < 40);
    return count;
  }, [shot, color]);
};
const waitForGreen = async (page, isWanted) => {
  for (let tries = 0; tries < 50; tries += 1) {
    if ((await amountOf(page, GREEN) > 20) === isWanted) return;
    await page.waitForTimeout(200);
  }
  assert.fail(`the picture ${isWanted ? 'never gets' : 'keeps'} the new colour`);
};

test('a change is seen in the picture at once, on the mirror after Save, and gone from both after Undo', options, async () => {
  const page = await open();
  await isDrawn(page);
  await waitForGreen(page, false);
  const before = await colorOf();

  await pick(page, en.shell.colors.green);
  await waitForGreen(page, true);
  assert.equal(await colorOf(), before, 'the mirror has it only after Save');

  await press(page, en.shell.save);
  await says(page, en.shell.bar.saved);
  const tree = await mirror.tree();
  assert.deepEqual([tree.theme.accentColor.toLowerCase(), mirror.inFile('config').gridLayout.modules.length], ['#22c55e', tree.layouts.portrait.places.length]);
  assert.equal(mirror.inFile('config').shown, forDisplay(tree).shown, 'the wall gets what the picture shows');

  await press(page, en.shell.undo);
  await says(page, en.shell.bar.restored);
  await waitForGreen(page, false);
  assert.equal(await colorOf(), before);
  assert.deepEqual(page.problems, []);
  assert.ok(mirror.network.requests.some(({ url }) => url === 'https://api.open-meteo.com/v1/forecast'), 'the weather comes through the mirror');
});

test('going back over the save of another device asks first, and the picture goes back too', options, async () => {
  const page = await open();
  await isDrawn(page);
  await pick(page, en.shell.colors.green);
  await press(page, en.shell.save);
  await says(page, en.shell.bar.saved);
  await waitForGreen(page, true);
  await mirror.edit((tree) => setAt(tree, '/household/members/member_4/name', 'Benno'));

  await press(page, en.shell.undo);
  const sheet = page.getByRole('dialog', { name: en.shell.back.title });
  await sheet.getByText('Ben').waitFor();
  await sheet.getByRole('button', { name: en.shell.back.anyway }).click();
  await says(page, en.shell.bar.restored);
  await waitForGreen(page, false);
  const { household, theme } = await mirror.tree();
  assert.deepEqual([household.members.at(-1).name, theme.accentColor], ['Ben', '#FF8BBF']);
});

test('the picture asks for its data with the login of the page, and opens a closed login no second time', options, async () => {
  mirror.token = 'geheim-eins';
  const page = await open();
  await page.clock.install();
  await page.reload();
  await isDrawn(page);
  const asked = () => mirror.requests.filter(({ path }) => path === '/ha/entities').length;
  while (!asked()) await page.waitForTimeout(100);
  await page.answered();

  mirror.token = 'geheim-zwei';
  await page.evaluate(() => { window.settings.load(); });
  await page.getByRole('button', { name: en.shell.login.later }).click();
  const before = asked();
  await page.clock.runFor(31_000);
  while (asked() === before) await page.waitForTimeout(100);
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole('dialog').count(), 0);

  await page.getByRole('button', { name: en.shell.login.now }).click();
  await page.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-zwei');
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const refused = asked();
  await page.clock.runFor(31_000);
  while (asked() === refused) await page.waitForTimeout(100);
  assert.equal(await page.getByRole('dialog').count(), 0);
});
