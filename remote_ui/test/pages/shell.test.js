import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { MENU } from '../../src/app/menu.js';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { keyOf, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTargets, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// The frame of the page in a real browser: what is not saved, saving, login, a mirror that is off, and the rules for every
// part of ui/. The pages with the fields are test/helpers/TestPages.jsx.

const BEN = '/household/members/member_4';
const { en } = TEXTS;

let site;
let browser;
let mirror;
before(async () => {
  site = await buildSite('test/helpers/site.html');
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
beforeEach(async (t) => {
  mirror = await startMirror({ folder: site.folder });
  t.after(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()));
    await mirror.close();
  });
});
const open = (options) => openPage(withoutPicture(browser), mirror, options);
// Changes that no page of the tests has a field for.
//   changes  { path: value }
const setAll = async (page, changes) => {
  await page.waitForFunction(() => window.settings?.get().draft);
  await page.evaluate((all) => Object.entries(all).forEach(([path, value]) => window.settings.set(path, value)), changes);
};
const stored = async (path) => getAt(await mirror.tree(), path);

const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const input = (page, path) => field(page, path).locator('input, select').first();
const row = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}`) });
const bar = (page, language = 'en') => page.getByRole('region', { name: TEXTS[language].shell.bar.label });
const save = (page) => bar(page).getByRole('button', { name: en.shell.save }).click();
const menuItem = (page, id) => page.locator(`nav a[href="#/${id}"]`).filter({ visible: true });
const live = (page) => page.locator('[role=status]').last();
const says = (page, text) => page.waitForFunction((wanted) => [...document.querySelectorAll('[role=status]')].some((element) => element.textContent.includes(wanted)), text);
// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).waitFor({ state: 'visible', timeout: 5000 });
const gone = (locator) => locator.waitFor({ state: 'hidden', timeout: 5000 });
const focused = (page) => page.evaluate(() => document.activeElement.outerHTML);
// The locator changes with every row that opens.
const openAll = async (page) => {
  const closed = page.locator('h3 > button[aria-expanded=false]');
  while (await closed.count()) await closed.first().click();
  for (const more of await page.locator('summary').all()) await more.click();
};

// ---- S1 ----
// Every kind of field: [what, address, path, row that shows it, change it, set it back]
const fill = (value) => (page, path) => input(page, path).fill(value);
const press = (name, role = 'radio') => (page, path) => field(page, path).getByRole(role, { name, exact: true }).click();
const pickTown = (text, label) => async (page, path) => {
  await input(page, path).fill(text);
  await field(page, path).getByRole('button', { name: en.shell.place.search }).click();
  await field(page, path).getByRole('button', { name: label }).click();
};
const FIELDS = [
  ['text', 'people/member_4', `${BEN}/name`, 'Ben', fill('Benjamin'), fill('Ben')],
  ['a day', 'people/member_4', `${BEN}/birthdate`, 'Ben', fill('2021-05-05'), fill('2021-05-04')],
  ['words', 'people/member_4', `${BEN}/tags`, 'Ben', fill('Keks, Krümel,'), fill('')],
  ['one of a few', 'people/member_4', `${BEN}/commute/mode`, 'Ben', press('Car'), press('It varies')],
  ['an address', 'people/member_4', `${BEN}/places/school/address`, 'Ben', fill('Am Ufer 3'), fill('Kita Regenbogen, Gartenhof')],
  ['a switch', 'people/member_4', `${BEN}/allowAgeReveal`, 'Ben', (page, path) => input(page, path).uncheck(), (page, path) => input(page, path).check()],
  ['whose it is', 'people/calendar_source_3', '/household/calendarRoles/calendar_source_3', 'Müllabfuhr', press('Mia', 'button'), press('Information', 'button')],
  ['a colour', 'people/calendar_source_3', '/services/calendars/colors/calendar_source_3', 'Müllabfuhr', press('Red'), press('Standard')],
  ['a number', 'mirror', '/theme/fontSizeBase', null, fill('20'), fill('18')],
  ['a number that is none', 'mirror', '/theme/fontSizeBase', null, fill('big'), fill('18')],
  ['one of many', 'mirror', '/theme/fontFamily', null, (page, path) => input(page, path).selectOption('Inter'), (page, path) => input(page, path).selectOption('Roboto')],
  ['the name of a tile', 'mirror/ha_1/light.flur_eg', '/modules/ha_1/config/entityCards/light.flur_eg/name', 'Fl', fill('Flur oben'), fill('Flur')],
  ['a town', 'mirror', '/modules/weather_1/config/location', null, pickTown('Delmen', 'Delmenhorst, Deutschland'), pickTown('Bremen', 'Bremen, Deutschland')],
];

for (const [what, address, path, rowName, change, setBack] of FIELDS) {
  test(`S1: ${what} says everywhere that it is not saved, and stops when it is set back`, async () => {
    const page = await open({ address });
    await seen(page.locator('h1'));
    // A switch stands behind "More" here.
    if (what === 'a switch') await page.locator('summary').click();
    await change(page, path);

    const header = page.locator('header').getByText(en.shell.unsaved(1));
    const inField = field(page, path).getByText(en.shell.notSaved, { exact: true });
    const inRow = rowName && row(page, rowName).getByText(en.shell.notSaved);
    const inMenu = menuItem(page, address.split('/')[0]).getByText(en.shell.unsaved(1));
    const marks = [header, inField, ...(inRow ? [inRow] : []), bar(page), menuItem(page, address.split('/')[0]).getByText('1', { exact: true })];
    for (const mark of marks) await seen(mark);
    assert.equal(await inMenu.count(), 1, 'the number in the menu has words for a screen reader');

    await setBack(page, path);
    for (const mark of marks) await gone(mark);
    await seen(page.locator('header').getByText(en.shell.saved));
    assert.deepEqual(page.problems, []);
  });
}

test('S1: a removed person stays in view with a way back, and a new order is a change', async () => {
  const page = await open({ address: 'people/member_3' });
  await page.getByRole('button', { name: en.shell.remove, exact: true }).click();
  await seen(page.getByText('Mia is removed when you save'));
  await seen(bar(page).getByText('Removed: Mia'));
  await page.getByRole('button', { name: 'Keep Mia' }).click();
  await gone(bar(page));

  await menuItem(page, 'mirror').click();
  const grip = page.getByRole('button', { name: /^Move Schlafzimmer/ });
  await grip.focus();
  await page.keyboard.press('ArrowDown');
  await seen(bar(page).getByText('Smart Home: order'));
  await says(page, 'Schlafzimmer is number 2 of 4 now.');
  assert.match(await focused(page), /Move Schlafzimmer, number 2/);
  await page.keyboard.press('ArrowUp');
  await gone(bar(page));
});

test('the bar names the changes of all pages, and they stay on the way from one to another', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/birthdate`).fill('2021-05-05');
  await menuItem(page, 'mirror').click();
  await input(page, '/theme/fontSizeBase').fill('20');
  await seen(bar(page).getByText('Text size. Ben: birthday'));
  await seen(menuItem(page, 'people').getByText('1', { exact: true }));
  await save(page);
  await seen(page.getByRole('region', { name: en.shell.bar.label }).getByText(en.shell.bar.saved));
  assert.deepEqual([await stored(`${BEN}/birthdate`), await stored('/theme/fontSizeBase')], ['2021-05-05', 20]);
});

