import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TEXTS } from '../../src/texts/index.js';
import { keyOf, startMirror } from '../helpers/mirror.js';
import { checkFocus, checkRules, checkWidth } from '../helpers/rules.js';
import { HOST, buildSite, openBrowser, openByName, openPage, withoutPicture } from '../helpers/site.js';

// The PIN of the family, with the backend itself: choosing, changing and forgetting it, and every place that asks for it.

const { en } = TEXTS;
const { code: words, pin, login } = en.shell;
const t = en.system;
const CODE = 'an-invented-code-of-the-house';
const PIN = '482913';
const OTHER_PIN = '730164';
const WRONG = '591827';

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
  mirror = await startMirror({ folder: site.folder, token: CODE });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = (options) => openPage(withoutPicture(browser), mirror, options);
const openNew = (options) => open({ token: '', ...options });
const button = (where, name) => where.getByRole('button', { name, exact: true });
const field = (where, name) => where.getByRole('textbox', { name, exact: true });
const sheet = (page) => page.getByRole('dialog');
const topSheet = (page) => sheet(page).last(); // a PIN is chosen in a sheet of its own, also on top of another one
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).first().waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
const isHome = (page, texts = en) => seen(page.getByRole('heading', { level: 1, name: texts.home.title, exact: true }));
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true });
const enter = async (where, name, text) => {
  await field(where, name).fill(text);
  await field(where, name).press('Enter');
};
const savePin = (code, chosen) => mirror.request('POST', '/api/security/pin', { token: keyOf(mirror.ownToken), body: { code, pin: chosen } });
const setPin = async () => assert.equal((await savePin(mirror.ownToken, PIN)).status, 200);
// What the mirror takes, asked like a new device.
const opens = async (code) => (await mirror.request('POST', '/api/security/login', { body: { code } })).status === 200;
const lock = async () => { for (let count = 1; count <= 5; count += 1) await mirror.request('POST', '/api/security/login', { body: { code: WRONG } }); };
const posts = (path) => mirror.requests.filter((request) => request.method === 'POST' && request.path === path).map(({ body }) => body);
const isFocused = (locator) => locator.evaluate((input) => input === document.activeElement);
// Which keys a phone shows for the field that has the focus.
const keysOf = (page) => page.evaluate(() => document.activeElement.inputMode);
const everythingOn = (page) => page.evaluate(() => JSON.stringify([
  { ...localStorage }, { ...sessionStorage }, document.documentElement.outerHTML, [...document.querySelectorAll('input')].map(({ value }) => value), window.location.href,
]));
const choose = async (page, first, second = first) => {
  await field(page, pin.pin).fill(first);
  await enter(page, pin.again, second);
};

