import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { partOf, startMirror } from '../helpers/mirror.js';
import { checkFocus, checkRules, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, comesIntoView, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// The card for the bins under People and calendars, on a day between the years: the collection on New Year's Day moves.

const { en } = TEXTS;
const t = en.people;
const NOW = '2026-12-26T10:00:00+01:00';
const PATH = '/household/bins';
const REST = { id: 'bin_1', name: 'Restmüll', color: '', first: '2026-12-02', everyWeeks: 2, moved: [] };
const PAPER = { id: 'bin_2', name: 'Papier', color: '#a855f7', first: '2027-01-01', everyWeeks: 4, moved: [] };
const LINK = 'https://city.example.org/geheim-abfuhr-lindenweg.ics';

let site;
let browser;
let mirror;
before(async () => {
  site = await buildSite();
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

const onThatDay = {
  newContext: async (options) => {
    const context = await browser.newContext(options);
    await context.clock.setFixedTime(new Date(NOW));
    return context;
  },
};
const open = (options) => openPage(onThatDay, mirror, { address: 'people/bins', ...options });
const have = (...bins) => mirror.edit((tree) => setAt(tree, PATH, bins));
const stored = async (path = PATH) => getAt(await mirror.tree(), path);
const card = (page) => page.getByRole('region', { name: t.bin.title, exact: true });
const button = (where, name) => where.getByRole('button', { name, exact: true });
const row = (page, name) => card(page).locator('h3 > button').filter({ hasText: name });
const field = (page, path) => page.locator(`[data-setting="${PATH}/${path}"]`);
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).waitFor({ state: 'visible' });
const save = async (page) => {
  await button(bar(page), en.shell.save).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
};
const isSaved = (page) => seen(page.locator('header').getByText(en.shell.saved));
// "Tomorrow Restmüll, Papier"
const ahead = async (page) => (await card(page).getByRole('heading', { name: t.bin.next }).locator('..').getByRole('listitem').all())
  .reduce(async (lines, item) => [...await lines, (await item.locator('> span').allTextContents()).join(': ')], []);
// The page may still be on its way to it.
const comes = async (read, wanted, what) => {
  let found;
  for (let turn = 0; turn < 40; turn += 1) {
    found = await read();
    try { return assert.deepEqual(found, wanted); } catch { await new Promise((resolve) => { setTimeout(resolve, 50); }); }
  }
  return assert.deepEqual(found, wanted, what);
};
const dates = (page, id) => field(page, `${id}/moved`).getByRole('listitem').locator('p').allTextContents();

test('the tile leads to the card, and the card says what one can do', async () => {
  await mirror.edit((tree) => setAt(tree, '/modules/bins_1', partOf('bins', {})));
  await mirror.edit((tree) => ({ ...tree, layouts: { ...tree.layouts, portrait: { ...tree.layouts.portrait, places: [...tree.layouts.portrait.places, { id: 'bins_1', x: 0, y: 42, w: 12, h: 6, align: 'stretch' }] } } }));
  const page = await openPage(withoutPicture(onThatDay), mirror, { address: 'mirror/bins_1' });
  await page.getByRole('link', { name: en.modules.bins.open }).click();
  await comesIntoView(card(page).getByRole('heading', { name: t.bin.title }), 'the card');
  await page.waitForFunction((title) => document.activeElement.textContent === title, t.bin.title);
  // This family has a calendar for them. It is one step to it.
  await card(page).getByRole('link', { name: 'Müllabfuhr' }).click();
  await seen(page.locator('[data-setting="/sources/calendar_source_3/name"]'));
  // Without one the card says how to begin.
  await mirror.edit((tree) => setAt(tree, '/household/calendarRoles/calendar_source_3/info', 'other'));
  const other = await open();
  await seen(card(other).getByText(t.bin.none));
  assert.equal(await card(other).getByRole('link').count(), 0);
  assert.deepEqual([...page.problems, ...other.problems], []);
});

test('a bin is entered by hand, and the next three days are there before anything is saved', async () => {
  await have(PAPER);
  const page = await open();
  await comes(() => ahead(page), ['Friday 1 January: Papier', 'Friday 29 January: Papier', 'Friday 26 February: Papier']);
  await button(card(page), t.bin.byHand).click();
  // The name waits for its letters.
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await seen(row(page, t.noName).getByText(t.bin.noDate));
  await page.keyboard.type('Restmüll');
  await seen(card(page).getByText(t.bin.datesLater));
  await card(page).getByLabel(t.settings.firstCollection).fill('2026-12-04'); // a day that is over is as good as any other
  await seen(row(page, 'Restmüll').getByText('Every 2 weeks. Next date: Friday 1 January.'));
  await card(page).getByLabel(t.settings.everyWeeks).selectOption({ label: 'Every 3 weeks' });
  await comes(() => ahead(page), ['Friday 1 January: Papier', 'Friday 15 January: Restmüll', 'Friday 29 January: Papier']);
  assert.deepEqual(await stored(), [PAPER], 'nothing is saved yet');
  await save(page);
  const [, { id, ...bin }] = await stored();
  assert.match(id, /^bin_/);
  assert.deepEqual(bin, { name: 'Restmüll', color: '', first: '2026-12-04', everyWeeks: 3, moved: [] });
  assert.deepEqual(page.problems, []);
});

test('a date that comes only once needs a name and a day, and says when it is over', async () => {
  await have({ ...REST, moved: [{ from: '2026-12-30', to: '2026-12-31' }] }, { id: 'bin_3', name: 'Sperrmüll', color: '', first: '2026-12-10', everyWeeks: 0, moved: [] });
  const page = await open();
  await seen(row(page, 'Sperrmüll').getByText(t.bin.isOver('Thursday 10 December')));
  await button(card(page), t.bin.byHand).click();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await page.keyboard.type('Christmas tree');
  await card(page).getByLabel(t.settings.everyWeeks).selectOption({ label: t.choices.everyWeeks[0] });
  assert.equal(await card(page).getByText(t.bin.datesLater).count(), 0, 'there are no dates to work out');
  await card(page).getByLabel(t.bin.onlyDay).fill('2027-01-09');
  await seen(row(page, 'Christmas tree').getByText(t.bin.onlyDate('Saturday 9 January')));
  await comes(() => ahead(page), ['Thursday 31 December: Restmüll', 'Saturday 9 January: Christmas tree', 'Wednesday 13 January: Restmüll']);
  await save(page);
  const { id, ...tree } = (await stored()).at(-1);
  assert.deepEqual(tree, { name: 'Christmas tree', color: '', first: '2027-01-09', everyWeeks: 0, moved: [] });
  assert.deepEqual(page.problems, []);
});

test('two bins of one day stand beside each other, in the colour of their name or in their own', async () => {
  await have(REST, { ...PAPER, first: '2026-12-30' });
  const page = await open();
  await comes(async () => (await ahead(page))[0], 'Wednesday 30 December: Restmüll, Papier');
  const colors = () => card(page).locator('h3 svg[class*=bin]').evaluateAll((all) => all.map((icon) => getComputedStyle(icon).color));
  await comes(colors, ['rgb(161, 161, 170)', 'rgb(168, 85, 247)']);
  await row(page, 'Papier').click();
  await field(page, 'bin_2/color').getByRole('radio', { name: en.shell.colors.standard }).check();
  await comes(colors, ['rgb(161, 161, 170)', 'rgb(96, 165, 250)']);
  await save(page);
  assert.equal(await stored(`${PATH}/bin_2/color`), '');
});

test('one date moves, one does not take place, and all of it can be taken back', async () => {
  await have(PAPER);
  const page = await open({ address: 'people/bin_2' });
  await comes(() => dates(page, 'bin_2'), ['Friday 1 January', 'Friday 29 January', 'Friday 26 February', 'Friday 26 March']);
  await button(page, `${t.bin.move}: Friday 1 January`).click();
  const day = card(page).getByLabel(t.bin.newDay);
  assert.equal(await day.inputValue(), '2027-01-01', 'only the day has to be changed');
  await day.fill('2027-01-02');
  await comes(async () => (await dates(page, 'bin_2'))[0], 'Friday 1 JanuaryMoved to Saturday 2 January');
  await comes(async () => (await ahead(page))[0], 'Saturday 2 January: Papier');
  await seen(row(page, 'Papier').getByText(t.bin.nextDate('Saturday 2 January')));
  await seen(field(page, 'bin_2/moved').getByText(en.shell.notSaved));
  // Set back, it is no change any more, and the keyboard stays at its date.
  await button(card(page), t.bin.asPlanned).click();
  await page.waitForFunction((name) => document.activeElement.getAttribute('aria-label') === name, `${t.bin.move}: Friday 1 January`);
  await isSaved(page);

  await page.keyboard.press('Enter');
  await day.fill('2027-01-02');
  await button(page, `${t.bin.move}: Friday 29 January`).click();
  await button(card(page), t.bin.cancel).last().click();
  await comes(async () => (await dates(page, 'bin_2')).slice(0, 2), ['Friday 1 JanuaryMoved to Saturday 2 January', 'Friday 29 JanuaryNo collection']);
  await comes(() => ahead(page), ['Saturday 2 January: Papier', 'Friday 26 February: Papier', 'Friday 26 March: Papier']);
  await save(page);
  const moved = [{ from: '2027-01-01', to: '2027-01-02' }, { from: '2027-01-29', to: '' }];
  assert.deepEqual(await stored(`${PATH}/bin_2/moved`), moved);

  await button(bar(page), en.shell.undo).click();
  await seen(row(page, 'Papier').getByText(t.bin.nextDate('Friday 1 January')));
  assert.deepEqual(await stored(`${PATH}/bin_2/moved`), []);
  assert.deepEqual(page.problems, []);
});

test('a date is typed with the keyboard, and half of it changes nothing', async () => {
  await have(PAPER);
  const page = await open({ address: 'people/bin_2' });
  await button(page, `${t.bin.move}: Friday 1 January`).press('Enter');
  const day = card(page).getByLabel(t.bin.newDay);
  await page.waitForFunction(() => document.activeElement.type === 'date');
  await page.keyboard.press('Backspace'); // half a date
  assert.equal(await day.inputValue(), '');
  await comes(async () => (await dates(page, 'bin_2'))[0], 'Friday 1 January');
  await isSaved(page);
  await page.keyboard.type('04'); // Chrome begins with the month here, WebKit with the day
  const typed = await day.inputValue();
  const said = { '2027-04-01': 'Thursday 1 April', '2027-01-04': 'Monday 4 January' }[typed];
  assert.ok(said, typed);
  await comes(async () => (await dates(page, 'bin_2'))[0], `Friday 1 JanuaryMoved to ${said}`);
});

test('the dates of next summer are there too', async () => {
  await have(REST);
  const page = await open({ address: 'people/bin_1' });
  await button(card(page), t.bin.more).click();
  await comes(async () => { const all = await dates(page, 'bin_1'); return [all.length, all.at(-1)]; }, [12, 'Wednesday 2 June']);
});

test('without a name or a first date nothing is saved, and the page goes to the field', async () => {
  const page = await open({ size: 'phone' });
  await button(card(page), t.bin.byHand).tap();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await page.keyboard.type('Bio');
  await button(bar(page), en.shell.save).tap();
  await seen(bar(page).getByText(en.shell.bar.refused(1)));
  await page.waitForFunction((text) => document.activeElement.closest('[data-setting$="/first"]')?.textContent.includes(text), en.shell.codes.missing);
  assert.deepEqual(await stored(), []);
  await card(page).getByLabel(t.settings.firstCollection).fill('2026-12-28');
  await save(page);
  assert.deepEqual((await stored()).map(({ name }) => name), ['Bio']);
});

test('a bin can be removed, and kept before the save', async () => {
  await have(REST, PAPER);
  const page = await open({ address: 'people/bin_2' });
  await button(page, `${en.shell.remove}: Papier`).press('Enter');
  await seen(card(page).getByText(en.shell.isRemoved('Papier')));
  await comes(async () => (await ahead(page))[1], 'Wednesday 13 January: Restmüll');
  await button(page, en.shell.keepIt('Papier')).press('Enter');
  await isSaved(page);
  await button(page, `${en.shell.remove}: Papier`).click();
  await save(page);
  assert.deepEqual(await stored(), [REST]);
});

test('the link of a waste company is added as a calendar with bins in it', async () => {
  mirror.services['city.example.org'] = () => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Abfuhr Lindenweg', 'END:VCALENDAR', ''].join('\r\n');
  const page = await open();
  await button(card(page), t.bin.addLink).click();
  const sheet = page.getByRole('dialog');
  assert.equal(await button(sheet, t.choices.owner.info).getAttribute('aria-pressed'), 'true');
  assert.equal(await sheet.getByLabel(t.calendar.kind).inputValue(), 'bins');
  // Nobody has typed anything, so it closes without a question.
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
  await button(card(page), t.bin.addLink).click();
  await sheet.getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await button(sheet, t.sheet.testAndAdd).click();
  await sheet.waitFor({ state: 'hidden' });
  const { id } = (await stored('/sources')).at(-1);
  assert.deepEqual(await stored(`/household/calendarRoles/${id}`), { role: 'info', info: 'bins', work: false, mayLeave: false });
  await seen(card(page).getByRole('link', { name: 'Abfuhr Lindenweg' }));
  // The usual way still asks whose it is.
  await button(page, `${en.shell.add}: ${t.settings.calendar}`).click();
  assert.equal(await sheet.getByLabel(t.calendar.kind).count(), 0);
  assert.deepEqual(page.problems, []);
});

test('two devices have moved a date of the same bin: the page shows both in words', async () => {
  await have(PAPER);
  const page = await open({ address: 'people/bin_2' });
  await button(page, `${t.bin.move}: Friday 1 January`).click();
  await button(card(page), t.bin.cancel).click();
  await have({ ...PAPER, moved: [{ from: '2027-01-01', to: '2027-01-02' }] });
  await button(bar(page), en.shell.save).click();
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  await seen(sheet.getByText(t.bin.inShort('1 January', '')));
  await seen(sheet.getByText(t.bin.inShort('1 January', '2 January')));
  await button(sheet, en.shell.both.takeOther).click();
  await isSaved(page);
});

// ---- The rules for every page ----

test('the rules hold on a narrow phone and on a computer, in both languages, with a long name and with big letters', async () => {
  await have({ ...REST, name: 'Restabfallbehälter 120 Liter mit vierwöchentlicher Leerung' }, { ...PAPER, name: 'Donaudampfschifffahrtsgesellschaftstonne', moved: [{ from: '2027-01-01', to: '2027-01-02' }] });
  for (const [size, language, scale] of [[{ width: 375, height: 812 }, 'de', 100], [{ width: 375, height: 812 }, 'en', 100], [{ width: 320, height: 800 }, 'de', 100], [{ width: 375, height: 812 }, 'de', 200], ['computer', 'de', 100], [{ width: 1280, height: 900 }, 'de', 200]]) {
    const words = TEXTS[language].people.bin;
    const page = await open({ size, language, address: 'people/bin_2' });
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    await page.getByRole('button', { name: new RegExp(`^${words.change}: `) }).click();
    await seen(page.getByLabel(words.newDay));
    const where = `${JSON.stringify(size)}, ${language}, ${scale} %`;
    if (scale === 100) await checkRules(page, where);
    await checkWidth(page, where);
    await page.context().close();
  }
});

test('with the keyboard everything of an open bin is reached and seen', async () => {
  await have(REST, PAPER);
  for (const size of Object.values(SIZES)) {
    const page = await open({ size, address: 'people/bin_2' });
    await page.answered(); // the last answer moves the button
    await button(page, `${t.bin.move}: Friday 1 January`).click();
    await card(page).getByLabel(t.bin.newDay).fill('2027-01-02'); // so that the bar lies over the page
    await checkFocus(page, `${size.width}`);
    await page.context().close();
  }
});