// ---- S2 ----
test('S2: the same field on two devices is a question, and the answer is saved', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await mirror.edit((tree) => setAt(tree, `${BEN}/name`, 'Benjamin'));
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  await seen(sheet.getByText('Benno', { exact: true }));
  await seen(sheet.getByText('Benjamin', { exact: true }));
  await checkRules(page, 'the question about two values');
  await sheet.getByRole('button', { name: en.shell.both.keepYours }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored(`${BEN}/name`), 'Benno');
});

test('S2: somebody removed what was changed here', async () => {
  const page = await open({ address: 'people/member_3' });
  await input(page, '/household/members/member_3/birthdate').fill('2016-09-15');
  await mirror.edit((tree) => setAt(tree, '/household/members/member_3', undefined));
  await save(page);
  await seen(page.getByText('Mia was removed on another device. Bring it back with your change?'));
  await page.getByRole('button', { name: en.shell.both.bringBack }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored('/household/members/member_3/birthdate'), '2016-09-15');
});

test('S2: the AI service and its model are asked about together', async () => {
  const LLM = '/services/llm';
  const page = await open();
  await setAll(page, { [`${LLM}/provider`]: 'openai', [`${LLM}/model`]: 'gpt-6-luna' });
  await mirror.edit((tree) => setAt(tree, `${LLM}/model`, 'claude-sonnet-5-5'));
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  await seen(sheet.getByText('OpenAI, gpt-6-luna', { exact: true }));
  await seen(sheet.getByText('Anthropic, claude-sonnet-5-5', { exact: true }));
  await sheet.getByRole('button', { name: en.shell.both.takeOther }).click();
  await gone(sheet);
  assert.deepEqual([await stored(`${LLM}/provider`), await stored(`${LLM}/model`)], ['anthropic', 'claude-sonnet-5-5']);
});

test('S2: a colour is asked about as a colour, and one set back to Standard is no removed calendar', async () => {
  const COLOR = '/services/calendars/colors/calendar_source_3';
  await mirror.edit((tree) => setAt(tree, COLOR, '#EF4444'));
  const page = await open({ address: 'people/calendar_source_3' });
  await field(page, COLOR).getByRole('radio', { name: en.shell.colors.standard, exact: true }).click();
  await mirror.edit((tree) => setAt(tree, COLOR, '#22C55E'));
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  await seen(sheet.getByText(en.shell.colors.standard, { exact: true }));
  await seen(sheet.getByText(en.shell.colors.green, { exact: true }));
  await sheet.getByRole('button', { name: en.shell.both.keepYours }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored(COLOR), undefined);
});

test('S2: whose a calendar is and where the parts stand are one question each, in words of a person', async () => {
  const ROLE = '/household/calendarRoles/calendar_source_3';
  const STANDS = '/layouts/portrait/places/weather_1';
  const page = await open({ address: 'people/calendar_source_3' });
  await field(page, ROLE).getByRole('button', { name: 'Mia', exact: true }).click();
  await mirror.edit((tree) => setAt(setAt(tree, ROLE, { role: 'shared', info: null, work: false, mayLeave: false }), `${STANDS}/x`, 0));
  await page.evaluate((path) => window.settings.set(path, 9), `${STANDS}/y`);
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  await seen(sheet.getByText('Mia', { exact: true }));
  await seen(sheet.getByText(en.people.choices.owner.shared, { exact: true }));
  await seen(sheet.getByText(en.shell.both.stands));
  assert.equal(await sheet.getByRole('button', { name: en.shell.both.takeOther }).count(), 2);
  await checkRules(page, 'two questions');
  assert.match(await focused(page), /^<h2/, 'a screen reader begins with the title, and Enter answers nothing');
  await sheet.getByRole('button', { name: en.shell.both.takeOther }).first().click();
  assert.match(await focused(page), /^<h2/, 'the button of the answer is gone');
  await sheet.getByRole('button', { name: en.shell.both.takeOther }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored(`${ROLE}/role`), 'shared');
  assert.equal(await stored(`${STANDS}/x`), 0);
});

test('S2: a day, a colour and a layout stand in the question as a person sees them', async () => {
  const page = await open({ address: 'mirror' });
  const mine = { '/festive/christmas/from': '11-28', '/theme/accentColor': '#123ABC', '/layouts/portrait/places/weather_1/y': 9 };
  const theirs = { '/festive/christmas/from': '12-01', '/theme/accentColor': '#EF4444', '/layouts/portrait/places/weather_1/x': 0 };
  await setAll(page, mine);
  await mirror.edit((tree) => Object.entries(theirs).reduce((now, [path, value]) => setAt(now, path, value), tree));
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  for (const text of ['28 November', '1 December', `${en.shell.colors.other} #123ABC`, en.shell.colors.red]) await seen(sheet.getByText(text, { exact: true }));
  for (const at of ['column 13, row 10', 'column 1, row 1']) await sheet.getByText(new RegExp(`^Weather, ${at}, `)).waitFor({ state: 'attached' });
  await checkRules(page, 'a day, a colour and a layout');
});

