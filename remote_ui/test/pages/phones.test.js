import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { TEXTS as PHONE_TEXTS } from '../../phone/texts.js';
import { qrOf } from '../../src/pages/system/qr.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import {
  WORD, buildPhonePage, skip, startOutside, takePhone,
} from '../helpers/outside.js';
import { checkFocus, checkRules, checkWidth } from '../helpers/rules.js';
import {
  SIZES, buildSite, openBrowser, openPage, withoutPicture,
} from '../helpers/site.js';

// The card "Notes from outside" under System, with a phone beside it and the real relay between the two.

const words = TEXTS.en.system.outside;
const { shell } = TEXTS.en;
const phoneWords = PHONE_TEXTS.en;

test('the page for the phones names the card as it is called', () => {
  for (const language of ['en', 'de']) {
    const { title, yes } = TEXTS[language].system.outside;
    const { asking, unknown } = PHONE_TEXTS[language];
    for (const why of ['new', 'code', 'late', 'gone']) assert.ok(unknown[why].text.includes(title), `${language}, ${why}`);
    assert.ok(asking.text.includes(yes), language);
  }
});

describe('the card for the phones', { skip }, () => {
  let site;
  let phoneSite;
  let browser;
  let mirror;
  let outside;
  before(async () => {
    [site, phoneSite] = [await buildSite(), await buildPhonePage()];
    browser = await openBrowser();
  });
  after(async () => {
    await browser?.close();
    site?.remove();
    phoneSite?.remove();
  });
  beforeEach(async (context) => {
    [mirror, outside] = [await startMirror({ folder: site.folder }), await startOutside(phoneSite.folder)];
    context.after(async () => {
      await Promise.all(browser.contexts().map((each) => each.close()));
      await mirror.ask('PUT', '/api/phones', { isOn: false });
      await outside.close();
      await mirror.close();
    });
  });

  const open = (options) => openPage(withoutPicture(browser), mirror, { address: 'system/outside', ...options });
  const card = (page, texts = words) => page.getByRole('region', { name: texts.title, exact: true });
  const sheet = (page) => page.getByRole('dialog').last();
  const press = (where, name) => where.getByRole('button', { name, exact: true }).click();
  const stored = async () => (await mirror.ask('GET', '/api/phones')).json;
  const switchOn = async () => {
    await mirror.ask('PUT', '/api/phones', { server: outside.server });
    await mirror.ask('PUT', '/api/phones', { isOn: true });
  };
  const says = (where, text, options) => where.getByText(text, { exact: true }).first().waitFor(options); // a sentence can also be read out
  // Fills in whose phone it is and gives back the link of the code.
  const showCode = async (page, texts = words, name = 'Ben') => {
    await press(card(page, texts), `${texts === words ? shell.add : TEXTS.de.shell.add}: ${texts.add}`);
    await sheet(page).getByRole('radio', { name, exact: true }).click();
    await sheet(page).locator('[data-code]').fill(mirror.ownToken);
    await press(sheet(page), texts.showCode);
    await sheet(page).getByRole('img', { name: texts.code }).waitFor();
    await sheet(page).getByText(texts.sendLink).click();
    return sheet(page).getByRole('textbox', { name: texts.link }).inputValue();
  };
  const scan = async (link, options) => (await takePhone(browser, options)).open(link);
  const numberOn = async (phone) => {
    await phone.getByRole('heading', { name: phoneWords.asking.title }).waitFor();
    return phone.getByText(/^\d{3} \d{3}$/).textContent();
  };

  const addressIn = (where, texts = words) => where.getByRole('textbox', { name: texts.address });

  test('it is off until somebody enters the address of a server, and then the steps are gone', async () => {
    const page = await open();
    await says(card(page), words.own.need);
    assert.equal(await card(page).getByRole('switch').count(), 0);
    await press(card(page), words.own.goOn);
    const field = addressIn(card(page));
    assert.ok(await field.evaluate((element) => element === document.activeElement), 'whoever has an address is at its field at once');
    for (const [typed, problem] of [
      ['', shell.codes.missing], ['http://notes.example.org', words.codes.not_https], ['https://notes.example.org/page#word', words.codes.no_address], ['https://notes.example.org/', words.own.noWord], ['notes.example.org', words.own.noWord],
    ]) {
      await field.fill(typed);
      await press(card(page), words.switchOn);
      await says(card(page), problem);
    }
    assert.deepEqual([(await stored()).isOn, (await stored()).relay], [false, '']);
    await field.fill(outside.server);
    await field.press('Enter');
    await says(card(page), words.states.works);
    await says(card(page), words.isOffHelp);
    assert.equal(await card(page).getByText(words.own.need).count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), words.title, 'the focus is not lost with the field');
    await says(card(page), words.none);
    await card(page).getByText(words.server, { exact: true }).click();
    await says(card(page), words.serverNow(new URL(outside.url).host));
    await says(card(page), words.seesText);
    assert.equal(await card(page).getByText(WORD).count(), 0, 'the word of the server is not shown');
    await card(page).getByRole('switch', { name: words.isOn }).click();
    await says(card(page), words.isOnHelp);
    assert.equal((await stored()).connection.state, 'off');
    assert.deepEqual(page.problems, []);
  });

  test('the name of the server fills in the command, and nothing else gets into it', async () => {
    const page = await open();
    const name = card(page).getByRole('textbox', { name: words.own.name });
    const command = card(page).locator('code');
    assert.equal(await command.count(), 0);
    for (const typed of ['notes', 'notes.example.org; reboot', '$(reboot).example.org', '192.0.2.1']) {
      await name.fill(typed);
      await name.blur();
      await says(card(page), words.own.noName);
      assert.equal(await command.count(), 0, typed);
    }
    await name.fill('https://Notes.Example.org/');
    const text = 'curl -fsSL https://raw.githubusercontent.com/fubl84/Mirrorial/main/relay/setup.sh | sudo bash -s -- notes.example.org';
    assert.equal(await command.textContent(), text);
    // A mirror has a plain http:// address, and there a page has no navigator.clipboard.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      document.addEventListener('copy', () => { window.copied = window.getSelection().toString(); });
    });
    await press(card(page), TEXTS.en.system.phone.copyIt(words.own.command));
    await says(card(page), TEXTS.en.system.phone.copied);
    assert.equal(await page.evaluate(() => window.copied), text);
    await name.fill('');
    await name.press('Control+v');
    assert.equal(await name.inputValue(), text, 'without a line end, which would start it at once');
    assert.deepEqual(page.problems, []);
  });

  test('switched off while the server is not there, the card says that something can be left at it', async () => {
    await switchOn();
    const page = await open();
    await says(card(page), words.states.works);
    const turn = () => card(page).getByRole('switch', { name: words.isOn }).click();
    await turn();
    await says(card(page), words.isOnHelp);
    assert.equal(await card(page).getByText(words.notForgotten).count(), 0);
    await turn();
    await says(card(page), words.states.works);
    outside.trouble.isGone = true;
    await turn();
    await says(card(page), words.notForgotten);
    delete outside.trouble.isGone;
    await turn();
    await says(card(page), words.states.works);
    assert.equal(await card(page).getByText(words.notForgotten).count(), 0);
  });

  test('it says so when the notes have no place on the mirror', async () => {
    await switchOn();
    const page = await open();
    const { place } = TEXTS.en.home.write;
    await says(card(page), place.title);
    await press(card(page), place.choose);
    await page.waitForURL(/#\/mirror/);
    await page.getByRole('button', { name: shell.save, exact: true }).click();
    await says(page, shell.saved);
    await page.evaluate(() => { window.location.hash = '#/system/outside'; });
    await says(card(page), words.none);
    assert.equal(await card(page).getByText(place.title).count(), 0);
  });

  test('a phone is added with the code and the number, writes, and is removed', async () => {
    await switchOn();
    const page = await open();
    const link = await showCode(page);
    const drawn = await sheet(page).getByRole('img', { name: words.code }).locator('path').getAttribute('d');
    assert.equal(drawn.split('z').length - 1, qrOf(link).flat().filter(Boolean).length, 'the picture is the link');
    const phone = await scan(link);
    const number = await numberOn(phone);
    await sheet(page).getByRole('heading', { name: words.wants('Ben') }).waitFor();
    await says(sheet(page), number);
    await press(sheet(page), words.yes);
    const row = card(page).getByRole('list', { name: words.phones }).getByRole('listitem');
    await says(row, 'Android phone, no note yet');

    await phone.getByRole('textbox', { name: phoneWords.note.label }).fill('Bin gleich da');
    await press(phone, phoneWords.send);
    await row.getByText(/^Android phone, last note: Today, \d\d:\d\d$/).waitFor();
    await phone.getByRole('heading', { name: phoneWords.states.home.title() }).waitFor();

    await press(row, words.removeIt('Ben', 'Android phone'));
    await says(sheet(page), words.removing('Ben', 'Android phone').text);
    await press(sheet(page), words.remove);
    await says(card(page), words.none);
    await phone.reload();
    await phone.getByRole('heading', { name: phoneWords.unknown.gone.title }).waitFor();
    assert.deepEqual([page.problems, phone.problems], [[], []]);
  });

  test('"No" lets nobody in, and closing the code makes it worthless', async () => {
    await switchOn();
    const page = await open();
    const phone = await scan(await showCode(page));
    await numberOn(phone);
    await press(sheet(page), words.no);
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual([(await stored()).phones, (await stored()).pairing], [[], null]);

    const link = await showCode(page);
    await press(sheet(page), shell.cancel);
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.waitForTimeout(300);
    const late = await scan(link);
    await late.getByRole('heading', { name: phoneWords.unknown.code.title }).waitFor();
  });

  test('somebody else gets a name, and the page says what is missing', async () => {
    await switchOn();
    const page = await open();
    await press(card(page), `${shell.add}: ${words.add}`);
    await press(sheet(page), words.showCode);
    await says(sheet(page), words.choosePerson);
    await sheet(page).getByRole('radio', { name: words.other, exact: true }).click();
    await press(sheet(page), words.showCode);
    await says(sheet(page), shell.codes.missing);
    await sheet(page).getByRole('textbox', { name: words.name }).fill('Oma Rosi');
    await press(sheet(page), words.showCode);
    await says(sheet(page), words.codeMissing);
    await sheet(page).locator('[data-code]').fill('wrong-code-of-somebody');
    await press(sheet(page), words.showCode);
    await says(sheet(page), shell.code.wrongToken);
    assert.equal((await stored()).pairing, null);
    await sheet(page).locator('[data-code]').fill(mirror.ownToken);
    await press(sheet(page), words.showCode);
    await sheet(page).getByRole('img', { name: words.code }).waitFor();
    await sheet(page).getByText(words.sendLink).click();
    const phone = await scan(await sheet(page).getByRole('textbox', { name: words.link }).inputValue());
    await numberOn(phone);
    await press(sheet(page), words.yes);
    await card(page).getByRole('listitem').getByText('Oma Rosi').waitFor();
  });

  test('a page that was closed meanwhile still shows that a phone is asking', async () => {
    await switchOn();
    const page = await open();
    const phone = await scan(await showCode(page));
    const number = await numberOn(phone);
    await page.close();
    const again = await open();
    await press(card(again), words.compareButton);
    await says(sheet(again), number);
    await press(sheet(again), words.yes);
    await phone.getByRole('textbox', { name: phoneWords.note.label }).waitFor();
  });

  test('a code that is over', async () => {
    await switchOn();
    const page = await open();
    await showCode(page);
    await mirror.ask('DELETE', '/api/phones/pairing'); // as after ten minutes
    await says(sheet(page), words.isOver);
    await press(sheet(page), words.newCode);
    await sheet(page).getByRole('radio', { name: 'Ben', exact: true }).waitFor();
  });

  test('the server does not answer, or does not take this mirror', async () => {
    await mirror.ask('PUT', '/api/phones', { server: 'http://127.0.0.1:9/#a-word-only-for-tests' });
    await mirror.ask('PUT', '/api/phones', { isOn: true });
    const page = await open();
    await says(card(page), words.states.silent);
    await press(card(page), `${shell.add}: ${words.add}`);
    await sheet(page).getByRole('radio', { name: 'Ben', exact: true }).click();
    await sheet(page).locator('[data-code]').fill(mirror.ownToken);
    await press(sheet(page), words.showCode);
    await says(sheet(page), words.codes.relay_silent, { timeout: 20_000 });
    await press(sheet(page), shell.cancel);

    await card(page).getByText(words.server, { exact: true }).click();
    await press(card(page), words.useOther);
    await sheet(page).getByRole('textbox', { name: words.address }).fill(`${outside.url}/#another-word-than-that`);
    await press(sheet(page), words.take);
    await says(card(page), words.states.refused);
    assert.equal(await card(page).getByRole('button', { name: `${shell.add}: ${words.add}` }).count(), 0);
    await press(card(page), words.useOther);
    await sheet(page).getByRole('textbox', { name: words.address }).fill(outside.server);
    await press(sheet(page), words.take);
    await says(card(page), words.states.works);
  });

  test('a new address: every phone has to come again', async () => {
    await switchOn();
    const page = await open();
    const phone = await scan(await showCode(page));
    await numberOn(phone);
    await press(sheet(page), words.yes);
    await phone.getByRole('textbox', { name: phoneWords.note.label }).waitFor();
    await card(page).getByText(words.server, { exact: true }).click();
    await press(card(page), words.newAddress.make);
    await press(sheet(page), words.newAddress.ask.button);
    await says(card(page), words.none);
    await phone.reload();
    await phone.getByRole('heading', { name: phoneWords.unknown.gone.title }).waitFor();
  });

  for (const language of ['en', 'de']) {
    for (const size of ['computer', 'phone']) {
      test(`all of it can be read and used, ${language}, ${size}`, async () => {
        const texts = TEXTS[language].system.outside;
        const check = (page, where) => checkRules(page, `${where}, ${language}, ${size}`);
        const page = await open({ language, size, reducedMotion: 'reduce' });
        await says(card(page, texts), texts.own.need);
        await check(page, 'off');
        await card(page, texts).getByRole('textbox', { name: texts.own.name }).fill('zettel-der-familie-muster.example.org');
        await card(page, texts).locator('code').waitFor();
        await check(page, 'command');
        if (size === 'computer') await checkFocus(page, `off, ${language}`);
        else {
          await page.setViewportSize({ width: 320, height: 640 });
          await checkWidth(page, `off and small, ${language}`);
          await page.setViewportSize(SIZES.phone);
        }
        await addressIn(card(page, texts), texts).fill(outside.server);
        await press(card(page, texts), texts.switchOn);
        await says(card(page, texts), texts.states.works);
        await press(card(page, texts), `${TEXTS[language].shell.add}: ${texts.add}`);
        await sheet(page).getByRole('radio', { name: texts.other, exact: true }).click();
        await check(page, 'who');
        await press(sheet(page), TEXTS[language].shell.cancel);
        const link = await showCode(page, texts);
        await check(page, 'code');
        const phone = await scan(link, { language });
        await phone.getByRole('heading', { name: PHONE_TEXTS[language].asking.title }).waitFor();
        await sheet(page).getByRole('heading', { name: texts.wants('Ben') }).waitFor();
        await check(page, 'number');
        await press(sheet(page), texts.yes);
        await card(page, texts).getByRole('listitem').waitFor();
        await card(page, texts).getByText(texts.server, { exact: true }).click();
        await check(page, 'list');
        await press(card(page, texts), texts.useOther);
        await sheet(page).getByText(texts.own.title, { exact: true }).click();
        await sheet(page).getByRole('textbox', { name: texts.own.name }).waitFor();
        await check(page, 'other server');
        await press(sheet(page), TEXTS[language].shell.cancel);
        if (size === 'computer') await checkFocus(page, `list, ${language}`);
        await press(card(page, texts), texts.removeIt('Ben', texts.devices.android));
        await check(page, 'remove');
        await press(sheet(page), TEXTS[language].shell.cancel);
        await page.setViewportSize({ width: 320, height: 640 });
        await checkWidth(page, `small, ${language}`);
      });
    }
  }
});