describe('a new mirror', () => {
  test('asks for the access token once, then for a PIN, and never for the access token again', async () => {
    const page = await openNew();
    await seen(page.getByText(login.textToken));
    await seen(page.getByText('cat ~/.config/mirrorial/access-token'));
    assert.equal(await keysOf(page), 'text');
    assert.equal(await page.getByText(words.forgotten).count(), 0, 'nobody can have forgotten it');
    await enter(page, words.token, CODE);
    await seen(heading(page, pin.choose));
    assert.ok(!(await everythingOn(page)).includes(CODE), 'the access token is in no field and no storage');

    await choose(page, PIN);
    await isHome(page);
    await seen(page.getByText(en.home.look.title));
    await page.waitForFunction(() => window.performance.getEntriesByType('resource').some(({ name }) => name.endsWith('/api/state')));
    assert.equal(await page.getByText(en.home.look.pin.title).count(), 0);
    assert.deepEqual(posts('/security/pin'), [{ code: CODE, pin: PIN }], 'and nobody has typed it twice');
    for (const secret of [CODE, PIN]) assert.ok(!(await everythingOn(page)).includes(secret));

    const phone = await openNew({ size: 'phone' });
    await seen(phone.getByText(login.text));
    assert.equal(await phone.getByText('access-token').count(), 0);
    assert.equal(await keysOf(phone), 'numeric');
    await enter(phone, words.pin, PIN);
    await isHome(phone);
  });

  test('does not ask for a PIN again while the mirror is slow to answer', async () => {
    const page = await openNew();
    await enter(page, words.token, CODE);
    await seen(heading(page, pin.choose));
    await page.waitForFunction(() => window.performance.getEntriesByType('resource').some(({ name }) => name.endsWith('/api/state')));
    let answer;
    const asked = new Promise((isAsked) => {
      mirror.trouble.holds = (method, path) => (path === '/state' ? new Promise((resolve) => { answer = resolve; isAsked(); }) : undefined);
    });
    await choose(page, PIN);
    await isHome(page);
    await asked;
    await seen(page.getByText(en.home.look.title));
    assert.equal(await page.getByText(en.home.look.pin.title).count(), 0);
    delete mirror.trouble.holds;
    answer();
  });

  test('asks for nothing before the mirror has said whether there is a PIN', async () => {
    let answer;
    const asked = new Promise((isAsked) => {
      mirror.trouble.holds = (method, path) => (path === '/security/status' ? new Promise((resolve) => { answer = resolve; isAsked(); }) : undefined);
    });
    const page = await openNew();
    await asked;
    await seen(page.getByText(en.shell.start.loading));
    assert.equal(await page.getByText(login.text).count(), 0);
    delete mirror.trouble.holds;
    answer();
    await seen(page.getByText(login.textToken));
  });

  test('takes another PIN than the ones that are guessed first, and the same one twice', async () => {
    const page = await openNew();
    await enter(page, words.token, CODE);
    for (const [chosen, reason] of [['1234', 'pin_short'], ['geheim', 'pin_digits'], ['123456', 'pin_simple']]) {
      await choose(page, chosen);
      await seen(page.getByText(pin.codes[reason]));
      assert.ok(await isFocused(field(page, pin.pin)), reason);
    }
    await choose(page, PIN, OTHER_PIN);
    await seen(page.getByText(pin.codes.not_same));
    assert.ok(await isFocused(field(page, pin.again)));
    assert.equal(posts('/security/pin').length, 3, 'nobody asks the mirror about two different ones');
    await field(page, pin.again).fill('');
    await button(page, pin.save).click();
    assert.ok(await isFocused(field(page, pin.again)), 'the button leads to the empty field');
    await enter(page, pin.again, ` ${PIN.slice(0, 3)} ${PIN.slice(3)}`);
    await isHome(page);
    assert.ok(await opens(PIN));
  });

  test('a birthday of the household is no PIN', async () => {
    const birthdate = (await mirror.tree()).household.members.map((member) => member.birthdate).find(Boolean);
    const [year, month, day] = birthdate.split('-');
    const page = await openNew();
    await enter(page, words.token, CODE);
    await choose(page, `${day}${month}${year}`);
    await seen(page.getByText(pin.codes.pin_birthday));
  });

  test('it can wait: Home reminds of it in one place, and stops when somebody does not want it', async () => {
    const page = await openNew();
    await enter(page, words.token, CODE);
    await button(page, pin.later).click();
    await isHome(page);
    const reason = page.getByRole('listitem').filter({ hasText: en.home.look.pin.title });
    await seen(reason);
    await page.reload();
    await seen(reason);
    await button(reason, en.home.look.damaged.hide).click();
    await gone(reason);
    await page.reload();
    await isHome(page);
    await page.waitForTimeout(500);
    assert.equal(await reason.count(), 0);

    const other = await open();
    await other.getByRole('link', { name: en.home.look.pin.button }).click();
    await seen(other.getByText(t.pin.none));
    assert.equal(await other.evaluate(() => document.activeElement.textContent), t.pin.title);
  });

  test('a page that is loaded again in between is in, and has forgotten the access token', async () => {
    const page = await openNew();
    await enter(page, words.token, CODE);
    await seen(heading(page, pin.choose));
    await page.reload();
    await isHome(page);
    assert.ok(!(await everythingOn(page)).includes(CODE));
  });

  test('a full disk is said, and the page goes on without a PIN', async () => {
    mirror.answers['POST /security/pin'] = () => [503, { error: 'no', details: 'no', code: 'cannot_write' }];
    const page = await openNew();
    await enter(page, words.token, CODE);
    await choose(page, PIN);
    await seen(page.getByText(pin.codes.cannot_write));
    await button(page, pin.later).click();
    await isHome(page);
  });
});