test('S2: the same tile on two devices is asked about by its name, and what only one has chosen is no question', async () => {
  const TILES = '/modules/ha_1/config/entityCards';
  const tile = (more) => ({ entityId: 'light.neu', name: '', icon: 'auto', color: '', displayType: 'medium', ...more });
  const add = (more) => (tree) => setAt(tree, TILES, [...getAt(tree, TILES), tile(more)]);
  const page = await open({ address: 'people' });
  await setAll(page, { [TILES]: [...await stored(TILES), tile({ name: 'Garten', color: '#22c55e' })] });
  await seen(bar(page).getByText('New: Garten'));
  await mirror.edit(add({ name: 'Terrasse', icon: 'light' }));
  await save(page);
  const sheet = page.getByRole('dialog', { name: en.shell.both.title });
  for (const text of ['Garten', 'Terrasse']) await seen(sheet.getByText(text, { exact: true }));
  assert.equal(await sheet.getByRole('button', { name: en.shell.both.keepYours }).count(), 1);
  await sheet.getByRole('button', { name: en.shell.both.keepYours }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.deepEqual(await stored(`${TILES}/light.neu`), tile({ name: 'Garten', color: '#22c55e', icon: 'light' }));
});

test('the bar for saving stays low with many changes, and says how many more there are', async () => {
  for (const [name, size] of Object.entries({ ...SIZES, sideways: { width: 844, height: 390 } })) {
    const page = await open({ size, address: 'people' });
    const { household: { members }, modules } = await mirror.tree();
    await setAll(page, Object.fromEntries([
      ...members.flatMap(({ id }) => [[`/household/members/${id}/name`, `Someone with a long name ${id}`], [`/household/members/${id}/nicknames`, ['Eins', 'Zwei']], [`/household/members/${id}/tags`, ['Drei']]]),
      ...Object.keys(modules).map((id) => [`/layouts/portrait/places/${id}/align`, 'end']),
    ]));
    await seen(bar(page));
    await page.waitForTimeout(100);
    const { height } = await bar(page).boundingBox();
    assert.ok(height < Math.min(110, size.height / 3), `${name}: ${height} px`);
    if (name === 'computer') assert.match(await bar(page).innerText(), /And \d+ more/);
    await page.context().close();
  }
});

test('S2: a reload keeps the draft, and a page that comes back into view shows what another device saved', async () => {
  const page = await open({ address: 'people/member_4' });
  page.on('dialog', (dialog) => dialog.accept()); // the browser asks before it leaves
  await input(page, `${BEN}/name`).fill('Benno');
  await mirror.edit((tree) => setAt(tree, `${BEN}/birthdate`, '2021-05-05'));
  await page.reload();
  await seen(bar(page).getByText('Benno: name'));
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Benno');
  assert.equal(await input(page, `${BEN}/birthdate`).inputValue(), '2021-05-05');

  await mirror.edit((tree) => setAt(tree, `${BEN}/birthdate`, '2021-05-06'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction((path) => document.querySelector(`[data-setting="${path}"] input`).value === '2021-05-06', `${BEN}/birthdate`);
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Benno');
});

test('the browser asks before a tab with changes closes, and only then', async () => {
  const page = await open({ address: 'people/member_4' });
  const asked = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    dialog.accept();
  });
  await input(page, `${BEN}/name`).fill('Benno');
  await page.reload();
  assert.deepEqual(asked, ['beforeunload']);
  await bar(page).getByRole('button', { name: en.shell.bar.discard }).click();
  await page.reload();
  assert.deepEqual(asked, ['beforeunload']);
});

// ---- A fault in the program ----
test('a fault in one page leaves the menu and what is not saved, and Discard brings the page back', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await setAll(page, { '/theme/fontSizeBase': 13 });
  await page.evaluate(() => { window.location.hash = '#/mirror/fault'; });
  const broken = page.getByRole('heading', { level: 1, name: en.shell.broken.page });
  await seen(broken);
  assert.match(await focused(page), new RegExp(en.shell.broken.page));
  await seen(bar(page).getByText('Benno: name'));
  assert.match(page.problems.splice(0).join(), /A fault in the page/);
  await checkRules(page, 'a page that cannot be shown');

  await menuItem(page, 'people').click();
  await gone(broken);
  await menuItem(page, 'mirror').click();
  await page.evaluate(() => { window.location.hash = '#/mirror/fault'; });
  await seen(broken);
  await bar(page).getByRole('button', { name: en.shell.bar.discard }).click();
  await gone(broken);
  await seen(page.getByRole('heading', { level: 1, name: en.mirror.title }));
});

test('a draft that nothing can be shown with does not lock anybody out', async () => {
  const page = await open();
  page.on('dialog', (dialog) => dialog.accept());
  await setAll(page, { [`${BEN}/name`]: 'Benno' });
  await seen(bar(page));
  await page.evaluate(() => {
    const kept = JSON.parse(sessionStorage.getItem('mirrorial.draft'));
    kept.draft.modules.ha_1.config.entityCards = [null];
    sessionStorage.setItem('mirrorial.draft', JSON.stringify(kept));
  });
  await page.reload();
  await page.getByRole('button', { name: en.shell.broken.discard }).click();
  await seen(menuItem(page, 'people'));
  assert.equal(await page.evaluate(() => sessionStorage.getItem('mirrorial.draft')), null);
});

// ---- S4 ----
test('S4: an answer that gets lost is sent again by itself, and makes one state', async () => {
  const page = await open({ address: 'people/member_4' });
  const { length } = await mirror.states();
  await input(page, `${BEN}/name`).fill('Benno');
  mirror.trouble.losesAnswers = 1;
  await save(page);
  // The page asks whether the mirror is there, finds it, and saves again.
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal((await mirror.states()).length, length + 1);
  assert.equal(await stored(`${BEN}/name`), 'Benno');
});

test('S4: an answer that is cut off in its first letters is no answer, and the save goes on by itself', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  let isCut = true;
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() !== 'PUT' || !isCut) return route.fallback();
    isCut = false;
    await route.fetch();
    return route.fulfill({ status: 200, headers: {}, body: '' });
  });
  await save(page);
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored(`${BEN}/name`), 'Benno');
});

test('S4: the mirror goes away during a save, and everything goes on when it is back', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  mirror.trouble.isDown = true;
  await save(page);
  await seen(bar(page).getByText(en.shell.bar.silent));
  await says(page, en.shell.bar.silent);
  await seen(page.getByText(/^The mirror has not answered since \d\d:\d\d\.$/));
  await seen(page.getByText(en.shell.silent.savesItself));
  await checkRules(page, 'the mirror is off');
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Benno');
  // Something else can be changed in the meantime.
  await input(page, `${BEN}/birthdate`).fill('2021-05-05');

  mirror.trouble.isDown = false;
  await bar(page).getByText(en.shell.bar.saved).waitFor({ timeout: 15_000 });
  assert.deepEqual([await stored(`${BEN}/name`), await stored(`${BEN}/birthdate`)], ['Benno', '2021-05-05']);
  await gone(page.getByText(en.shell.silent.savesItself));
});

test('S4: the access token is refused, the login comes, and the save goes on', async () => {
  mirror.token = 'geheim-eins';
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await page.answered();
  mirror.token = 'geheim-zwei';
  await save(page);
  const login = page.getByRole('dialog', { name: en.shell.login.again });
  await seen(login);
  await checkRules(page, 'the login over the page');
  await login.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-falsch');
  await page.keyboard.press('Enter');
  await seen(login.getByText(en.shell.code.wrongToken));
  await login.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-zwei');
  await page.keyboard.press('Enter');
  await gone(login);
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.equal(await stored(`${BEN}/name`), 'Benno');
});

