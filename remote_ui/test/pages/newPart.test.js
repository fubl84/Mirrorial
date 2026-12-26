import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { checkRules } from '../helpers/rules.js';
import { buildSite, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// A new kind of part is one entry in the table of the mirror (backend/src/settings/moduleTypes.js) and one in the table of the page
// (src/modules/index.js, here in test/newPart/site.jsx). No page has to know it by name. The part here does not exist.

const require = createRequire(import.meta.url);
const { configRules, moduleTypes } = require('../../../backend/src/settings/moduleTypes.js');
const { group, text } = require('../../../backend/src/settings/schema.js');
configRules.greeting = group({ words: text('') });
moduleTypes.greeting = { config: { words: '' }, size: { portrait: { w: 12, h: 6 }, landscape: { w: 10, h: 5 } }, smallest: { portrait: { w: 6, h: 3 }, landscape: { w: 5, h: 3 } } };

const { en } = TEXTS;

let site;
let browser;
let mirror;
before(async () => {
  site = await buildSite('test/newPart/site.html');
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
beforeEach(async (context) => {
  mirror = await startMirror({ folder: site.folder });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const button = (where, name) => where.getByRole('button', { name, exact: true });
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const save = async (page) => {
  await button(bar(page), en.shell.save).click();
  await bar(page).getByText(en.shell.bar.saved, { exact: true }).waitFor();
};
const greetings = async () => Object.entries((await mirror.tree()).modules).filter(([, { type }]) => type === 'greeting');

test('one entry in each table is enough for a new kind of part', async () => {
  const page = await openPage(withoutPicture(browser), mirror, { address: 'mirror' });
  const panel = page.locator('[data-panel]');
  await button(page, en.mirror.addPart).click();
  const offers = panel.getByRole('listitem').filter({ hasText: en.modules.about.clock }).locator('..').getByRole('button');
  assert.equal(await offers.count(), Object.keys(moduleTypes).length, 'the page has every kind that the mirror has');
  await panel.getByRole('button', { name: /A few kind words/ }).click();

  // It hangs on the mirror and has its settings beside the picture.
  await panel.getByRole('heading', { name: 'Greeting' }).waitFor();
  await panel.getByLabel('Words').fill('Moin');
  await checkRules(page, 'a new kind of part');
  await save(page);
  const [[id, { config }], ...more] = await greetings();
  assert.deepEqual([config, more], [{ words: 'Moin' }, []]);
  const { x, y, w, h } = (await mirror.tree()).layouts.portrait.places.find((place) => place.id === id);
  assert.ok(w >= 6 && h >= 3, `it can be read: ${w} x ${h} at ${x}, ${y}`);
  assert.ok(JSON.stringify(mirror.inFile('config').gridLayouts.portrait).includes('"Moin"'), 'the display gets it');

  // Home says what it shows, and leads to it.
  await page.getByRole('navigation').first().getByRole('link', { name: new RegExp(`^${en.home.title}`) }).click();
  const row = page.getByRole('list', { name: en.home.parts.title }).getByRole('link', { name: /^Greeting/ });
  assert.match(await row.textContent(), /Moin/);
  await row.click();

  // A change has a name, and the link to it leads to the field.
  await panel.getByLabel('Words').fill('Moin moin');
  await button(page, en.shell.last.title).click();
  await button(page, `Greeting: ${en.format.inSentence(en.shell.otherSetting)}`).click();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/config/words"]'));
  await save(page);
  assert.equal((await greetings())[0][1].config.words, 'Moin moin');

  // It can take turns with others.
  await page.goto(`${mirror.url}#/mirror/rotator_1`);
  await button(page, `${en.shell.add}: ${en.modules.turns.slide}`).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Greeting/ }).click();
  await save(page);
  assert.equal((await greetings()).length, 2);
  assert.deepEqual(page.problems, []);
});