describe('the login', () => {
  beforeEach(setPin);

  test('a slip of the finger is no try, and a wrong PIN says how many are left', async () => {
    const page = await openNew({ size: 'phone' });
    await enter(page, words.pin, '48291');
    await seen(page.getByText(words.tooShort));
    for (const left of [4, 3]) {
      await enter(page, words.pin, WRONG);
      await seen(page.getByText(words.wrongPin(left)));
      assert.ok(await isFocused(field(page, words.pin)));
    }
    await enter(page, words.pin, PIN);
    await isHome(page);
  });

  test('a forgotten PIN: the same field takes the access token with all letters, and then a new PIN', async () => {
    const page = await openNew({ size: 'phone' });
    await seen(field(page, words.pin));
    await button(page, words.forgotten).click();
    assert.ok(await isFocused(field(page, words.token)));
    assert.equal(await keysOf(page), 'text');
    await seen(page.getByText('cat ~/.config/mirrorial/access-token'));
    await enter(page, words.token, 'not-the-code-of-the-house');
    await seen(page.getByText(words.wrongToken));
    await enter(page, words.token, CODE);
    await seen(heading(page, pin.chooseNew));
    await seen(page.getByText(pin.textForgotten));
    await choose(page, OTHER_PIN);
    await isHome(page);
    assert.deepEqual([await opens(PIN), await opens(OTHER_PIN)], [false, true]);
  });

  test('somebody finds the PIN again after all, or keeps the old one', async () => {
    const page = await openNew();
    await button(page, words.forgotten).click();
    await button(page, words.toPin).click();
    assert.ok(await isFocused(field(page, words.pin)));
    assert.equal(await keysOf(page), 'numeric');
    await button(page, words.forgotten).click();
    await enter(page, words.token, CODE);
    await button(page, pin.keep).click();
    await isHome(page);
    assert.ok(await opens(PIN));
  });

  test('the access token works in the field for the PIN too', async () => {
    const page = await openNew();
    await enter(page, words.pin, CODE);
    await seen(heading(page, pin.chooseNew));
  });

  test('a locked PIN says how long, and the field asks for the access token, which works at once', async () => {
    await lock();
    const page = await openNew({ size: 'phone' });
    await enter(page, words.pin, PIN);
    await seen(page.getByText(words.locked(15 * 60)));
    await seen(field(page, words.token));
    assert.ok(await isFocused(field(page, words.token)));
    assert.equal(await keysOf(page), 'text');
    await page.keyboard.type(CODE); // what stood there is marked, so it goes
    await page.keyboard.press('Enter');
    await seen(heading(page, pin.chooseNew));
    assert.ok(await opens(PIN), 'and the PIN is free again');
  });

  test('the fifth wrong try says at once that the PIN is locked', async () => {
    const page = await openNew();
    for (let count = 1; count <= 5; count += 1) {
      await enter(page, words.pin, WRONG);
      if (count < 5) await seen(page.getByText(words.wrongPin(5 - count)));
    }
    await seen(page.getByText(words.locked(15 * 60)));
  });

  test('the wait is said in minutes and then in hours', () => {
    assert.match(words.locked(1), / 1 minute\./);
    assert.match(words.locked(61), / 2 minutes\./);
    assert.match(words.locked(60 * 60), / 60 minutes\./);
    assert.match(words.locked(24 * 60 * 60), / 24 hours\./);
    assert.match(TEXTS.de.shell.code.locked(60), /In 1 Minute geht/);
    assert.match(TEXTS.de.shell.code.locked(2 * 60 * 60), /In 2 Stunden geht/);
  });

  test('over a page with unsaved changes it takes the PIN and asks for nothing more', async () => {
    const page = await open({ address: 'people/member_4' });
    const name = page.locator('[data-setting="/household/members/member_4/name"] input');
    await name.fill('Benno');
    await page.answered();
    mirror.token = 'the-code-is-another-one-now';
    await page.getByRole('region', { name: en.shell.bar.label }).getByRole('button', { name: en.shell.save }).click();
    await seen(sheet(page).getByRole('heading', { name: login.again }));
    await enter(sheet(page), words.pin, PIN);
    await gone(sheet(page));
    await seen(page.getByRole('region', { name: en.shell.bar.label }).getByText(en.shell.bar.saved));
    assert.equal((await mirror.tree()).household.members.find(({ id }) => id === 'member_4').name, 'Benno');
  });

  test('while the mirror does not answer the page says so', async () => {
    const page = await openNew();
    await seen(field(page, words.pin));
    mirror.trouble.isDown = true;
    await enter(page, words.pin, PIN);
    await seen(page.getByText(en.shell.problems.silent));
    mirror.trouble.isDown = false;
    await page.keyboard.press('Enter');
    await isHome(page);
  });
});