test('S4: somebody closes the login, keeps the changes, and signs in later', async () => {
  mirror.token = 'geheim-eins';
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await page.answered();
  mirror.token = 'geheim-zwei';
  await save(page);
  await page.getByRole('button', { name: en.shell.login.later }).click();
  await seen(page.getByText(en.shell.login.isOut));
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Benno');
  await page.getByRole('button', { name: en.shell.login.now }).click();
  await page.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-zwei');
  await page.keyboard.press('Enter');
  await gone(page.getByText(en.shell.login.isOut));
  await bar(page).getByRole('button', { name: en.shell.tryAgain }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
});

// ---- Login ----
const KEY = 'mirrorial.deviceKey';
const FROM_BEFORE = 'mirrorial.accessToken'; // where the version before this one keeps the access token itself
const keptBy = (page) => page.evaluate(() => ({ ...window.localStorage }));
// It changes the access token for a key by itself, a moment after the page is there.
const keeps = async (page, wanted) => {
  await page.waitForFunction((names) => Object.keys(window.localStorage).sort().join() === names, Object.keys(wanted).sort().join());
  assert.deepEqual(await keptBy(page), wanted);
};
// A device that has been here before, with what it keeps.
const openWith = (kept, options) => open({ token: '', storageState: { cookies: [], origins: [{ origin: new URL(mirror.url).origin, localStorage: Object.entries(kept).map(([name, value]) => ({ name, value })) }] }, ...options });
const isIn = (page) => seen(page.getByRole('heading', { name: en.home.title, exact: true }));
// The page offers to choose a PIN after the access token was typed, and that can wait.
const postponePin = (page) => page.getByRole('button', { name: en.shell.pin.later }).click();

test('a device that is in from before stays in, and changes the access token for a key by itself', async () => {
  mirror.token = 'geheim-eins';
  const page = await openWith({ [FROM_BEFORE]: 'geheim-eins' });
  await isIn(page);
  await keeps(page, { [KEY]: keyOf('geheim-eins') });

  // From now on nothing on the device knows the token any more.
  const sent = new Set();
  page.on('request', (request) => { if (request.url().includes('/api/')) sent.add(request.headers().authorization); });
  await page.evaluate(() => window.settings.load());
  await page.reload();
  await isIn(page);
  assert.deepEqual([...sent], [`Bearer ${keyOf('geheim-eins')}`]);
  assert.ok(!(await page.evaluate(() => JSON.stringify([{ ...window.localStorage }, { ...window.sessionStorage }, document.documentElement.outerHTML]))).includes('geheim'));
});

test('a device from before with two tabs open at once: both stay in and go on', async () => {
  mirror.token = 'geheim-eins';
  const first = await openWith({ [FROM_BEFORE]: 'geheim-eins' }, { address: 'people/member_4' });
  await keeps(first, { [KEY]: keyOf('geheim-eins') });
  await first.evaluate((place) => { window.localStorage.clear(); window.localStorage.setItem(place, 'geheim-eins'); }, FROM_BEFORE);
  const second = await first.context().newPage();
  await Promise.all([first.reload(), second.goto(`${mirror.url}#/people/member_4`)]);
  for (const page of [first, second]) {
    await seen(input(page, `${BEN}/name`));
    await keeps(page, { [KEY]: keyOf('geheim-eins') });
  }
  for (const [page, name] of [[first, 'Benno'], [second, 'Benjamin']]) {
    await input(page, `${BEN}/name`).fill(name);
    await save(page);
    await seen(bar(page).getByText(en.shell.bar.saved));
    assert.equal(await page.getByRole('dialog').count(), 0);
    await second.evaluate(() => window.settings.load());
  }
  assert.equal(await stored(`${BEN}/name`), 'Benjamin');
});

test('a device from before stays in when the answer with its key gets lost, and gets it with the next question', async () => {
  mirror.token = 'geheim-eins';
  const page = await openWith({});
  await seen(page.getByRole('heading', { name: en.shell.login.title }));
  let lost = 0;
  const isLost = async (times) => {
    for (let waits = 0; waits < 100 && lost < times; waits += 1) await page.waitForTimeout(50);
    assert.ok(lost >= times, 'the page has asked for its key');
  };
  await page.route('**/api/security/status', async (route) => {
    await route.fetch().catch(() => {}); // the mirror has answered
    await route.abort().catch(() => {}); // a page that loads again has ended the question itself
    lost += 1;
  });
  await page.evaluate((place) => window.localStorage.setItem(place, 'geheim-eins'), FROM_BEFORE);
  await page.reload();
  await isIn(page);
  await isLost(1);
  assert.deepEqual(await keptBy(page), { [FROM_BEFORE]: 'geheim-eins' });
  await page.reload();
  await isIn(page);
  await isLost(2);
  assert.equal(await page.getByRole('dialog').count(), 0);

  await page.unroute('**/api/security/status');
  await page.evaluate(() => window.settings.load());
  await keeps(page, { [KEY]: keyOf('geheim-eins') });
});

test('a device from before asks for the access token when the mirror has another one now, and forgets the old one', async () => {
  mirror.token = 'geheim-zwei';
  const page = await openWith({ [FROM_BEFORE]: 'geheim-eins' });
  await seen(page.getByRole('heading', { name: en.shell.login.title }));
  assert.deepEqual(await keptBy(page), {});
  await page.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-zwei');
  await page.keyboard.press('Enter');
  await postponePin(page);
  await isIn(page);
  assert.deepEqual(await keptBy(page), { [KEY]: keyOf('geheim-zwei') });
});

test('a device that was on the version before for a while has both, and is in with the one that is right', async () => {
  mirror.token = 'geheim-zwei';
  for (const kept of [{ [KEY]: keyOf('geheim-eins'), [FROM_BEFORE]: 'geheim-zwei' }, { [KEY]: keyOf('geheim-zwei'), [FROM_BEFORE]: 'geheim-eins' }]) {
    const page = await openWith(kept);
    await isIn(page);
    await keeps(page, { [KEY]: keyOf('geheim-zwei') });
  }
  const page = await openWith({ [KEY]: keyOf('geheim-eins'), [FROM_BEFORE]: 'geheim-null' });
  await seen(page.getByRole('heading', { name: en.shell.login.title }));
  assert.deepEqual(await keptBy(page), {});
});

test('an old code for the camera does not log out a device that is in', async () => {
  mirror.token = 'geheim-zwei';
  const page = await openWith({ [KEY]: keyOf('geheim-zwei') });
  await isIn(page);
  await page.goto('about:blank');
  await page.goto(`${mirror.url}#access=${keyOf('geheim-eins')}`);
  await isIn(page);
  await keeps(page, { [KEY]: keyOf('geheim-zwei') });
});

test('a new device asks for the access token once and keeps it', async () => {
  mirror.token = 'geheim-eins';
  for (const size of ['computer', 'phone']) {
    const page = await open({ token: '', size });
    await seen(page.getByRole('heading', { name: en.shell.login.title }));
    await checkRules(page, `login, ${size}`);
    await page.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-falsch');
    await page.keyboard.press('Enter');
    await seen(page.getByText(en.shell.code.wrongToken));
    assert.match(await focused(page), /aria-invalid/);
    await page.getByRole('textbox', { name: en.shell.code.token }).fill('geheim-eins');
    await page.getByRole('button', { name: en.shell.login.enter }).click();
    await postponePin(page);
    await seen(page.getByRole('heading', { name: en.home.title, exact: true }));
    await page.reload();
    await seen(page.getByRole('heading', { name: en.home.title, exact: true }));
  }
});

test('what somebody types into the field for the access token is hidden until they press the eye', async () => {
  mirror.token = 'geheim-eins';
  const page = await open({ token: '' });
  const field = page.getByRole('textbox', { name: en.shell.code.token });
  const isHidden = () => field.evaluate((input) => getComputedStyle(input).webkitTextSecurity === 'disc');
  await field.fill('geheim-eins');
  assert.ok(await isHidden());
  await page.getByRole('button', { name: en.shell.secret.show }).click();
  assert.ok(!await isHidden());
  await page.getByRole('button', { name: en.shell.secret.show }).click();
  assert.ok(await isHidden());
});

test('the code of another device brings the access token, and it does not stay in the address', async () => {
  mirror.token = 'geheim-eins';
  const page = await open({ token: '' });
  await page.goto('about:blank');
  await page.goto(`${mirror.url}#access=geheim-eins`);
  await seen(page.getByRole('heading', { name: en.home.title, exact: true }));
  assert.equal(page.url(), `${mirror.url}#/home`);
  assert.ok(!mirror.requests.some(({ path }) => path.includes('geheim')));
  await keeps(page, { [KEY]: keyOf('geheim-eins') });
});

test('the code works in a tab that is open already, with every letter a token can have', async () => {
  mirror.token = 'Bär & Fuchs = 100% + #1';
  const page = await open({ token: '' });
  await seen(page.getByRole('heading', { name: en.shell.login.title }));
  await page.evaluate((token) => { window.location.hash = `access=${encodeURIComponent(token)}`; }, mirror.token);
  await seen(page.getByRole('heading', { name: en.home.title, exact: true }));
  assert.equal(page.url(), `${mirror.url}#/home`);
});

test('two tabs: the one with the old token takes the new one from the other tab, and asks nobody', async () => {
  const signIn = async (page) => {
    await page.getByRole('textbox', { name: en.shell.code.token }).fill(mirror.token);
    await page.keyboard.press('Enter');
    await postponePin(page);
    await seen(page.locator('main header'));
  };
  mirror.token = 'geheim-eins';
  const first = await open({ token: '', address: 'people/member_4' });
  await signIn(first);
  await first.answered();
  mirror.token = 'geheim-zwei';
  const second = await first.context().newPage();
  await second.goto(`${mirror.url}#/home`);
  await signIn(second);

  await input(first, `${BEN}/name`).fill('Benno');
  await save(first);
  await seen(bar(first).getByText(en.shell.bar.saved));
  assert.deepEqual(await second.evaluate(() => ({ ...window.localStorage })), { 'mirrorial.deviceKey': keyOf('geheim-zwei') });
});

test('a login that somebody closed does not come back with every look at the page', async () => {
  mirror.token = 'geheim-eins';
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await page.answered();
  mirror.token = 'geheim-zwei';
  await save(page);
  await page.getByRole('button', { name: en.shell.login.later }).click();
  for (const state of ['hidden', 'visible']) {
    await page.evaluate((now) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => now });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  }
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole('dialog').count(), 0);
  await seen(page.getByText(en.shell.login.isOut));
});

