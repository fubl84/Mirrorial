import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { contract } from '../helpers/contract.js';
import { startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, comesIntoView, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// The page Home, with the backend itself and the invented family of the contract. Every reason alone is in test/reasons.test.js.

const { en, de } = TEXTS;
const { look } = en.home;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ago = (time) => new Date(Date.now() - time).toISOString();

let site;
let browser;
let mirror;
let state; // what the mirror says about itself
let calendars; // and about its calendars
before(async () => {
  site = await buildSite();
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
// A day on which everything works.
beforeEach(async (context) => {
  mirror = await startMirror({ folder: site.folder });
  const { mirror: device, connections, versions } = contract('state');
  state = { mirror: { ...device, startedAt: ago(DAY), lastSeenAt: ago(1000) }, connections: connections.map((one) => (one.state === 'problem' ? { ...one, state: 'works', code: null } : one)), versions };
  mirror.answers['GET /state'] = () => [200, state];
  const { calendarCache } = contract('after');
  calendars = { calendars: calendarCache.calendars, sources: calendarCache.sources.map((source) => ({ ...source, status: 'ready', reconnectRequired: false, lastSuccessAt: ago(MINUTE) })), lastSyncedAt: ago(MINUTE) };
  mirror.answers['GET /calendars'] = () => [200, calendars];
  mirror.answers['GET /brief/questions'] = () => [200, { questions: [] }];
  mirror.answers['POST /system/restart-display'] = () => [200, { success: true }];
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = ({ withPicture = false, ...options } = {}) => openPage(withPicture ? browser : withoutPicture(browser), mirror, { address: 'home', ...options });
const button = (where, name) => where.getByRole('button', { name, exact: true });
const sheet = (page) => page.getByRole('dialog');
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).first().waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
const card = (page, words = en) => page.getByRole('region', { name: words.home.look.title, exact: true });
const reason = (page, title) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const addressOf = (page) => page.evaluate(() => window.location.hash.slice(2));
const setSource = (id, change) => { Object.assign(calendars.sources.find((source) => source.id === id), change); };
const setConnection = (id, change) => { Object.assign(state.connections.find((one) => one.id === id), { state: 'problem', ...change }); };
const QUESTIONS = ['Elternabend', 'Zahnarzt'].map((title, index) => ({
  id: `question_${index}`, kind: 'who', eventId: `event_${index}`, title, label: title, start: Date.now() + DAY, calendar: 'Familie', repeats: false,
  match: { source: 'calendar_source_1', uid: `event_${index}` }, about: [], people: ['member_1', 'member_2'], suggested: [], changes: ['member_1', 'member_2'],
}));
const DAMAGED = 'secrets.json.damaged-2026-03-17T18-20-00';
const loseKeys = async () => {
  await mirror.ask('DELETE', '/api/secrets/google.clientSecret');
  writeFileSync(mirror.dataFile(DAMAGED), 'broken');
};

test('the logo is there, in the menu and in the tab of the browser', async () => {
  const page = await open();
  const logo = page.getByRole('link', { name: 'Mirrorial', exact: true }).locator('img');
  await logo.waitFor();
  assert.ok(await logo.evaluate((image) => image.decode().then(() => image.naturalWidth > 0)));
  const icons = await page.evaluate(() => Promise.all([...document.querySelectorAll('link[rel$="icon"]')].map(async ({ href }) => (await fetch(href)).headers.get('content-type'))));
  assert.deepEqual(icons, ['image/svg+xml', 'image/png']);
});

test('when everything works, Home says so, and only after the mirror has answered', async () => {
  const waits = {};
  const held = new Promise((resolve) => { waits.end = resolve; });
  mirror.trouble.holds = async (method, path) => { if (path === '/calendars') await held; };
  const page = await open();
  await seen(card(page).getByText(look.asking));
  assert.equal(await page.getByText(look.none).count(), 0);
  waits.end();
  await seen(card(page).getByText(look.none));
  assert.equal(await card(page).getByRole('listitem').count(), 0);
  assert.equal(await page.getByRole('navigation').getByText('1', { exact: true }).count(), 0, 'and no number in the menu');
});

test('what could not be asked is not said to work', async () => {
  mirror.answers['GET /calendars'] = () => [500, { error: 'no' }];
  const page = await open();
  await seen(card(page).getByText(look.uncertain));
  assert.equal(await page.getByText(look.none).count(), 0);
});

test('a mirror that cannot say how it is gets no "One moment" for ever, and goes on when it can again', async () => {
  mirror.answers['GET /state'] = () => [500, { error: 'no' }];
  const page = await open();
  await seen(card(page).getByText(look.uncertain));
  mirror.answers['GET /state'] = () => [200, state];
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await seen(card(page).getByText(look.none));
});

test('the menu counts the connections that Home names, and no others', async () => {
  setConnection('ai', { code: 'auth' });
  setConnection('brightSky', { code: 'network' });
  const page = await open();
  await seen(reason(page, look.refused.title('Anthropic')));
  const link = page.getByRole('navigation').first().getByRole('link', { name: new RegExp(`^${en.connections.title}`) });
  assert.match(await link.textContent(), /, 1 thing is waiting for you$/);
});

test('a service out in the internet that is silent is one quiet line, with nothing to press', async () => {
  setConnection('brightSky', { code: 'network' });
  const page = await open();
  await seen(card(page).getByText(look.nothingToDo));
  await seen(card(page).getByText(look.silent('Bright Sky')));
  assert.equal(await card(page).getByRole('button').count(), 0);
});

test('a mirror that does not answer: Home says since when, its picture is grey, and what it knows stays', async () => {
  const page = await open();
  await seen(card(page).getByText(look.none));
  const picture = (title) => page.getByRole('region', { name: title, exact: true }).locator('.grayscale');
  assert.equal(await picture(en.home.picture.title).count(), 0);
  mirror.trouble.isDown = true;
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await card(page).getByText(look.unknown).waitFor({ timeout: 45_000 });
  await seen(page.getByText(/^As it was at \d\d:\d\d$/));
  assert.equal(await picture(en.home.picture.titleOld).count(), 1);
  await seen(page.getByRole('list', { name: en.home.parts.title }).getByRole('link', { name: /Bremen/ }));
});

describe('every reason leads to where it is put right', () => {
  // [reason, what happened, title, button, address]
  const CASES = [
    ['Google signed the mirror out', () => setSource('google', { status: 'error', code: 'signed_out', reconnectRequired: true, lastSuccessAt: ago(DAY) }), look.googleOut.title, look.googleOut.button, 'connections/googleCalendar'],
    ['a key is refused', () => setConnection('ai', { code: 'auth' }), look.refused.title('Anthropic'), look.refused.button, 'connections/ai'],
    ['Home Assistant is off', () => setConnection('homeAssistant', { code: 'network', lastAnswerAt: ago(DAY) }), look.atHome.title('Home Assistant'), look.atHome.button, 'connections/homeAssistant'],
    ['a key is gone', () => mirror.ask('DELETE', '/api/secrets/routes.google'), look.noKey.title('Google Routes', 1), look.noKey.button, 'connections/googleRoutes'],
    ['a calendar cannot be read', () => setSource('calendar_source_2', { status: 'error', code: 'auth', lastSuccessAt: ago(3 * DAY) }), look.unread.title('Schule 3b'), look.unread.button, 'people/calendar_source_2'],
    ['a calendar has lost its link', () => mirror.ask('DELETE', '/api/secrets/calendar.calendar_source_2'), look.noLink.title(1), look.noLink.button, 'people/calendar_source_2'],
    ['a calendar has no owner', () => mirror.edit((tree) => setAt(tree, '/household/calendarRoles/calendar_source_3', undefined)), look.whose.title(1), look.whose.button, 'people/calendar_source_3'],
    ['there are questions', () => { mirror.answers['GET /brief/questions'] = () => [200, { questions: QUESTIONS }]; }, look.questions.title(2), look.questions.button, 'brief'],
    ['the file with the keys was damaged', loseKeys, look.damaged.keys.title, look.damaged.keys.button, 'system/backup'],
    ['the settings were damaged', () => writeFileSync(mirror.dataFile(DAMAGED.replace('secrets', 'household')), 'broken'), look.damaged.settings.title, look.damaged.settings.button, 'system/copies'],
  ];
  for (const [what, happen, title, words, address] of CASES) {
    test(what, async () => {
      await happen();
      const page = await open();
      await seen(reason(page, title));
      assert.equal(await card(page).getByRole('listitem').count(), 1, 'this one alone');
      await reason(page, title).getByRole('link', { name: words }).or(button(reason(page, title), words)).click();
      await page.waitForFunction((wanted) => window.location.hash === `#/${wanted}`, address);
      assert.deepEqual(page.problems, []);
    });
  }

  test('the weather of Berlin: the field for the place has the focus', async () => {
    await mirror.edit((tree) => ['lat', 'lon'].reduce((next, name) => setAt(next, `/modules/weather_1/config/${name}`, { lat: 52.52, lon: 13.41 }[name]), tree));
    const page = await open();
    await button(reason(page, look.berlin.title), look.berlin.button).click();
    await page.waitForFunction(() => document.activeElement?.closest('[data-setting="/modules/weather_1/config/location"]'));
    assert.equal(await addressOf(page), 'mirror/weather_1');
  });

  test('on a phone the question whose a calendar is stands on the screen', async () => {
    await mirror.edit((tree) => setAt(tree, '/household/calendarRoles/calendar_source_3', undefined));
    const page = await open({ size: 'phone' });
    const leads = reason(page, look.whose.title(1));
    await leads.getByRole('link', { name: look.whose.button }).or(button(leads, look.whose.button)).tap();
    const question = page.locator('[data-setting="/household/calendarRoles/calendar_source_3"]');
    await question.waitFor();
    await comesIntoView(question, 'the question');
    assert.equal(await question.evaluate((element) => element.contains(document.activeElement)), true);
  });

  test('a picture that stands still is started again from here', async () => {
    state.mirror.lastSeenAt = ago(6 * MINUTE);
    const page = await open();
    await seen(page.getByText(en.home.picture.still));
    await button(reason(page, en.shell.still.title), en.shell.still.restart).click();
    await button(sheet(page), en.system.power.picture.button).click();
    await seen(sheet(page).getByText(en.system.power.picture.running));
    assert.equal(mirror.requests.filter(({ path }) => path === '/system/restart-display').length, 1);
    // The page first asks when the picture was there for the last time.
    const at = (path) => mirror.requests.findLastIndex((request) => request.path === path);
    while (at('/state') < at('/system/restart-display')) await page.waitForTimeout(20);
    await page.answered();
    state.mirror.lastSeenAt = ago(0);
    await seen(sheet(page).getByText(en.system.power.picture.done));
    await button(sheet(page), en.shell.close).last().click();
    await seen(card(page).getByText(look.none));
    await page.waitForFunction((title) => document.activeElement.textContent === title, look.title);
  });
});

test('that files were damaged is said until somebody has seen it, and the copies stay', async () => {
  await loseKeys();
  const both = ['household', 'calendar-sources'].map((name) => mirror.dataFile(DAMAGED.replace('secrets', name)));
  both.forEach((file) => writeFileSync(file, 'broken'));
  const page = await open();
  await seen(reason(page, look.damaged.keys.title).getByText(/Passwords and calendar links were in it too/));
  assert.equal(await card(page).getByRole('listitem').count(), 2, 'two files with settings are one thing to know');
  await button(reason(page, look.damaged.settings.title), look.damaged.hide).click();
  await gone(reason(page, look.damaged.settings.title));
  assert.ok(both.every((file) => existsSync(file)));
  await button(reason(page, look.damaged.keys.title), look.damaged.hide).click();
  await seen(card(page).getByText(look.none));
  await page.waitForFunction((title) => document.activeElement.textContent === title, look.title);
  await page.reload();
  await seen(card(page).getByText(look.none));
  assert.ok(existsSync(mirror.dataFile(DAMAGED)));
});

test('a new household begins with people, a calendar, the place and the language', async () => {
  calendars = { calendars: [], sources: [], lastSyncedAt: null };
  await mirror.edit((tree) => [
    ['/household/members', []], ['/household/calendarRoles', {}], ['/sources', []], ['/services/google/selectedCalendarIds', []], ['/household/home/address', ''],
    ['/modules/weather_1/config/location', 'Berlin'], ['/modules/weather_1/config/lat', 52.52], ['/modules/weather_1/config/lon', 13.41],
  ].reduce((next, [path, value]) => setAt(next, path, value), tree));
  const page = await open();
  await seen(reason(page, look.people.title));
  assert.deepEqual(await card(page).getByRole('heading', { level: 3 }).allTextContents(), [look.people.title, look.calendar.title, look.place.title, look.language.title('German')]);
  await seen(page.getByRole('list', { name: en.home.parts.title }).getByText(/no calendar yet/));
  await checkRules(page, 'a new household');
  await reason(page, look.language.title('German')).getByRole('button', { name: look.language.button }).click();
  await page.waitForFunction(() => document.activeElement?.closest('[data-setting="/system/displayLocale"]'));
});

test('the live picture leaves the focus where somebody is', async () => {
  const page = await open({ withPicture: true });
  const link = page.getByRole('navigation').getByRole('link', { name: en.home.title });
  await link.focus();
  const picture = page.frameLocator('iframe').locator('flutter-view');
  await picture.waitFor({ state: 'attached', timeout: 30_000 });
  await page.waitForTimeout(1000);
  // The page answers nothing while the picture starts, on a busy computer for many seconds.
  assert.ok(await link.evaluate((element) => element === document.activeElement, null, { timeout: 30_000 }));
});

test('the list says what each part shows, and leads to it', async () => {
  const page = await open();
  const list = page.getByRole('list', { name: en.home.parts.title });
  await seen(list.getByText(/\d calendars/));
  await list.getByRole('link', { name: /Weather/ }).click();
  await page.waitForFunction(() => window.location.hash === '#/mirror/weather_1');
});

test('Home shows what is saved, and a change that is not saved stays in the bar', async () => {
  const page = await open({ address: 'system' });
  await page.locator('[data-setting="/system/timeFormat"]').getByRole('radio', { name: '12 h' }).click();
  await page.goto(`${mirror.url}#/home`);
  await seen(page.getByRole('list', { name: en.home.parts.title }).getByText(en.home.parts.clock(24, false)));
  await seen(page.getByRole('region', { name: en.shell.bar.label }));
});

describe('the rules', () => {
  const makeTrouble = async () => {
    setSource('google', { status: 'error', code: 'signed_out', reconnectRequired: true, lastSuccessAt: ago(DAY) });
    setSource('calendar_source_2', { status: 'error', code: 'auth', lastSuccessAt: ago(3 * DAY) });
    setConnection('homeAssistant', { code: 'network', lastAnswerAt: ago(DAY) });
    setConnection('brightSky', { code: 'network' });
    await loseKeys();
    state.mirror.lastSeenAt = ago(6 * MINUTE);
    mirror.answers['GET /brief/questions'] = () => [200, { questions: QUESTIONS }];
  };
  for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de'], [{ width: 820, height: 1180 }, 'de']]) {
    test(`${size.width ?? size}, ${language}`, async () => {
      const words = TEXTS[language];
      const isTouch = size !== 'computer';
      const page = await open({ size, language, hasTouch: isTouch });
      await seen(card(page, words).getByText(words.home.look.none));
      await checkTitle(page, 'Home', { title: words.home.title, language });
      await checkRules(page, `nothing to do, ${language}`);
      await makeTrouble();
      await page.reload();
      await seen(reason(page, words.home.look.damaged.keys.title));
      await checkRules(page, `much to do, ${language}`);
      await checkFocus(page, `much to do, ${language}`);
    });
  }

  test('nothing is cut at any width, also with large text', async () => {
    await makeTrouble();
    for (const [width, scale] of [[320, 100], [390, 100], [768, 100], [820, 100], [1024, 100], [1280, 100], [390, 200], [768, 200], [820, 200], [1280, 200], [1440, 200]]) {
      const page = await open({ size: { width, height: 900 }, language: 'de' });
      await seen(reason(page, de.home.look.damaged.keys.title));
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      await checkWidth(page, `Home, ${width} px, ${scale} %`);
      await page.context().close();
    }
  });

  test('nothing moves for somebody who does not want it', async () => {
    const page = await open({ reducedMotion: 'reduce', size: SIZES.phone });
    await seen(card(page).getByText(look.none));
    await checkCalm(page, 'Home');
  });
});