describe('System', () => {
  const openSheet = async (page, name) => {
    await button(page, name).click();
    await seen(sheet(page));
    return sheet(page);
  };

  test('a device that is in needs the access token for the first PIN', async () => {
    const page = await open({ address: 'system' });
    const box = await openSheet(page, pin.choose);
    assert.ok(await isFocused(field(box, words.token)));
    assert.equal(await box.getByText(words.forgotten).count(), 0);
    await field(box, words.token).fill('not-the-code-of-the-house');
    await choose(box, PIN);
    await seen(box.getByText(words.wrongToken));
    assert.ok(await isFocused(field(box, words.token)));
    await enter(box, words.token, CODE);
    await seen(box.getByText(pin.saved));
    await button(box, en.shell.close).last().click();
    await seen(page.getByText(t.pin.help));
    await seen(button(page, pin.chooseNew));
    assert.ok(await opens(PIN));
  });

  test('another PIN needs the old one, or the access token when nobody remembers it', async () => {
    await setPin();
    const page = await open({ address: 'system' });
    let box = await openSheet(page, pin.chooseNew);
    await field(box, pin.old).fill(WRONG);
    await choose(box, OTHER_PIN);
    await seen(box.getByText(words.wrongPin(4)));
    await enter(box, pin.old, PIN);
    await seen(box.getByText(pin.saved));
    assert.deepEqual([await opens(PIN), await opens(OTHER_PIN)], [false, true]);
    await page.keyboard.press('Escape');
    await gone(sheet(page));

    box = await openSheet(page, pin.chooseNew);
    await button(box, words.forgotten).click();
    await field(box, words.token).fill(CODE);
    await choose(box, PIN);
    await seen(box.getByText(pin.saved));
    assert.deepEqual([await opens(PIN), await opens(OTHER_PIN)], [true, false]);
  });

  test('what was typed is not thrown away by a slip', async () => {
    const page = await open({ address: 'system' });
    const box = await openSheet(page, pin.choose);
    await field(box, words.token).fill(CODE);
    await page.keyboard.press('Escape');
    await seen(box.getByText(en.shell.throwAway));
    await button(box, en.shell.throwAwayButton).click();
    await gone(sheet(page));
    assert.ok(!(await everythingOn(page)).includes(CODE));
  });
});