test('a link that is cut off opens the page', async () => {
  for (const address of ['people/100%', '%E0%A4%A']) {
    const page = await open({ address });
    await seen(page.locator('h1'));
    assert.deepEqual(page.problems, [], address);
  }
});

// ---- The mirror itself ----
test('a picture that stands still is said on every page but Home, with the button that helps', async () => {
  const sixMinutesAgo = new Date(Date.now() - 6 * 60_000).toISOString();
  await mirror.pretend(() => ({ startedAt: sixMinutesAgo, lastSeenAt: sixMinutesAgo }));
  const page = await open({ address: 'people' });
  await seen(page.getByText(en.shell.still.title));
  await page.getByRole('button', { name: en.shell.still.restart }).click();
  await seen(page.getByText(en.shell.still.isStarting));
  assert.ok(mirror.requests.some(({ method, path }) => method === 'POST' && path === '/system/restart-display'));
});

test('a restart on purpose is no problem, and the page goes on by itself', async () => {
  const page = await open({ address: 'connections' });
  await seen(page.getByText(en.shell.mirror.on));
  await page.getByRole('button', { name: 'Restart the mirror' }).click();
  mirror.trouble.isDown = true;
  const notice = page.locator('main').getByText(en.shell.restarting.title);
  await seen(notice);
  // Two questions without an answer would be a problem at another time.
  await page.waitForTimeout(11_000);
  await seen(notice);
  mirror.trouble.isDown = false;
  await mirror.pretend(() => ({ startedAt: new Date().toISOString() }));
  await notice.waitFor({ state: 'hidden', timeout: 10_000 });
  await seen(page.getByText(en.shell.mirror.on));
});

test('an answer that was on its way when the mirror was restarted does not say that it is back', async () => {
  let answer;
  const asked = new Promise((isAsked) => {
    mirror.trouble.holds = (method, path) => (path === '/state' ? new Promise((resolve) => { answer = resolve; isAsked(); }) : undefined);
  });
  const page = await open({ address: 'connections' });
  await asked;
  await page.getByRole('button', { name: 'Restart the mirror' }).click();
  const notice = page.locator('main').getByText(en.shell.restarting.title);
  await seen(notice);
  const state = page.waitForResponse('**/api/state');
  delete mirror.trouble.holds;
  answer();
  await (await state).finished();
  await page.waitForTimeout(300);
  await seen(notice);
});

