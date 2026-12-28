import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { getAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { contract } from '../helpers/contract.js';
import { startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkWidth } from '../helpers/rules.js';
import { buildSite, comesIntoView, openBrowser, openPage, withoutPicture } from '../helpers/site.js';
import { NEWS, playUpdates } from '../helpers/updates.js';

// An update from its offer to its end, on one device and on two. The mirror that has it is played by test/helpers/updates.js.

const { en } = TEXTS;
const t = en.system.updates;
const { update: words } = en.shell;
const DAILY = '/system/updates/daily';
const NAME = '/household/members/member_1/name';

let site;
let browser;
let mirror;
let player;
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
  const now = new Date().toISOString();
  const state = { ...contract('state'), mirror: { ...contract('state').mirror, startedAt: now, lastSeenAt: now } };
  mirror.answers['GET /state'] = () => [200, state];
  mirror.answers['GET /brief/questions'] = () => [200, { questions: [] }];
  mirror.answers['GET /system/capabilities'] = () => [200, { canReboot: true, canRestartDisplay: true, timeZone: 'Europe/Berlin' }];
  player = playUpdates(mirror, { offer: '2.4.0' });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = (options) => openPage(player.in(withoutPicture(browser)), mirror, { address: 'system/updates', ...options });
const button = (where, name) => where.getByRole('button', { name, exact: true });
const sheet = (page) => page.getByRole('dialog');
const card = (page, language = 'en') => page.getByRole('region', { name: TEXTS[language].system.updates.title, exact: true });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
// The page asks every two seconds during an update, and a slow computer needs its time too.
const LONG = { timeout: 20_000 };
// What is read out stands in the page a second time.
const seen = (locator, options) => locator.and(locator.page().locator(':not(p.sr-only)')).first().waitFor({ state: 'visible', ...options });
const gone = (locator, options) => locator.waitFor({ state: 'hidden', ...options });
const nowIs = (where, step) => where.locator('[aria-current=step]').filter({ hasText: step });
const stored = async (path) => getAt(await mirror.tree(), path);

// Whether the browser has loaded the page anew since then.
const mark = (page) => page.evaluate(() => { window.isTheSame = true; });
const isTheSame = (page) => page.evaluate(() => window.isTheSame === true);
const isNew = (page) => page.waitForFunction(() => !window.isTheSame && document.querySelector('h1'), null, LONG);

const install = async (page, language = 'en') => {
  const { system: { updates } } = TEXTS[language];
  await button(card(page, language), updates.installIt('2.4.0')).click();
  await button(sheet(page), updates.sheet.update.button).click();
};
// The job of another device, or of this one before somebody has closed the page.
const isUnderWay = (phase, more) => {
  player.answer.job = { kind: 'update', from: '2.3.0', to: '2.4.0', phase, share: null, startedAt: new Date(Date.now() - 60_000).toISOString(), endedAt: null, code: null, ...more };
};

describe('the card', () => {
  test('says which version it is, that it is the newest, when it was asked, and what is new in it', async () => {
    player.answer.offer = null;
    const page = await open();
    await seen(card(page).getByText(t.version('2.3.0'), { exact: true }));
    await seen(card(page).getByText(new RegExp(`^${t.isNewest} Last looked: (Today|Yesterday), \\d\\d:\\d\\d\\.$`)));
    assert.equal(await button(card(page), t.installIt('2.4.0')).count(), 0);
    const news = card(page).getByText('The mirror tells you when there is a new version.');
    assert.equal(await news.isVisible(), false);
    await card(page).getByText(t.news('2.3.0')).click();
    await seen(news);
    await seen(card(page).locator('b', { hasText: 'System > Version and updates' }));
  });

  test('"Look now" finds a version, or says why not', async () => {
    player.answer.offer = null;
    player.finds = 'network';
    const page = await open();
    await button(card(page), t.ask).click();
    await seen(card(page).getByText(t.problems.network));
    player.finds = player.offerOf('2.4.0');
    await button(card(page), t.ask).click();
    await seen(card(page).getByRole('heading', { name: t.offer('2.4.0') }));
    await seen(card(page).getByText('From 10 January 2027, 26 MB to download'));
    await seen(card(page).getByText('Shopping list'));
    assert.equal(await card(page).getByText(t.problems.network).count(), 0);
    player.finds = null;
    await button(card(page), t.ask).click();
    await seen(card(page).getByText(t.isNewest));
  });

  test('the daily question is a setting like the others, and it is on', async () => {
    const page = await open();
    const box = field(page, DAILY).getByRole('switch');
    assert.equal(await box.isChecked(), true);
    await box.uncheck();
    await button(bar(page), en.shell.save).click();
    await seen(bar(page).getByText(en.shell.bar.saved));
    assert.equal(await stored(DAILY), false);
  });

  for (const [code, sentence] of Object.entries(t.hindrances)) {
    test(`with ${code} there is no button, and one sentence what to do`, async () => {
      player.answer.hindrance = code;
      const page = await open();
      await seen(card(page).getByText(sentence));
      await seen(card(page).getByText('Shopping list'));
      assert.equal(await button(card(page), t.installIt('2.4.0')).count(), 0);
    });
  }

  test('a mirror that knows nothing of updates still says which version it is', async () => {
    mirror.answers['GET /updates'] = () => [404, { error: 'There is no such address.', code: 'no_such_address' }];
    const page = await openPage(withoutPicture(browser), mirror, { address: 'system' });
    await seen(card(page).getByText(t.version('2.0'), { exact: true }));
    assert.equal(await button(card(page), t.ask).count(), 0);
    assert.deepEqual(page.problems, []);
  });

  test('what is not saved has to go first, before an update and before the way back', async () => {
    player.answer.before = { version: '2.2.0' };
    const page = await open();
    await field(page, DAILY).getByRole('switch').uncheck();
    await seen(card(page).getByText(t.saveFirst));
    for (const name of [t.installIt('2.4.0'), t.back('2.2.0')]) await button(card(page), name).click({ force: true });
    assert.equal(await sheet(page).count(), 0);
    await button(bar(page), en.shell.bar.discard).click();
    await gone(card(page).getByText(t.saveFirst));
    await button(card(page), t.installIt('2.4.0')).click();
    await seen(sheet(page).getByText(t.sheet.points[0]));
  });

  test('long news of several versions are folded, each under its version', async () => {
    const long = Array.from({ length: 6 }, (_, index) => ({ title: `Neuerung ${index + 1}.`, text: 'Das ist ein langer Satz über etwas Neues auf dem Spiegel. '.repeat(8) }));
    player.answer.offer.news = [{ ...NEWS['2.4.0'], de: long }, { version: '2.3.1', date: '2027-01-02', de: [], en: [{ title: 'Only in English.', text: 'Nobody has translated it.' }] }];
    const page = await open({ size: 'phone', language: 'de' });
    const { updates } = TEXTS.de.system;
    await seen(card(page, 'de').getByText('Neuerung 3'));
    assert.equal(await card(page, 'de').getByText('Neuerung 4').count(), 0);
    await comesIntoView(button(card(page, 'de'), updates.installIt('2.4.0')), 'the button stands before the long texts');
    await button(card(page, 'de'), updates.allNews).tap();
    await seen(card(page, 'de').getByText('Neuerung 6'));
    await seen(card(page, 'de').getByRole('heading', { name: updates.ofVersion('2.3.1', '2. Januar 2027') }));
    assert.equal(await card(page, 'de').locator('[lang=en]').getByText('Only in English').count(), 1);
    await checkRules(page, 'long news');
    await button(card(page, 'de'), updates.fewerNews).tap();
    await gone(card(page, 'de').getByText('Neuerung 6'));
  });
});

describe('an update', () => {
  test('asks once, says at every step how it goes, and ends with the new page and its version', async () => {
    const page = await open();
    await button(card(page), t.installIt('2.4.0')).click();
    for (const point of t.sheet.points) await seen(sheet(page).getByText(point));
    await button(sheet(page), en.shell.cancel).click();
    await gone(sheet(page));
    assert.deepEqual(player.posts, []);

    await install(page);
    await mark(page);
    await seen(sheet(page).getByRole('heading', { name: words.gets('2.4.0') }));
    await seen(nowIs(sheet(page), t.steps.loading));
    assert.deepEqual(player.posts, [{ path: 'install', body: { version: '2.4.0' } }]);
    player.goes('loading', { share: 0.4 });
    await seen(sheet(page).getByText('40 %', { exact: true }), LONG);
    assert.equal(await sheet(page).getByRole('progressbar', { name: t.steps.loading }).getAttribute('aria-valuenow'), '40');
    player.goes('checking');
    await seen(nowIs(sheet(page), t.steps.checking), LONG);
    player.goes('trying');
    await seen(nowIs(sheet(page), t.steps.trying), LONG);
    await seen(sheet(page).getByText(words.now.trying));

    // The page has not even heard that it changes now.
    player.leaves();
    await seen(nowIs(sheet(page), t.steps.changing), LONG);
    await seen(sheet(page).getByText(words.away));
    assert.equal(await page.getByText(/^The mirror has not answered since/).count(), 0, 'it does not look like a fault');
    player.goes('watching');
    player.returns('2.4.0');
    await seen(nowIs(sheet(page), t.steps.watching), LONG);
    await seen(sheet(page).getByText(words.now.watching));
    assert.equal(await isTheSame(page), true, 'the new version can still go away again');

    player.ends();
    await isNew(page);
    await seen(card(page).getByText(words.has('2.4.0'), { exact: true }));
    await comesIntoView(card(page).getByText(words.has('2.4.0'), { exact: true }), 'how it ended');
    await seen(card(page).getByText('Shopping list'));
    await seen(card(page).getByText(t.isNewest));
    assert.equal(await sheet(page).count(), 0);
    await button(card(page), words.gotIt).click();
    await gone(card(page).getByText(words.has('2.4.0'), { exact: true }));
    await page.reload();
    await page.answered();
    await seen(card(page).getByText(t.version('2.4.0'), { exact: true }));
    assert.equal(await page.getByText(words.has('2.4.0'), { exact: true }).count(), 0, 'it is said until somebody has read it');
    assert.deepEqual(page.problems, []);
  });

  test('goes on when the sheet is closed: the card says the same, and the focus is there', async () => {
    const page = await open();
    await install(page);
    await seen(nowIs(sheet(page), t.steps.loading));
    await button(sheet(page), en.shell.close).last().click();
    await gone(sheet(page));
    await page.waitForFunction((title) => document.activeElement.textContent === title, t.title);
    player.goes('checking');
    await seen(nowIs(card(page), t.steps.checking), LONG);
    await seen(card(page).getByText(t.sheet.mayClose));
    assert.equal(await button(card(page), t.installIt('2.4.0')).count(), 0);
  });

  test('is said on every page to somebody who opens the page again, and from there it is one press to the steps', async () => {
    isUnderWay('loading', { share: 0.7 });
    const page = await open({ address: 'home' });
    const notice = page.locator('main').getByText(words.gets('2.4.0'), { exact: true });
    await seen(notice);
    assert.equal(await page.getByRole('heading', { name: en.home.look.update.title('2.4.0') }).count(), 0, 'nobody is asked to install it now');
    await page.getByRole('link', { name: words.look, exact: true }).click();
    await seen(nowIs(card(page), t.steps.loading));
    await seen(card(page).getByText('70 %', { exact: true }));
    await gone(page.getByRole('link', { name: words.look, exact: true }));
  });

  test('an answer that gets lost does not start it twice', async () => {
    const page = await open();
    player.losesAnswers = 1;
    await install(page);
    await seen(nowIs(sheet(page), t.steps.loading), LONG);
    assert.equal(player.posts.length, 1);
  });

  test('a press that never arrived stays a question, with the reason', async () => {
    Object.assign(player, { losesAnswers: 1, isLostOnTheWay: true });
    const page = await open();
    await install(page);
    await seen(sheet(page).getByText(en.shell.problems.silent));
    await button(sheet(page), t.sheet.update.button).click();
    await seen(nowIs(sheet(page), t.steps.loading));
    assert.equal(player.posts.length, 1);
  });

  test('a version that is gone since then is not installed', async () => {
    const page = await open();
    await button(card(page), t.installIt('2.4.0')).click();
    player.answer.offer = null;
    await button(sheet(page), t.sheet.update.button).click();
    await seen(sheet(page).getByText(words.codes.no_offer));
    await button(sheet(page), en.shell.cancel).click();
    await seen(card(page).getByText(t.isNewest));
  });

  test('one answer that a weak Wi-Fi loses says nothing', async () => {
    isUnderWay('loading', { share: 0.2 });
    const page = await open();
    await seen(card(page).getByText('20 %', { exact: true }));
    const said = [];
    await page.exposeFunction('says', (text) => said.push(text));
    await page.evaluate(() => new MutationObserver(() => window.says(document.querySelector('[aria-current=step]')?.textContent ?? '')).observe(document.body, { subtree: true, childList: true, characterData: true }));
    let isLost = false;
    await page.route(/\/api\/updates$/, (route) => {
      if (isLost) return route.fallback();
      isLost = true;
      return route.abort('connectionreset');
    });
    player.goes('loading', { share: 0.6 });
    await seen(card(page).getByText('60 %', { exact: true }), LONG);
    assert.equal(isLost, true);
    assert.ok(said.every((text) => !text.includes(words.silent)), said.join('\n'));
  });

  test('a mirror that does not come back: after ten minutes the page says what to do, and not before', async () => {
    isUnderWay('changing');
    const page = await openPage(player.in({ newContext: async (options) => {
      const context = await withoutPicture(browser).newContext(options);
      await context.clock.install();
      return context;
    } }), mirror, { address: 'system/updates' });
    await seen(nowIs(card(page), t.steps.changing));
    player.leaves();
    await seen(card(page).getByText(words.away), LONG);
    await page.clock.fastForward('09:00');
    await page.waitForTimeout(3000);
    assert.equal(await card(page).getByText(words.late).count(), 0);
    await page.clock.fastForward('02:00');
    await seen(card(page).getByText(words.late), LONG);
    await checkRules(page, 'it takes too long');
    player.goes('watching');
    player.returns('2.4.0');
    await seen(nowIs(card(page), t.steps.watching), LONG);
  });
});

describe('an update that did not work', () => {
  test('says that the mirror runs with the version before, and why, and can be tried again', async () => {
    const page = await open();
    await install(page);
    await seen(nowIs(sheet(page), t.steps.loading));
    player.goes('changing');
    await seen(nowIs(sheet(page), t.steps.changing), LONG);
    player.leaves();
    await seen(sheet(page).getByText(words.away), LONG);
    player.returns('2.3.0');
    player.ends('backend_failed');
    await sheet(page).getByRole('heading', { name: words.failed('2.4.0') }).waitFor(LONG);
    const sentence = `${words.codes.backend_failed} ${words.runsOn('2.3.0')}`;
    await seen(sheet(page).getByText(sentence, { exact: true }));
    await button(sheet(page), en.shell.close).last().click();
    await gone(card(page).getByText(sentence, { exact: true }));
    await install(page);
    await seen(nowIs(sheet(page), t.steps.loading));
    assert.equal(player.posts.length, 2);
  });

  test('is said on every page to somebody who was not there, until it is read', async () => {
    isUnderWay('loading');
    player.ends('network');
    const page = await open({ address: 'people' });
    const title = page.locator('main').getByText(words.failed('2.4.0'), { exact: true });
    await seen(title);
    await seen(page.locator('main').getByText(`${words.codes.network} ${words.runsOn('2.3.0')}`, { exact: true }));
    await button(page, words.gotIt).click();
    await gone(title);
    await page.reload();
    await seen(page.getByRole('heading', { level: 1 }));
    await page.answered();
    assert.equal(await title.count(), 0);
  });

  test('every reason is a sentence in both languages', async () => {
    isUnderWay('loading');
    for (const language of ['en', 'de']) {
      const { update } = TEXTS[language].shell;
      const page = await open({ language, size: 'phone' });
      for (const code of [...Object.keys(update.codes), 'something_new']) {
        player.answer.job.startedAt = new Date().toISOString();
        player.ends(code);
        await page.reload();
        await seen(card(page, language).getByText(`${update.codes[code] ?? update.codes.failed} ${update.runsOn('2.3.0')}`, { exact: true }));
        await checkWidth(page, `${code}, ${language}`);
      }
      await page.context().close();
    }
  });
});

// The settings of before can still come back then, so the mirror itself refuses what is saved.
describe('what somebody saves while the version changes', () => {
  const place = () => join(mirror.dir, 'apps');
  const isChanging = () => {
    mkdirSync(place(), { recursive: true });
    writeFileSync(join(place(), 'unfinished'), JSON.stringify({ kind: 'update', from: '/a', to: '/b', phase: 'changing' }));
  };
  const isOver = () => rmSync(join(place(), 'unfinished'));

  for (const [language, size, sentence] of [
    ['en', 'computer', 'The mirror is changing its version. Save again in a few minutes.'],
    ['de', 'phone', 'Der Spiegel wechselt gerade die Version. Speichere in ein paar Minuten nochmal.'],
  ]) {
    test(`stays on the page until the mirror takes it: ${language}`, async () => {
      const { shell } = TEXTS[language];
      const page = await open({ language, size });
      const itsBar = page.getByRole('region', { name: shell.bar.label });
      const daily = field(page, DAILY).getByRole('switch');
      await daily.uncheck();
      isChanging();
      await button(itsBar, shell.save).click();
      await seen(itsBar.getByText(sentence, { exact: true }));
      assert.deepEqual([await stored(DAILY), await daily.isChecked()], [true, false]);
      await checkWidth(page, `it is refused, ${language}`);
      isOver();
      await button(itsBar, shell.tryAgain).click();
      await seen(itsBar.getByText(shell.bar.saved));
      assert.equal(await stored(DAILY), false);
      assert.deepEqual(page.problems, []);
    });
  }
});

describe('the way back', () => {
  test('goes to the version before, without a download', async () => {
    Object.assign(player.answer, { version: '2.3.0', before: { version: '2.2.0' }, offer: null });
    const page = await open();
    await button(card(page), t.back('2.2.0')).click();
    await seen(sheet(page).getByRole('heading', { name: t.sheet.back.ask('2.2.0') }));
    await button(sheet(page), t.sheet.back.button).click();
    await mark(page);
    await seen(sheet(page).getByRole('heading', { name: words.goesBack('2.2.0') }));
    assert.deepEqual(player.posts.map(({ path }) => path), ['back']);
    await seen(nowIs(sheet(page), t.steps.trying));
    assert.equal(await sheet(page).getByText(t.steps.loading, { exact: true }).count(), 0);
    player.leaves();
    await seen(sheet(page).getByText(words.away), LONG);
    player.returns('2.2.0');
    player.ends();
    await isNew(page);
    await seen(card(page).getByText(words.hasAgain('2.2.0'), { exact: true }));
  });
});

describe('two devices', () => {
  test('the other one sees it, stays on its page, and gets the new page too', async () => {
    const [one, other] = await Promise.all([open(), open({ address: 'people', size: 'phone' })]);
    await install(one);
    await Promise.all([one, other].map(mark));
    await seen(nowIs(sheet(one), t.steps.loading));
    // It asks every half minute, and when somebody looks at it.
    await other.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await seen(other.locator('main').getByText(words.gets('2.4.0'), { exact: true }));
    player.goes('changing');
    await seen(other.locator('main').getByText(words.now.changing), LONG);
    player.leaves();
    await seen(other.locator('main').getByText(words.away), LONG);
    player.returns('2.4.0');
    player.ends();
    await Promise.all([one, other].map(isNew));
    await seen(card(one).getByText(words.has('2.4.0'), { exact: true }));
    await seen(other.locator('main').getByText(words.has('2.4.0'), { exact: true }));
    assert.equal(await other.evaluate(() => window.location.hash), '#/people');
    await other.getByRole('link', { name: words.whatIsNew, exact: true }).tap();
    await seen(card(other).getByText('Shopping list'));
  });

  test('both press the button: one update, and both see how it goes', async () => {
    const [one, other] = await Promise.all([open(), open()]);
    for (const page of [one, other]) await button(card(page), t.installIt('2.4.0')).click();
    await button(sheet(one), t.sheet.update.button).click();
    await seen(nowIs(sheet(one), t.steps.loading));
    await button(sheet(other), t.sheet.update.button).click();
    await seen(nowIs(sheet(other), t.steps.loading), LONG);
    assert.equal(await sheet(other).getByText(words.codes.busy).count(), 0);
  });
});

describe('the page of the old version', () => {
  const update = async (page) => {
    isUnderWay('watching');
    player.returns('2.4.0');
    player.ends();
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  };

  test('loads itself anew without a word, also when nobody has seen the update', async () => {
    const page = await open({ address: 'brief' });
    await mark(page);
    await update(page);
    await isNew(page);
    await seen(page.locator('main').getByText(words.has('2.4.0'), { exact: true }));
    assert.equal(await page.evaluate(() => window.location.hash), '#/brief');
  });

  test('keeps what is not saved, says why it waits, and loads itself anew after the save', async () => {
    const page = await open({ address: 'people/member_1' });
    await page.answered();
    await field(page, NAME).locator('input').fill('Jonas Peter');
    await mark(page);
    await update(page);
    await seen(page.locator('main').getByText(words.oldPageWaits));
    await page.waitForTimeout(3000);
    assert.equal(await isTheSame(page), true);
    assert.equal(await field(page, NAME).locator('input').inputValue(), 'Jonas Peter');
    await checkRules(page, 'the old page with a change');
    await button(bar(page), en.shell.save).click();
    await seen(bar(page).getByText(en.shell.bar.saved));
    assert.equal(await isTheSame(page), true, 'for a moment the save can be undone');
    await page.mouse.move(1, 1); // the bar stays as long as somebody is at it
    await isNew(page);
    assert.equal(await stored(NAME), 'Jonas Peter');
  });

  test('waits for a mirror that has gone away, because there is no page to load then', async () => {
    const page = await open({ address: 'people/member_1' });
    await page.answered();
    await field(page, NAME).locator('input').fill('Jonas Peter');
    await mark(page);
    await update(page);
    await seen(page.locator('main').getByText(words.oldPageWaits));
    player.leaves();
    await button(bar(page), en.shell.bar.discard).click();
    await button(bar(page), en.shell.close).click();
    await page.waitForTimeout(5000);
    assert.equal(await isTheSame(page), true);
    player.returns('2.4.0');
    await isNew(page);
    await seen(page.locator('main').getByText(words.has('2.4.0'), { exact: true }));
  });

  test('waits for an open sheet', async () => {
    const page = await open({ address: 'connections/googleRoutes' });
    await page.getByRole('button', { name: `${en.shell.secret.replace}: Google Routes` }).click();
    await sheet(page).getByRole('textbox').first().fill('geheim-neu');
    await mark(page);
    await update(page);
    await page.locator('main').getByText(words.oldPage).waitFor({ state: 'attached' });
    await page.waitForTimeout(3000);
    assert.equal(await isTheSame(page), true);
    assert.equal(await sheet(page).getByRole('textbox').first().inputValue(), 'geheim-neu');
  });

  test('a page that opens for the first time after an update does not load itself again', async () => {
    isUnderWay('watching');
    player.returns('2.4.0');
    player.ends();
    const page = await open();
    await mark(page);
    await seen(card(page).getByText(words.has('2.4.0'), { exact: true }));
    await page.waitForTimeout(3000);
    assert.equal(await isTheSame(page), true);
  });
});

describe('Home', () => {
  const { update } = en.home.look;
  const reason = (page, title) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

  test('says that a version is there, and leads to it', async () => {
    const page = await open({ address: 'home' });
    await reason(page, update.title('2.4.0')).getByRole('link', { name: update.button }).click();
    await page.waitForFunction((title) => window.location.hash === '#/system/updates' && document.activeElement.textContent === title, t.title);
  });

  test('says it no more to somebody who has read it, until there is another one', async () => {
    const page = await open({ address: 'home' });
    await button(reason(page, update.title('2.4.0')), en.home.look.damaged.hide).click();
    await gone(reason(page, update.title('2.4.0')));
    await page.reload();
    await page.answered();
    assert.equal(await reason(page, update.title('2.4.0')).count(), 0);
    player.answer.offer.version = '2.4.1';
    await page.reload();
    await seen(reason(page, update.title('2.4.1')));
  });
});

describe('the rules', () => {
  const SIZES = [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de'], [{ width: 820, height: 1180 }, 'de']];
  for (const [size, language] of SIZES) {
    test(`${size.width ?? size}, ${language}`, async () => {
      const { system: { updates }, shell: { update } } = TEXTS[language];
      player.answer.before = { version: '2.2.0' };
      const page = await open({ size, language, hasTouch: size !== 'computer' });
      await seen(card(page, language).getByRole('heading', { name: updates.offer('2.4.0') }));
      await card(page, language).getByText(updates.news('2.3.0')).click();
      await checkRules(page, `an offer, ${language}`);
      await checkFocus(page, `an offer, ${language}`);
      await button(card(page, language), updates.installIt('2.4.0')).click();
      await seen(sheet(page));
      await checkRules(page, `the question, ${language}`);
      await button(sheet(page), updates.sheet.update.button).click();
      await seen(nowIs(sheet(page), updates.steps.loading));
      player.goes('loading', { share: 0.4 });
      await seen(sheet(page).getByText(updates.share(40), { exact: true }), LONG);
      await checkRules(page, `the steps in the sheet, ${language}`);
      await page.keyboard.press('Escape');
      await gone(sheet(page));
      await checkRules(page, `the steps in the card, ${language}`);
      await checkFocus(page, `the steps in the card, ${language}`);
      await page.goto(`${mirror.url}#/home`);
      await seen(page.locator('main').getByText(update.gets('2.4.0'), { exact: true }));
      await checkRules(page, `an update on Home, ${language}`);
      player.ends('display_failed');
      await seen(page.locator('main').getByText(update.failed('2.4.0'), { exact: true }), LONG);
      await checkRules(page, `it failed, ${language}`);
      await checkFocus(page, `it failed, ${language}`);
    });
  }

  test('nothing is cut at any width, also with large text', async () => {
    Object.assign(player.answer, { before: { version: '2.2.0' }, hindrance: 'not_set_up' });
    const { updates } = TEXTS.de.system;
    for (const [width, scale] of [[320, 100], [390, 100], [768, 100], [1024, 100], [1280, 100], [390, 200], [768, 200], [1280, 200]]) {
      player.answer.job = null;
      const page = await open({ size: { width, height: 900 }, language: 'de' });
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      await seen(card(page, 'de').getByText(updates.hindrances.not_set_up));
      await checkWidth(page, `a hindrance, ${width} px, ${scale} %`);
      isUnderWay('loading', { share: 1 });
      await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await seen(nowIs(card(page, 'de'), updates.steps.loading));
      await checkWidth(page, `the steps, ${width} px, ${scale} %`);
      player.ends('not_set_up');
      await seen(card(page, 'de').getByText(TEXTS.de.shell.update.failed('2.4.0'), { exact: true }), LONG);
      await checkWidth(page, `it failed, ${width} px, ${scale} %`);
      await page.context().close();
    }
  });

  test('nothing moves for somebody who does not want it', async () => {
    isUnderWay('loading', { share: 0.4 });
    const page = await open({ reducedMotion: 'reduce' });
    await seen(nowIs(card(page), t.steps.loading));
    await checkCalm(page, 'the steps');
  });
});
