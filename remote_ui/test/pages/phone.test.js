import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TEXTS } from '../../phone/texts.js';
import { startMirror } from '../helpers/mirror.js';
import {
  buildPhonePage, skip, startOutside, takePhone,
} from '../helpers/outside.js';
import { checkCalm, checkRules, checkWidth } from '../helpers/rules.js';
import { SIZES, openBrowser } from '../helpers/site.js';

// The page for the phones, with the real relay and the real mirror: from the code to the glass, and all that can go wrong on the way.
// Who tries to get in between is in relay/test/way.test.js, and the settings page is in phones.test.js.

const { en, de } = TEXTS;
const LENA = 'member_4';

describe('the page for the phones', { skip }, () => {
  let site;
  let browser;
  let mirror;
  let outside;
  before(async () => {
    site = await buildPhonePage();
    browser = await openBrowser();
  });
  after(async () => {
    await browser?.close();
    site?.remove();
  });
  beforeEach(async (context) => {
    [mirror, outside] = [await startMirror(), await startOutside(site.folder)];
    await mirror.ask('PUT', '/api/phones', { server: outside.server });
    await mirror.ask('PUT', '/api/phones', { isOn: true });
    context.after(async () => {
      await Promise.all(browser.contexts().map((each) => each.close()));
      await mirror.ask('PUT', '/api/phones', { isOn: false });
      await outside.close();
      await mirror.close();
    });
  });

  // Without power it says nothing to the server. With it again it asks at once.
  const cutPower = () => outside.cutMirror();
  const givePower = () => {
    outside.trouble = {};
    return mirror.ask('PUT', '/api/phones', { server: outside.server });
  };
  const phones = async () => (await mirror.ask('GET', '/api/phones')).json;
  const notes = async () => (await mirror.ask('GET', '/api/notes')).json.notes;
  const until = async (isSo, what = String(isSo)) => {
    for (let tries = 0; tries < 200; tries += 1) {
      const value = await isSo();
      if (value) return value;
      await new Promise((resolve) => { setTimeout(resolve, 40); });
    }
    throw new Error(`It did not happen: ${what}`);
  };
  const invite = async (who = { person: LENA }) => {
    const { status, json, text } = await mirror.ask('POST', '/api/phones/pairing', { ...who, code: mirror.ownToken });
    assert.equal(status, 200, text);
    return json.link;
  };
  const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
  const button = (page, name) => page.getByRole('button', { name, exact: true });
  const field = (page, texts = en) => page.getByRole('textbox', { name: texts.note.label });
  const letIn = async (page, texts = en) => {
    await heading(page, texts.asking.title);
    const { number } = await until(async () => (await phones()).pairing?.number && (await phones()).pairing);
    await page.getByText(`${number.slice(0, 3)} ${number.slice(3)}`, { exact: true }).waitFor();
    assert.equal((await mirror.ask('POST', '/api/phones/pairing/yes', { number })).status, 200);
    await field(page, texts).waitFor();
  };
  const pair = async (options, who) => {
    const phone = await takePhone(browser, options);
    const page = await phone.open(await invite(who));
    await letIn(page, TEXTS[options?.language ?? 'en']);
    return { ...phone, page };
  };
  const send = async (page, text, texts = en) => {
    await field(page, texts).fill(text);
    await button(page, texts.send).click();
  };
  const onMirror = (text) => until(async () => (await notes()).find((note) => note.text === text), text);
  const showIt = ({ id }) => mirror.ask('POST', `/api/display/notes/${id}/shown`);

  test('from the code to the glass, and away again', async () => {
    const { page } = await pair();
    assert.equal(new URL(page.url()).hash, '', 'the code does not stay in the address');
    await page.getByRole('radio', { name: en.note.lasts.half_hour }).check();
    await page.getByRole('switch', { name: en.note.writesItself }).click();
    await field(page).fill('Home in 20 minutes ');
    await page.getByRole('button', { name: en.note.addSign(en.note.signs['♥']) }).click();
    await button(page, en.send).click();
    const note = await onMirror('Home in 20 minutes ♥');
    assert.deepEqual([note.from.id, Math.round((Date.parse(note.until) - Date.parse(note.sent)) / 60_000)], [LENA, 30]);
    await heading(page, en.states.home.title());
    await showIt(note);
    const shown = page.getByRole('heading', { level: 1, name: /^On the mirror since \d\d:\d\d$/ });
    await shown.waitFor();
    await button(page, en.another).click();
    await page.getByRole('region', { name: en.sentFromHere }).getByRole('button', { name: /Home in 20 minutes/ }).click();
    await button(page, en.note.takeAway).click();
    await heading(page, en.states.away.title());
    assert.deepEqual(await notes(), []);
    assert.deepEqual(page.problems, [], 'nothing that the rules of the page forbid');
  });

  test('it keeps what it is and what it has sent, also half a note', async () => {
    const { page, open } = await pair();
    await send(page, 'Der erste');
    await showIt(await onMirror('Der erste'));
    await page.getByRole('heading', { level: 1, name: /since/ }).waitFor();
    await button(page, en.another).click();
    await field(page).fill('Ein halber Zet');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(200);
    await page.close();
    const again = await open(outside.url);
    await field(again).waitFor();
    assert.equal(await field(again).inputValue(), 'Ein halber Zet');
    await again.getByRole('region', { name: en.sentFromHere }).getByRole('button', { name: /Der erste.*since/ }).waitFor();
  });

  test('the key cannot be read, and nothing of it is in what the page keeps', async () => {
    const { page } = await pair();
    const said = await page.evaluate(() => new Promise((resolve) => {
      const opened = indexedDB.open('mirrorial-phone');
      opened.onsuccess = () => {
        const asked = opened.result.transaction('phone').objectStore('phone').get('me');
        asked.onsuccess = async () => {
          const { pair: { privateKey } } = asked.result;
          resolve([privateKey.extractable, await crypto.subtle.exportKey('pkcs8', privateKey).then(() => 'read', () => 'refused'), localStorage.length]);
        };
      };
    }));
    assert.deepEqual(said, [false, 'refused', 0]);
  });

  test('the mirror is off: the note waits, and the page says so', async () => {
    const { page } = await pair();
    cutPower();
    await send(page, 'Good luck');
    await heading(page, en.states.sent.title());
    await heading(page, en.states.waiting.title());
    await page.getByText(/It is probably switched off/).waitFor();
    assert.deepEqual(await notes(), []);
    await givePower();
    await showIt(await onMirror('Good luck'));
    await page.getByRole('heading', { level: 1, name: /since/ }).waitFor({ timeout: 12_000 });
  });

  test('switched off at home: the page says that the phone is not known, and after switching on it writes again', async () => {
    const { page } = await pair();
    await mirror.ask('PUT', '/api/phones', { isOn: false });
    await field(page).fill('Good luck');
    await button(page, en.send).click();
    await heading(page, en.unknown.gone.title);
    await mirror.ask('PUT', '/api/phones', { isOn: true });
    await page.reload();
    await field(page).waitFor();
    await send(page, 'Good luck again');
    await onMirror('Good luck again');
  });

  test('without a connection the words stay, and the same words again are one note', async () => {
    const { page } = await pair();
    outside.trouble.isDown = true;
    await send(page, 'Bin gleich da');
    await page.getByRole('alert').getByText(en.noAnswer).waitFor();
    assert.equal(await field(page).inputValue(), 'Bin gleich da');
    outside.trouble = { losesAnswers: 1 };
    await button(page, en.tryAgain).click();
    await onMirror('Bin gleich da');
    await until(() => outside.trouble.losesAnswers === 0);
    await button(page, en.tryAgain).click().catch(() => {}); // it can have heard already that the note has come
    await page.getByRole('heading', { level: 1, name: en.states.home.title() }).waitFor();
    assert.equal((await notes()).length, 1);
    await button(page, en.another).click();
    assert.equal(await field(page).inputValue(), '');
  });

  test('a phone that is removed is told so and keeps the words, and a new code lets it in again', async () => {
    const { page } = await pair();
    const [{ id }] = (await phones()).phones;
    await mirror.ask('DELETE', `/api/phones/${id}`);
    await send(page, 'Kommt nicht an');
    await heading(page, en.unknown.gone.title);
    await page.getByText('Kommt nicht an').waitFor();
    assert.deepEqual(await notes(), []);
    await page.getByRole('textbox', { name: en.unknown.link }).fill('https://example.org/#nothing');
    await button(page, en.unknown.goOn).click();
    await page.getByRole('alert').getByText(en.unknown.linkWrong).waitFor();
    await page.getByRole('textbox', { name: en.unknown.link }).fill(await invite());
    await button(page, en.unknown.goOn).click();
    await letIn(page);
    assert.equal(await field(page).inputValue(), 'Kommt nicht an');
    await button(page, en.send).click();
    await onMirror('Kommt nicht an');
  });

  test('codes that are used, wrong or missing', async () => {
    const link = await invite();
    const [first, second] = [await takePhone(browser), await takePhone(browser)];
    await letIn(await first.open(link));
    const page = await second.open(link);
    await heading(page, en.unknown.code.title);
    const empty = await (await takePhone(browser)).open(`${outside.url}/#1.nothing`);
    await heading(empty, en.unknown.new.title);
    assert.deepEqual((await phones()).phones.length, 1);
  });

  test('an iPhone goes to the Home Screen first, and is let in there', async () => {
    const link = await invite();
    const inSafari = await takePhone(browser, { kind: 'iphone' });
    const page = await inSafari.open(link);
    await heading(page, en.homeScreen.title);
    assert.equal(page.url(), link, 'the Home Screen takes the address as it is');
    assert.equal(await page.locator('link[rel=manifest]').count(), 0);
    assert.deepEqual(outside.asked, [], 'the code is not used up here');
    assert.equal(await page.evaluate(() => indexedDB.databases().then(({ length }) => length)), 0);

    const onHomeScreen = await takePhone(browser, { kind: 'iphone', isOnHomeScreen: true });
    const app = await onHomeScreen.open(link);
    await letIn(app);
    await app.close();
    const again = await onHomeScreen.open(link); // it opens with the same address every time
    await field(again).waitFor();
    await send(again, 'Vom Home-Bildschirm');
    await onMirror('Vom Home-Bildschirm');
  });

  test('an Android phone gets a manifest', async () => {
    const { page } = await pair();
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    assert.deepEqual([manifest.display, manifest.start_url], ['standalone', '/']);
  });

  test('a phone with a wrong clock sends notes that end at the right time', async () => {
    const phone = await takePhone(browser);
    await phone.context.clock.install({ time: Date.now() - 5 * 24 * 3600_000 });
    const page = await phone.open(await invite());
    await letIn(page);
    await send(page, 'Meine Uhr geht falsch');
    const note = await onMirror('Meine Uhr geht falsch');
    assert.ok(Math.abs(Date.parse(note.until) - Date.now() - 2 * 3600_000) < 90_000, note.until);
  });

  test('too many notes', async () => {
    const { page } = await pair();
    for (let count = 0; count < 10; count += 1) {
      await send(page, `Nr. ${count}`);
      await onMirror(`Nr. ${count}`);
      await button(page, en.another).click();
    }
    await send(page, 'Der elfte');
    await heading(page, en.states.often.title());
    await button(page, en.writeAgain).click();
    assert.equal(await field(page).inputValue(), 'Der elfte');
  });

  test('an empty note is not sent, and tags are only text', async () => {
    const { page } = await pair();
    const before = outside.asked.filter((path) => path === '/1/note').length;
    await button(page, en.send).click();
    await page.getByRole('alert').getByText(en.note.empty).waitFor();
    assert.equal(outside.asked.filter((path) => path === '/1/note').length, before);
    const tags = '<img src=x onerror=alert(1)><b>x</b>';
    await send(page, tags);
    await onMirror(tags);
    await page.getByText(tags).waitFor();
    assert.deepEqual(page.problems, []);
  });

  test('a phone whose name may not be on the mirror is told so', async () => {
    await mirror.edit((tree) => ({ ...tree, household: { ...tree.household, members: tree.household.members.map((each) => (each.id === LENA ? { ...each, shareInBrief: false } : each)) } }));
    const { page } = await pair();
    await page.getByText(en.noName).waitFor();
    await send(page, 'Von mir');
    assert.equal((await onMirror('Von mir')).from.name, '');
  });

  for (const language of ['en', 'de']) {
    for (const colorScheme of ['light', 'dark']) {
      test(`every view can be read and used, ${language}, ${colorScheme}`, async () => {
        const texts = TEXTS[language];
        const options = { language, colorScheme, reducedMotion: 'reduce' };
        const check = (page, where) => checkRules(page, `${where}, ${language}, ${colorScheme}`);

        const safari = await (await takePhone(browser, { ...options, kind: 'iphone' })).open(await invite());
        await heading(safari, texts.homeScreen.title);
        await check(safari, 'Home Screen');

        const phone = await takePhone(browser, options);
        const page = await phone.open(await invite());
        await heading(page, texts.asking.title);
        await check(page, 'number');
        await letIn(page, texts);
        await check(page, 'writing');
        await field(page, texts).fill('Ein ziemlich langer Zettel, der mehr als eine Zeile braucht ☀');
        await page.setViewportSize({ width: 320, height: 568 });
        await checkWidth(page, `small phone, ${language}`);
        await page.setViewportSize(SIZES.phone);
        outside.trouble.isDown = true;
        await button(page, texts.send).click();
        await page.getByRole('alert').getByText(texts.noAnswer).waitFor();
        await check(page, 'no connection');
        outside.trouble = {};
        cutPower();
        await button(page, texts.tryAgain).click();
        await heading(page, texts.states.waiting.title());
        await check(page, 'waiting');
        await givePower();
        const note = await until(async () => (await notes())[0]);
        await showIt(note);
        await page.getByRole('heading', { level: 1, name: texts.states.shown.title(texts.at(texts.format.clock(new Date()))).slice(0, 5) }).waitFor({ timeout: 12_000 });
        await check(page, 'shown');
        await checkCalm(page, 'shown');
        await button(page, texts.another).click();
        await check(page, 'list');
        const [{ id }] = (await phones()).phones;
        await mirror.ask('DELETE', `/api/phones/${id}`);
        await page.reload();
        await heading(page, texts.unknown.gone.title);
        await check(page, 'removed');
        assert.equal(await page.evaluate(() => document.documentElement.lang), language);
      });
    }
  }

  test('the words of both languages', () => {
    const shapeOf = (value, path = '') => {
      if (typeof value === 'function') return [`${path}(${value.length})`];
      return typeof value === 'object' ? Object.entries(value).flatMap(([key, item]) => shapeOf(item, `${path}.${key}`)) : [path];
    };
    const [one, other] = [en, de].map(({ format: _, ...texts }) => shapeOf(texts).sort());
    assert.deepEqual(one, other);
  });
});