test('one question without an answer is not said yet: a phone that wakes up is not in the Wi-Fi yet', async () => {
  const page = await open({ address: 'people/member_4' });
  await seen(page.getByText(en.shell.mirror.on).first());
  await mirror.edit((tree) => setAt(tree, `${BEN}/name`, 'Benjamin'));
  mirror.trouble.isDown = true;
  await page.evaluate(() => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.silent = 0;
    new MutationObserver(() => { window.silent += document.body.textContent.includes('does not answer'); }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.waitForTimeout(700);
  mirror.trouble.isDown = false;
  await page.waitForFunction((path) => document.querySelector(`[data-setting="${path}"] input`).value === 'Benjamin', `${BEN}/name`);
  assert.equal(await page.evaluate(() => window.silent), 0);
});

test('without an answer at the start the page says so and can try again', async () => {
  const page = await open();
  await seen(page.locator('h1'));
  await page.route('**/api/**', (route) => route.abort());
  await page.reload();
  await seen(page.getByRole('heading', { name: en.shell.start.failed }));
  await page.unroute('**/api/**');
  await page.getByRole('button', { name: en.shell.tryAgain }).click();
  await seen(page.getByRole('heading', { name: en.home.title, exact: true }));
});

// ---- Last changes, Undo ----
test('Last changes leads to a field that is not saved, and takes the last save back', async () => {
  const page = await open({ address: 'mirror' });
  const button = page.getByRole('button', { name: en.shell.last.title });
  await input(page, '/theme/fontSizeBase').fill('20');
  await menuItem(page, 'people').click();
  await row(page, 'Ben').click();
  await input(page, `${BEN}/name`).fill('Benno');
  await row(page, 'Benno').click();
  await menuItem(page, 'home').click();

  await button.click();
  await seen(page.getByText('Weather: place').first());
  await seen(page.getByText('Mia: school'));
  await seen(page.getByText(en.shell.last.saveFirst));
  await checkRules(page, 'Last changes');
  await page.getByRole('button', { name: 'Benno: name' }).click();
  await page.waitForFunction((path) => document.activeElement.closest('[data-setting]')?.dataset.setting === path, `${BEN}/name`);

  await save(page);
  await seen(bar(page).getByText(en.shell.bar.saved));
  await button.click();
  const list = page.locator('section').filter({ has: page.getByRole('heading', { name: en.shell.last.title }) });
  await seen(list.getByText('Benno: name')); // the save of a moment ago
  await list.getByRole('button', { name: en.shell.undo }).click();
  await seen(bar(page).getByText(en.shell.bar.restored));
  assert.deepEqual([await stored(`${BEN}/name`), await stored('/theme/fontSizeBase')], ['Ben', 18]);
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Ben');
});

test('"All earlier states" leads to them', async () => {
  const page = await open({ address: 'people' });
  await page.getByRole('button', { name: en.shell.last.title }).click();
  await page.getByRole('link', { name: en.shell.last.all }).click();
  await page.waitForFunction((title) => document.activeElement.textContent.startsWith(title), en.system.earlier.title);
});

test('Undo whose answer got lost does not say that somebody else has saved', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await save(page);
  await seen(bar(page).getByText(en.shell.bar.saved));
  mirror.trouble.losesAnswers = 1;
  const { length } = await mirror.states();
  const last = page.getByRole('region', { name: en.shell.last.title });
  await page.getByRole('button', { name: en.shell.last.title }).click();
  await last.getByRole('button', { name: en.shell.undo }).click();
  // Chrome asks again by itself, WebKit does not.
  const failed = page.getByRole('dialog', { name: en.shell.back.failed });
  await seen(bar(page).getByText(en.shell.bar.restored).or(failed));
  if (await failed.count()) {
    await failed.getByRole('button', { name: en.shell.close }).last().click();
    assert.equal(await last.count(), 1, 'the list from before stands there still');
    await last.getByRole('button', { name: en.shell.undo }).click();
    await seen(bar(page).getByText(en.shell.bar.restored));
  }
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal((await mirror.states()).length, length + 1);
  assert.equal(await stored(`${BEN}/name`), 'Ben');
});

test('when going back has failed, the list is still there to try it again', async () => {
  const page = await open({ address: 'people' });
  mirror.trouble.losesAnswers = 9;
  const last = page.getByRole('region', { name: en.shell.last.title });
  await page.getByRole('button', { name: en.shell.last.title }).click();
  await last.getByRole('button', { name: en.shell.undo }).click();
  const failed = page.getByRole('dialog', { name: en.shell.back.failed });
  await seen(failed);
  mirror.trouble.losesAnswers = 0;
  await failed.getByRole('button', { name: en.shell.close }).last().click();
  await gone(failed);
  await last.getByRole('button', { name: en.shell.undo }).click();
  await seen(bar(page).getByText(en.shell.bar.restored));
  await page.getByRole('heading', { level: 1 }).click();
  await gone(last);
});

test('Last changes says who is new and who is gone', async () => {
  await mirror.edit((tree) => setAt(tree, '/household/members/member_3', undefined));
  await mirror.edit((tree) => ({ ...tree, household: { ...tree.household, savedPlaces: [...tree.household.savedPlaces, { ...tree.household.savedPlaces[0], id: 'place_new', name: 'Schwimmbad' }] } }));
  const page = await open({ address: 'people' });
  await page.getByRole('button', { name: en.shell.last.title }).click();
  await seen(page.getByText('New: Schwimmbad', { exact: true }));
  await seen(page.getByText('Removed: Mia', { exact: true }));
});

test('Undo right after a save asks when somebody else has saved after it', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await save(page);
  await seen(bar(page).getByText(en.shell.bar.saved));
  await mirror.edit((tree) => setAt(tree, '/theme/fontSizeBase', 24));
  await bar(page).getByRole('button', { name: en.shell.undo }).click();
  const sheet = page.getByRole('dialog', { name: en.shell.back.title });
  await seen(sheet.getByText('Text size'));
  await sheet.getByRole('button', { name: en.shell.cancel }).click();
  assert.equal(await stored(`${BEN}/name`), 'Benno');
});

test('on a phone a refused value can be thrown away too: in the bar there is only room for Show and Save', async () => {
  const page = await open({ address: 'mirror', size: 'phone' });
  await input(page, '/theme/fontSizeBase').fill('big');
  await save(page);
  await seen(bar(page).getByRole('button', { name: en.shell.bar.show }));
  await page.getByRole('button', { name: en.shell.last.title }).click();
  await page.getByRole('region', { name: en.shell.last.title }).getByRole('button', { name: en.shell.bar.discard }).click();
  assert.match(await focused(page), new RegExp(`aria-label="${en.shell.last.title}"`));
  await seen(bar(page).getByRole('button', { name: en.shell.bar.bringBack }));
  assert.equal(await input(page, '/theme/fontSizeBase').inputValue(), '18');
});