describe('the places that ask for it', () => {
  const picture = (page) => sheet(page).getByRole('img', { name: t.phone.code });
  const openPhone = async (options) => {
    const page = await openByName(browser, mirror, `#access=${keyOf(CODE)}`, options);
    await isHome(page, options?.locale === 'de-DE' ? TEXTS.de : en);
    await page.goto(`${HOST}/#/system`);
    await button(page, (options?.locale === 'de-DE' ? TEXTS.de : en).system.phone.button).click();
    await seen(sheet(page));
    return page;
  };
  const askForFile = async (page) => {
    await button(page, t.backup.download).click();
    await sheet(page).getByRole('radio', { name: t.backup.save.with }).click();
  };

  test('a phone is added with the PIN, and who types reads the address and that the PIN opens it', async () => {
    await setPin();
    const page = await openPhone();
    await enter(sheet(page), words.pin, PIN);
    await seen(picture(page));
    assert.equal(await sheet(page).getByText(pin.offer).count(), 0);
    await sheet(page).getByText(t.phone.byHand).click();
    await seen(sheet(page).getByText(t.phone.asksPin));
    assert.equal(await field(sheet(page), t.phone.address).inputValue(), HOST);
    for (const secret of [CODE, PIN, 'access-token']) assert.ok(!(await everythingOn(page)).includes(secret));
  });

  test('without a PIN it takes the access token once and offers to choose one with it', async () => {
    const page = await openPhone();
    await enter(sheet(page), words.token, CODE);
    await seen(picture(page));
    await sheet(page).getByText(t.phone.byHand).click();
    await seen(sheet(page).getByText(t.phone.asksToken));
    await seen(sheet(page).getByText(pin.none));
    await button(sheet(page), pin.choose).click();
    assert.ok(await isFocused(field(topSheet(page), pin.pin)));
    await choose(topSheet(page), PIN);
    await seen(topSheet(page).getByText(pin.saved));
    assert.deepEqual(posts('/security/pin'), [{ code: CODE, pin: PIN }]);
    await page.keyboard.press('Escape');
    await seen(sheet(page).getByText(t.phone.asksPin));
    await seen(picture(page));
    assert.equal(await button(sheet(page), pin.choose).count(), 0);
    assert.ok(await isFocused(sheet(page).getByRole('heading', { name: t.phone.title })));
    await page.keyboard.press('Escape');
    await gone(sheet(page));
    for (const secret of [CODE, PIN]) assert.ok(!(await everythingOn(page)).includes(secret));
  });

  // The keys for digits of an iPhone have no Enter, so the button has to be there.
  test('on a phone the button that saves the new PIN is in view, and what was typed is not lost by closing', async () => {
    const page = await openPhone({ viewport: { width: 390, height: 664 } });
    await enter(sheet(page), words.token, CODE);
    await seen(picture(page));
    await button(sheet(page), pin.choose).click();
    await field(topSheet(page), pin.pin).fill(PIN);
    await field(topSheet(page), pin.again).fill(PIN);
    await button(topSheet(page), pin.save).click({ trial: true });
    const { y, height } = await button(topSheet(page), pin.save).boundingBox();
    assert.ok(y + height <= 664);
    await page.keyboard.press('Escape');
    await seen(topSheet(page).getByText(en.shell.throwAway));
    assert.equal(await sheet(page).count(), 2);
    await button(topSheet(page), en.shell.throwAwayButton).click();
    await seen(picture(page));
    assert.ok(await isFocused(button(sheet(page), pin.choose)));
  });

  test('what the mirror said about a wrong PIN is gone as soon as somebody types on or has forgotten it', async () => {
    await setPin();
    const page = await openPhone();
    await enter(sheet(page), words.pin, WRONG);
    await seen(sheet(page).getByText(words.wrongPin(4)));
    await button(sheet(page), words.forgotten).click();
    await seen(field(sheet(page), words.token));
    assert.equal(await field(sheet(page), words.token).getAttribute('aria-invalid'), null);
    await page.keyboard.press('Escape');

    await askForFile(page);
    await enter(sheet(page), words.pin, WRONG);
    await seen(sheet(page).getByText(words.wrongPin(3)));
    await page.keyboard.type('1');
    await sheet(page).locator('input[aria-invalid]').waitFor({ state: 'detached' });
  });

  test('a page that somebody finds has no PIN in its memory: a field is empty when it goes away', async () => {
    await setPin();
    const page = await openPhone();
    const kept = await field(sheet(page), words.pin).elementHandle();
    await enter(sheet(page), words.pin, PIN);
    await seen(picture(page));
    assert.equal(await kept.evaluate((input) => input.isConnected || input.value), '');
  });

  test('the backup file with keys is made and loaded with the PIN', async () => {
    await setPin();
    const page = await open({ address: 'system' });
    await askForFile(page);
    await enter(sheet(page), words.pin, WRONG);
    await seen(sheet(page).getByText(words.wrongPin(4)));
    const [download] = await Promise.all([page.waitForEvent('download'), enter(sheet(page), words.pin, PIN)]);
    assert.match(download.suggestedFilename(), /-with-keys\.json$/);
    await seen(sheet(page).getByText(t.backup.save.done));
    assert.equal(await sheet(page).getByText(pin.offer).count(), 0);
    await page.keyboard.press('Escape');

    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    await page.locator('input[type=file]').setInputFiles({ name: 'mirrorial.json', mimeType: 'application/json', buffer: Buffer.concat(chunks) });
    await enter(sheet(page), words.pin, PIN);
    await seen(sheet(page).getByText(t.backup.open.nothing));
  });

  test('a file that was made with the access token leads to a PIN', async () => {
    const page = await open({ address: 'system' });
    await askForFile(page);
    await Promise.all([page.waitForEvent('download'), enter(sheet(page), words.token, CODE)]);
    await seen(sheet(page).getByText(pin.none));
    await button(sheet(page), pin.choose).click();
    await choose(topSheet(page), PIN);
    await seen(topSheet(page).getByText(pin.saved));
    assert.ok(await opens(PIN));
  });

  test('a found phone locks the PIN for this house, and the access token is the way on', async () => {
    await setPin();
    const page = await open({ address: 'system' });
    await askForFile(page);
    for (let count = 1; count <= 5; count += 1) {
      await enter(sheet(page), words.pin, WRONG);
      if (count < 5) await seen(sheet(page).getByText(words.wrongPin(5 - count)));
    }
    await seen(sheet(page).getByText(words.locked(15 * 60)));
    assert.ok(await opens(PIN), 'a new device gets in all the same');
    await Promise.all([page.waitForEvent('download'), enter(sheet(page), words.token, CODE)]);
    await seen(sheet(page).getByText(words.forgotten));
    await seen(button(sheet(page), pin.chooseNew));
  });

  test('at the mirror itself the page says how a phone gets in, and shows the command only without a PIN', async () => {
    mirror.token = '';
    const page = await open({ address: 'system' });
    await button(page, t.phone.button).click();
    await seen(sheet(page).getByText('cat ~/.config/mirrorial/access-token'));
    await setPin();
    await page.reload();
    await button(page, t.phone.button).click();
    await seen(sheet(page).getByText(t.phone.asksPin));
    assert.equal(await sheet(page).getByText('access-token').count(), 0);
  });
});