test('a full memory card is called by its name', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  mirror.trouble.holds = (method) => (method === 'PUT' ? [507, { error: 'The settings were not saved', details: 'full', code: 'card_full' }] : undefined);
  await save(page);
  await seen(bar(page).getByText(en.shell.codes.card_full));
});

test('Undo pressed twice asks nothing', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await save(page);
  await bar(page).getByRole('button', { name: en.shell.undo }).dblclick();
  await seen(bar(page).getByText(en.shell.bar.restored));
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await stored(`${BEN}/name`), 'Ben');
});

test('Discard empties the page and can be taken back', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await bar(page).getByRole('button', { name: en.shell.bar.discard }).click();
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Ben');
  await bar(page).getByRole('button', { name: en.shell.bar.bringBack }).click();
  assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Benno');
});

for (const size of ['phone', 'computer']) {
  test(`the note that something is done goes by itself, also where it was just pressed, and can be closed (${size})`, async () => {
    const page = await open({ address: 'people/member_4', size });
    const press = (locator) => (size === 'phone' ? locator.tap() : locator.click());
    const discard = async (name) => {
      await input(page, `${BEN}/name`).fill(name);
      await press(bar(page).getByRole('button', { name: en.shell.bar.discard }));
      await seen(bar(page).getByText(en.shell.bar.discarded));
    };
    await page.clock.install();
    await discard('Benno');
    if (size === 'computer') await page.mouse.move(700, 100);
    await page.clock.runFor(11_000);
    await gone(bar(page));
    await discard('Benjamin');
    await press(bar(page).getByRole('button', { name: en.shell.close }));
    await gone(bar(page));
    assert.equal(await input(page, `${BEN}/name`).inputValue(), 'Ben');
  });
}

// ---- Rules ----
test('A10: a refused value leads to its field and says why', async () => {
  const page = await open({ address: 'mirror' });
  await input(page, '/theme/fontSizeBase').fill('big');
  await menuItem(page, 'people').click();
  await row(page, 'Ben').click();
  await input(page, `${BEN}/name`).fill('Benno');
  await save(page);
  await page.waitForFunction((path) => document.activeElement.closest('[data-setting]')?.dataset.setting === path, '/theme/fontSizeBase');
  const told = await page.evaluate(() => {
    const { ariaInvalid } = document.activeElement;
    return { ariaInvalid, words: document.activeElement.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id).textContent).join(' ') };
  });
  assert.equal(told.ariaInvalid, 'true');
  assert.match(told.words, /Only whole numbers from 12 to 32/);
  await seen(bar(page).getByText(en.shell.bar.refused(1)));
  assert.equal(await stored(`${BEN}/name`), 'Ben', 'nothing is stored');
  await checkRules(page, 'a refused value');
});

describe('A1, A2, A3, A5, A9, A13: every page and part', () => {
  for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de']]) {
    test(`${size}, ${language}`, async () => {
      const words = TEXTS[language];
      const page = await open({ size, language });
      for (const { id } of MENU) {
        await page.goto(`${mirror.url}#/${id}`);
        await seen(page.getByRole('heading', { level: 1, name: words[id].title }));
        await checkTitle(page, id, { title: words[id].title, language });
        await openAll(page);
        await checkRules(page, `${id}, ${size}, ${language}`);
        await checkFocus(page, `${id}, ${size}, ${language}`);
      }
      // With the bar in view.
      await page.goto(`${mirror.url}#/people/member_4`);
      await input(page, `${BEN}/name`).fill('Benno');
      await seen(page.getByText(words.shell.bar.notSaved));
      await checkRules(page, `not saved, ${size}, ${language}`);
      await checkFocus(page, `not saved, ${size}, ${language}`);
      if (size === 'phone') {
        await page.getByRole('button', { name: new RegExp(`^${words.shell.menuShort.more}`) }).last().click();
        await seen(page.getByRole('dialog'));
        await checkRules(page, `the menu behind More, ${language}`);
      }
    });
  }
});

test('what is being typed stays in view when the bar for saving comes, and its row stays readable', async () => {
  for (const size of [{ width: 320, height: 640 }, { width: 820, height: 1100 }]) {
    const page = await open({ address: 'people/member_4', size, language: 'de' });
    const name = input(page, `${BEN}/name`);
    await name.fill('Benno');
    await seen(bar(page, 'de'));
    await page.waitForTimeout(200);
    const { isCovered, titleLines, areInOneLine } = await page.evaluate((path) => {
      const boxOf = (element) => element.getBoundingClientRect();
      const field = boxOf(document.activeElement);
      const title = [...document.querySelectorAll('main button span')].find((element) => element.textContent === 'Benno' && !element.children.length);
      const header = document.querySelector('main header');
      const middles = [...header.children].map(boxOf).map(({ top, height }) => top + height / 2);
      return {
        isCovered: !document.activeElement.closest(`[data-setting="${path}"]`)
          || [...document.querySelectorAll('[data-over-page]')].filter((over) => over.checkVisibility()).map(boxOf).some((over) => field.top < over.bottom && field.bottom > over.top && field.left < over.right && field.right > over.left),
        titleLines: Math.round(boxOf(title).height / parseFloat(getComputedStyle(title).lineHeight)),
        areInOneLine: middles.length > 1 && Math.max(...middles) - Math.min(...middles) < 4,
      };
    }, `${BEN}/name`);
    assert.ok(!isCovered, `${size.width} px: the bar lies over the field`);
    assert.equal(titleLines, 1, `${size.width} px: the name is broken into pieces`);
    assert.ok(areInOneLine, `${size.width} px: the header is in pieces`);
  }
});

test('A3: nothing scrolls sideways at 320 px, and nothing is lost with text of 200 %', async () => {
  for (const language of ['en', 'de']) {
    for (const [size, scale] of [[{ width: 320, height: 640 }, 100], [SIZES.phone, 200], [SIZES.computer, 200]]) {
      const page = await open({ size, language, address: 'people/member_4' });
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      for (const id of ['people', 'mirror', 'connections']) {
        await page.goto(`${mirror.url}#/${id}`);
        await page.locator('main header').waitFor();
        await page.answered();
        await openAll(page);
        if (id === 'mirror') await input(page, '/theme/fontSizeBase').fill('20');
        await checkWidth(page, `${id}, ${size.width} px, ${scale} %, ${language}`);
        if (id === 'people') {
          await page.evaluate((path) => window.settings.set(path, 'Benno'), `${BEN}/name`);
          const { length } = await mirror.states();
          await mirror.edit((tree) => setAt(tree, `${BEN}/name`, `Benjamin ${length}`));
          await page.evaluate(() => { window.settings.save(); });
          await seen(page.getByRole('dialog'));
          await checkWidth(page, `the question about two values, ${size.width} px, ${scale} %, ${language}`);
          await page.getByRole('button', { name: TEXTS[language].shell.both.takeOther }).click();
        }
        if (id === 'mirror') assert.ok((await bar(page, language).boundingBox()).height < size.height / 3, 'the bar leaves room for the page');
      }
      await page.context().close();
    }
  }
});

test('A6: a sheet takes the focus, keeps it, asks before it throws text away, and gives the focus back', async () => {
  const page = await open({ address: 'connections' });
  const button = page.getByRole('button', { name: 'Write a note' });
  await button.click();
  const sheet = page.getByRole('dialog', { name: 'A note' });
  await seen(sheet);
  assert.match(await focused(page), /^<input/, 'somebody can type at once');
  await checkRules(page, 'a sheet');
  for (let count = 0; count < 12; count += 1) {
    await page.keyboard.press('Tab');
    // The browser itself can have the focus in between, the page behind the sheet never.
    assert.ok(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement.closest('dialog'))), await focused(page));
  }
  await sheet.getByRole('textbox', { name: 'Note' }).fill('Milk');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await seen(sheet.getByText(en.shell.throwAway));
  await sheet.getByRole('button', { name: en.shell.keepTyping }).click();
  assert.equal(await sheet.getByRole('textbox', { name: 'Note' }).inputValue(), 'Milk');
  await page.keyboard.press('Escape');
  await sheet.getByRole('button', { name: en.shell.throwAwayButton }).click();
  await gone(sheet);
  assert.match(await focused(page), /Write a note/);
});

test('A7: the buttons give the same order as dragging the grip', async () => {
  const page = await open({ address: 'mirror' });
  const names = () => page.locator('[aria-label="Tiles"] > li h3').allTextContents();
  await seen(row(page, 'Schlafzimmer'));
  const before = await names();
  await row(page, 'Schlafzimmer').click();
  await page.getByRole('button', { name: en.shell.order.down }).click();
  const byButton = await names();
  assert.deepEqual(byButton, [before[1], before[0], ...before.slice(2)]);
  await page.getByRole('button', { name: en.shell.order.up }).click();
  await row(page, 'Schlafzimmer').click();
  assert.deepEqual(await names(), before);

  const [from, to] = [await page.getByRole('button', { name: /^Move Schlafzimmer/ }).boundingBox(), await page.getByRole('button', { name: /^Move Bad/ }).boundingBox()];
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 30, { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await names(), byButton);
});

test('A8: a screen reader hears how a save ended', async () => {
  const page = await open({ address: 'people/member_4' });
  await input(page, `${BEN}/name`).fill('Benno');
  await save(page);
  await says(page, en.shell.bar.saved);
  await menuItem(page, 'mirror').click();
  await input(page, '/theme/fontSizeBase').fill('big');
  await save(page);
  await says(page, en.shell.bar.refused(1));
  assert.equal(await live(page).count(), 1);
});

test('A12: nothing moves when somebody has asked for less motion', async () => {
  const page = await open({ address: 'people/member_4', reducedMotion: 'reduce' });
  await input(page, `${BEN}/name`).fill('Benno');
  await checkCalm(page, 'people');
});

test('the title takes the focus on the way to another page, and the menu can be skipped', async () => {
  const page = await open();
  await seen(page.locator('h1'));
  await page.keyboard.press('Tab');
  assert.match(await focused(page), new RegExp(en.shell.skip));
  await page.keyboard.press('Enter');
  assert.match(await focused(page), /^<h1/);
  await menuItem(page, 'people').focus();
  await page.keyboard.press('Enter');
  await seen(page.getByRole('heading', { name: en.people.title }));
  assert.match(await focused(page), /^<h1.*People and calendars/);
});

// ---- Keys ----
test('a key is tested before it is saved, can be saved untested, and never comes back to the page', async () => {
  const page = await open({ address: 'connections/googleRoutes' });
  await page.getByRole('button', { name: en.shell.secret.replace }).click();
  const sheet = page.getByRole('dialog', { name: 'Replace the Google Routes key' });
  await checkRules(page, 'the sheet for a key');
  mirror.services['routes.googleapis.com'] = () => null;
  await sheet.getByLabel(en.shell.secret.newKey, { exact: true }).press('Enter'); // nothing to send yet
  await sheet.getByLabel(en.shell.secret.newKey, { exact: true }).fill('geheim-neu');
  await page.keyboard.press('Enter');
  await seen(sheet.getByText(new RegExp(en.shell.secret.codes.network)));
  await checkTargets(page, 'a key that did not work');
  await sheet.getByRole('button', { name: en.shell.secret.saveAnyway }).click();
  await gone(sheet);
  await says(page, en.shell.secret.isSaved);
  assert.deepEqual(mirror.requests.filter(({ method }) => method === 'PUT').map(({ path, body }) => [path, body]), [
    ['/secrets/routes.google', { value: 'geheim-neu' }],
    ['/secrets/routes.google', { value: 'geheim-neu', untested: true }],
  ]);
  assert.ok(!(await page.content()).includes('geheim'));

  await page.getByRole('button', { name: `${en.shell.remove}: Google Routes` }).click();
  await page.getByRole('dialog').getByRole('button', { name: en.shell.remove, exact: true }).click();
  await seen(page.getByRole('button', { name: `${en.shell.secret.enter}: Google Routes` }));
});

test('after removing a key the page says in which old copies it still is, and leads there', async () => {
  writeFileSync(mirror.dataFile('secrets.json.damaged-2026-03-17T18-20-00'), JSON.stringify(mirror.inFile('secrets')));
  const page = await open({ address: 'connections/googleRoutes' });
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: /^Remove(: Google Routes)?$/ }).click();
  await sheet.getByRole('button', { name: en.shell.remove, exact: true }).click();
  await seen(sheet.getByText(en.system.copies.stillIn(1)));
  await seen(sheet.getByText(en.system.copies.endIt));
  await checkRules(page, 'a key that is still in a copy');
  await sheet.getByRole('link', { name: en.system.copies.toCopies }).click();
  await gone(sheet);
  await page.waitForFunction(() => window.location.hash === '#/system/copies');
});

test('the page that the mirror gets opens, and has no page of the tests in it', async () => {
  const real = await buildSite();
  const own = await startMirror({ folder: real.folder });
  try {
    const page = await openPage(browser, own, { address: 'people' });
    await seen(page.getByRole('heading', { name: en.people.title }));
    assert.equal(await page.getByText('A line under it').count(), 0);
    assert.deepEqual(page.problems, []);
  } finally {
    await own.close();
    real.remove();
  }
});