describe('the rules', () => {
  const steady = (page) => page.waitForFunction(() => document.getAnimations().every(({ playState }) => playState !== 'running'));
  for (const [size, language] of [['computer', 'en'], ['phone', 'de'], [{ width: 320, height: 640 }, 'de'], [{ width: 820, height: 1180 }, 'en'], [{ width: 844, height: 390 }, 'de']]) {
    test(`hold in every state, ${size.width ?? size}, ${language}`, async () => {
      const texts = TEXTS[language];
      const { shell } = texts;
      const check = async (page, where) => {
        await steady(page);
        await checkRules(page, `${where}, ${size.width ?? size}, ${language}`);
      };
      const first = await openNew({ size, language });
      await seen(field(first, shell.code.token));
      await check(first, 'the first login');
      await enter(first, shell.code.token, CODE);
      await seen(heading(first, shell.pin.choose));
      await check(first, 'choosing');
      await field(first, shell.pin.pin).fill('123456');
      await enter(first, shell.pin.again, '123456');
      await seen(first.getByText(shell.pin.codes.pin_simple));
      await check(first, 'a simple one');
      await button(first, shell.pin.later).click();
      await seen(first.getByText(texts.home.look.pin.title));
      await check(first, 'the reminder');

      const inSystem = await open({ size, language, address: 'system' });
      await button(inSystem, shell.pin.choose).click();
      await seen(sheet(inSystem));
      await check(inSystem, 'the first PIN in System');
      await setPin();
      await inSystem.reload();
      await button(inSystem, shell.pin.chooseNew).click();
      await button(sheet(inSystem), shell.code.forgotten).click();
      await check(inSystem, 'another PIN in System');

      await lock();
      const locked = await openNew({ size, language });
      await seen(field(locked, shell.code.pin));
      await check(locked, 'the login');
      await enter(locked, shell.code.pin, PIN);
      await seen(locked.getByText(shell.code.locked(15 * 60)));
      await check(locked, 'the login, locked');
    });
  }

  test('nothing is cut with large text, and the keyboard reaches everything', async () => {
    await setPin();
    for (const width of [390, 820, 1440]) {
      const page = await openNew({ size: { width, height: 900 }, language: 'de' });
      const { shell } = TEXTS.de;
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await seen(field(page, shell.code.pin));
      await checkWidth(page, `the login, ${width} px`);
      await button(page, shell.code.forgotten).click();
      await checkWidth(page, `the login with the access token, ${width} px`);
      await enter(page, shell.code.token, CODE);
      await seen(heading(page, shell.pin.chooseNew));
      await checkWidth(page, `another PIN, ${width} px`);
      await page.context().close();
    }
    const page = await open({ address: 'system' });
    await seen(page.getByText(t.pin.help));
    await checkFocus(page, 'System with a PIN');
  });
});
