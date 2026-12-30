import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, mock, test } from 'node:test';
import { setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { partOf, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// Writing on the mirror, with the backend itself: from the first letter on Home to the note in the live picture and its end. How the
// display draws a note is in display_app/test/notes_module_test.dart.

const { en, de } = TEXTS;
const words = en.home.write;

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
const start = async (context) => {
  mirror = await startMirror({ folder: site.folder });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
};
beforeEach(start);

// A mirror with a place for the notes, and with room for it.
const hangTile = (more = (tree) => tree) => mirror.edit((tree) => {
  const { places } = tree.layouts.portrait;
  const brief = places.find(({ id }) => id === 'brief_1');
  return more({
    ...tree,
    modules: { ...tree.modules, notes_1: partOf('notes', {}) },
    layouts: { ...tree.layouts, portrait: { ...tree.layouts.portrait, places: [...places.filter(({ id }) => id !== 'brief_1'), { ...brief, id: 'notes_1' }] } },
    festive: { ...tree.festive, christmas: { ...tree.festive.christmas, enabled: false } }, // the trees and the lights are something else to look at
  });
});
const withAnimations = (tree) => setAt(tree, '/festive/animations', true);

const open = ({ withPicture = false, ...options } = {}) => openPage(withPicture ? browser : withoutPicture(browser), mirror, { address: 'home', ...options });
const card = (page, texts = words) => page.getByRole('region', { name: texts.title, exact: true });
const field = (page) => card(page).getByRole('textbox', { name: words.label });
const button = (where, name) => where.getByRole('button', { name, exact: true });
const choose = (page, name) => card(page).getByRole('radio', { name, exact: true }).click();
const list = (page, name = words.now) => card(page).getByRole('list', { name });
const said = (page, text) => page.locator('p.sr-only[role=status]').filter({ hasText: text }).first().waitFor({ state: 'attached' });
const seen = (locator) => locator.first().waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
const stored = () => mirror.inFile('notes').notes;
const onGlass = async () => JSON.parse((await mirror.ask('GET', '/api/display/notes')).text).notes;
const cursor = (page) => field(page).evaluate(({ selectionStart, selectionEnd }) => [selectionStart, selectionEnd]);
const send = async (page, text) => {
  await field(page).fill(text);
  await button(card(page), words.send).click();
};

test('a note is on the mirror at once, without a save, and it is gone at once when somebody takes it away', async () => {
  await hangTile();
  const [states, saves] = [(await mirror.states()).length, () => mirror.requests.filter(({ method }) => method === 'PUT').length];
  const page = await open();
  await choose(page, 'Lena');
  await choose(page, words.lasts.half_hour);
  await field(page).pressSequentially('Home in 20 minutes ');
  await button(card(page), words.addSign(words.signs['♥'])).click();
  assert.deepEqual(await cursor(page), [20, 20], 'writing goes on behind the sign');
  await seen(card(page).getByText(words.count(20, 140)));
  await button(card(page), words.send).click();

  const row = list(page).getByRole('listitem').filter({ hasText: 'Home in 20 minutes ♥' });
  await seen(row);
  await said(page, 'Your note is on the mirror until');
  assert.equal(await field(page).inputValue(), '', 'there is room for the next one');
  const [{ id, ...note }] = stored();
  assert.match(id, /^note_[0-9a-f]{12}$/);
  assert.equal(Date.parse(note.until) - Date.parse(note.sent), 30 * 60_000);
  assert.deepEqual([note.text, note.from.name, note.lasts, note.writesItself, note.source], ['Home in 20 minutes ♥', 'Leni', 'half_hour', false, 'home']);
  await seen(row.getByText(`Leni, ${en.format.clock(note.sent)}. Until ${en.format.clock(note.until)}.`));
  assert.deepEqual((await onGlass()).map(({ text, name, color }) => [text, name, color]), [['Home in 20 minutes ♥', 'Leni', '#f79cc6']]);

  await button(row, words.takeAwayIt('Home in 20 minutes ♥')).click();
  await gone(row);
  await said(page, words.isAway);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), words.title, 'the button is gone, and the next Tab begins at the card');
  assert.deepEqual([stored(), await onGlass()], [[], []]);

  // It is no setting: nothing is saved, nothing can be undone, and no earlier state knows it.
  await seen(page.getByText(en.shell.saved, { exact: true }));
  assert.equal(await page.getByRole('region', { name: en.shell.bar.label }).count(), 0);
  assert.deepEqual([(await mirror.states()).length, saves()], [states, 0]);
  assert.deepEqual(page.problems, []);
});

test('with the keyboard alone', async () => {
  await hangTile(withAnimations);
  const page = await open();
  await field(page).focus();
  await page.keyboard.type('Pizza is in the oven');
  await page.keyboard.press('Enter');
  assert.equal(await field(page).inputValue(), 'Pizza is in the oven', 'Enter neither sends half a note nor makes a second line');
  assert.equal((await onGlass()).length, 0);
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await said(page, words.signs['☺']);
  assert.equal(await field(page).inputValue(), '☺Pizza is in the oven', 'where the cursor stood');
  const next = async (times = 1) => { for (let count = 0; count < times; count += 1) await page.keyboard.press('Tab'); };
  await next(4); // the other signs, then who it is from
  await page.keyboard.press('ArrowLeft'); // from "Without a name" to the last one of the family
  await page.keyboard.press('ArrowLeft');
  await next();
  await page.keyboard.press('ArrowRight');
  await seen(card(page).getByText(words.until({ time: '', isMidnight: true })));
  await next();
  await page.keyboard.press('Space'); // it does not write itself
  await next();
  await page.keyboard.press('Enter');
  await seen(list(page));
  const [note] = stored();
  assert.deepEqual([note.text, note.from.name, note.lasts, note.writesItself], ['☺Pizza is in the oven', 'Mia', 'today', false]);
});

test('what a phone or a clipboard brings becomes what the handwriting has, and never too long', async () => {
  const page = await open();
  await field(page).fill('Hallo ihr\nLieben');
  assert.equal(await field(page).inputValue(), 'Hallo ihr Lieben');
  await field(page).evaluate((element) => element.setSelectionRange(5, 5));
  await page.keyboard.insertText('❤️🎉');
  assert.deepEqual([await field(page).inputValue(), await cursor(page)], ['Hallo♥ ihr Lieben', [6, 6]]);
  await field(page).fill('');
  await page.keyboard.insertText('ä'.repeat(300));
  await seen(card(page).getByText(words.count(140, 140)));
  await button(card(page), words.addSign(words.signs['★'])).click({ force: true });
  assert.equal(await field(page).inputValue(), 'ä'.repeat(140));
});

test('without a word nothing is sent, and it says why', async () => {
  const page = await open();
  await button(card(page), words.send).click();
  await seen(card(page).getByRole('alert').getByText(words.empty));
  assert.ok(await field(page).evaluate((element) => element === document.activeElement));
  assert.equal(mirror.requests.filter(({ method, path }) => method === 'POST' && path === '/notes').length, 0);
  await send(page, 'Hallo');
  await seen(list(page, words.waiting));
  assert.equal(await card(page).getByRole('alert').count(), 0);
});

test('when the mirror does not answer, the words stay, and a second try makes no second note', async () => {
  await hangTile();
  const page = await open();
  mirror.trouble.isDown = true;
  await send(page, 'Hallo');
  await seen(card(page).getByRole('alert').getByText(words.staysHere));
  assert.equal(await field(page).inputValue(), 'Hallo');
  await page.evaluate(() => { window.location.hash = '#/system'; });
  await page.waitForFunction(() => !document.querySelector('textarea'));
  await page.evaluate(() => { window.location.hash = '#/home'; });
  assert.equal(await field(page).inputValue(), 'Hallo', 'also when somebody looks at another page');

  // The mirror takes it, and only its answer gets lost. A browser asks again by itself, on every
  // connection that it has open.
  mirror.trouble.isDown = false;
  mirror.trouble.losesAnswers = 20;
  mirror.answers['GET /notes'] = () => [500, { error: 'no' }];
  await button(card(page), words.send).click();
  await seen(card(page).getByRole('alert'));
  assert.equal(stored().length, 1);
  mirror.trouble.losesAnswers = 0;
  await button(card(page), en.shell.tryAgain).click();
  await seen(list(page));
  assert.deepEqual([stored().length, await field(page).inputValue(), await card(page).getByRole('alert').count()], [1, '', 0]);

  // Without a second try the page finds out by itself that the note is there.
  delete mirror.answers['GET /notes'];
  mirror.trouble.losesAnswers = 20;
  await send(page, 'Noch einer');
  await seen(list(page).getByText('Noch einer'));
  await gone(card(page).getByRole('alert'));
  assert.deepEqual([stored().length, await field(page).inputValue()], [2, '']);

  mirror.trouble.losesAnswers = 0;
  // The same words later are another note, with a time of its own.
  await send(page, 'Hallo');
  await seen(list(page).getByRole('listitem').nth(2));
  assert.equal(stored().length, 3);
});

test('what is full, and who has moved out in the meantime, is said in words', async () => {
  const page = await open();
  const refuse = (status, body) => { mirror.answers['POST /notes'] = () => [status, body]; };
  refuse(409, { error: 'full', code: 'too_many_notes', most: 20 });
  await send(page, 'Hallo');
  await seen(card(page).getByText(`${words.codes.too_many_notes} ${words.staysHere}`));
  refuse(400, { error: 'gone', code: 'no_such_person' });
  await button(card(page), en.shell.tryAgain).click();
  await seen(card(page).getByText(`${words.codes.no_such_person} ${words.staysHere}`));
});

test('this device remembers who writes, and forgets somebody who has moved out', async () => {
  const page = await open();
  await choose(page, 'Mia');
  await page.reload();
  await seen(card(page).getByRole('radio', { name: 'Mia', checked: true }));
  await mirror.edit((tree) => ({ ...tree, household: { ...tree.household, members: tree.household.members.filter(({ name }) => name !== 'Mia') } }));
  await page.reload();
  await seen(card(page).getByRole('radio', { name: words.nobody, checked: true }));
  await send(page, 'Hallo');
  await seen(list(page, words.waiting));
  assert.equal(stored()[0].from, null);
});

test('a name that may not be on the mirror is not on the note, and the card says why', async () => {
  await hangTile();
  await mirror.edit((tree) => ({ ...tree, household: { ...tree.household, members: tree.household.members.map((member) => (member.name === 'Mia' ? { ...member, shareInBrief: false } : member)) } }));
  const page = await open();
  await choose(page, 'Ben');
  assert.equal(await card(page).getByText(words.noName('Ben')).count(), 0);
  await choose(page, 'Mia');
  await seen(card(page).getByText(words.noName('Mia')));
  await send(page, 'Hallo');
  await seen(list(page).getByText('Hallo'));
  assert.deepEqual([stored()[0].from.id, stored()[0].from.name], ['member_3', '']);
});

test('a note writes itself only while the animations are on, and the card says so', async () => {
  await hangTile();
  const page = await open();
  await seen(card(page).getByText(words.still));
  assert.equal(await card(page).getByRole('switch').count(), 0, 'no switch that does nothing');
  await send(page, 'Ohne');
  await seen(list(page).getByText('Ohne'));
  await button(card(page), words.animations).click();
  await page.waitForFunction(() => window.location.hash === '#/mirror/celebrations' && document.activeElement.getAttribute('role') === 'switch');
  await page.keyboard.press('Space');
  await button(page.getByRole('region', { name: en.shell.bar.label }), en.shell.save).click();
  await seen(page.getByText(en.shell.bar.saved));

  await page.evaluate(() => { window.location.hash = '#/home'; });
  const toggle = card(page).getByRole('switch', { name: words.writesItself });
  assert.equal(await toggle.isChecked(), true);
  await send(page, 'Mit');
  await seen(list(page).getByText('Mit', { exact: true }));
  await toggle.click();
  await send(page, 'Wieder ohne');
  await seen(list(page).getByText('Wieder ohne'));
  assert.deepEqual((await onGlass()).map(({ text, writesItself }) => [text, writesItself]), [['Wieder ohne', false], ['Mit', true], ['Ohne', false]]);
});

describe('a mirror without a place for the notes', () => {
  test('the note is kept, the place is offered, and nothing changes before somebody saves', async () => {
    const places = async () => (await mirror.tree()).layouts.portrait.places;
    const before = await places();
    const page = await open();
    await seen(card(page).getByText(words.place.title));
    await send(page, 'Hallo');
    await said(page, words.waits);
    await seen(list(page, words.waiting).getByText('Hallo'));
    assert.equal(await card(page).getByText(words.now, { exact: true }).count(), 0, 'it is not said to be on the mirror');

    await seen(card(page).getByText(words.place.closer));
    await button(card(page), words.place.choose).click();
    await page.waitForFunction(() => /^#\/mirror\/notes_/.test(window.location.hash));
    await seen(page.getByRole('heading', { name: en.modules.types.notes, exact: true }));
    assert.deepEqual(await places(), before);
    await page.getByRole('link', { name: en.modules.notes.open }).click();
    await seen(card(page).getByText(words.place.isChosen));
    assert.deepEqual(await places(), before);

    await button(page.getByRole('region', { name: en.shell.bar.label }), en.shell.save).click();
    await seen(list(page).getByText('Hallo'));
    assert.equal(await card(page).getByText(words.place.isChosen).count(), 0);
    assert.equal((await places()).length, before.length + 1);
  });

  test('one step of Undo takes the place away again', async () => {
    const page = await open();
    await button(card(page), words.place.choose).click();
    await button(page.getByRole('main'), en.shell.undo).click();
    await seen(page.getByText(en.shell.saved, { exact: true }));
  });
});

describe('a mirror that does not know the time yet', () => {
  test('takes the note, and its time begins later', async (context) => {
    const folder = mkdtempSync(join(tmpdir(), 'mirrorial-time-'));
    process.env.MIRRORIAL_TIMESYNC_DIR = folder;
    context.after(() => {
      delete process.env.MIRRORIAL_TIMESYNC_DIR;
      rmSync(folder, { recursive: true });
    });
    await mirror.close();
    await start(context);
    await hangTile();
    const page = await open();
    await seen(card(page).getByText(words.noTime));
    await choose(page, 'Ben');
    await send(page, 'Hallo');
    await seen(list(page).getByText('Benni.', { exact: true }));
    assert.deepEqual((await onGlass()).map(({ text }) => text), ['Hallo'], 'and it is on the mirror already');

    writeFileSync(join(folder, 'synchronized'), '');
    await page.reload();
    await seen(list(page).getByText(/^Benni, \d\d:\d\d\. Until /));
  });
});

const PICTURE = new URL('../../dist/preview/', import.meta.url);
const hasPicture = existsSync(PICTURE) && readdirSync(PICTURE).length > 0;
const options = { skip: !hasPicture && !process.env.MIRRORIAL_NEEDS_PICTURE && 'build the picture first: scripts/build_preview.sh', timeout: 90_000 };

// How many points of the live picture have the colour of the handwriting and of the name, in the place of the notes.
const writtenIn = async (page) => {
  const shot = (await page.getByRole('img', { name: en.picture.label }).screenshot()).toString('base64');
  const { x, y, w, h } = (await mirror.tree()).layouts.portrait.places.find(({ id }) => id === 'notes_1');
  return page.evaluate(async ([data, part]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(part.x * image.width, part.y * image.height, part.w * image.width, part.h * image.height).data;
    const near = (color) => { let count = 0; for (let at = 0; at < pixels.length; at += 4) count += color.every((value, index) => Math.abs(pixels[at + index] - value) < 30); return count; };
    return { letters: near([255, 247, 237]), lena: near([247, 156, 198]) };
  }, [shot, { x: x / 24, y: y / 48, w: w / 24, h: h / 48 }]);
};
const comes = async (page, isRight, what) => {
  let last;
  for (let tries = 0; tries < 60; tries += 1) {
    last = await writtenIn(page);
    if (isRight(last)) return;
    await page.waitForTimeout(250);
  }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const isEmpty = ({ letters, lena }) => letters === 0 && lena === 0;

test('from writing to the live picture, and to its end', options, async (t) => {
  // The mirror runs in this process, and here its clock can be put forward.
  await mirror.close();
  t.after(() => mock.timers.reset());
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await start(t);
  await hangTile(withAnimations);
  const page = await open({ withPicture: true });
  await page.clock.install();
  await page.reload();
  page.problems.length = 0; // Safari calls it an error when a picture that is still loading is thrown away
  await page.waitForFunction(() => document.querySelector('iframe') && !document.querySelector('[role="img"] + .bg-black'), null, { timeout: 60_000 });
  await comes(page, isEmpty, 'without a note nothing is there');
  await choose(page, 'Lena');
  await choose(page, words.lasts.tomorrow);
  await send(page, 'Home in 20 minutes ♥');
  await comes(page, ({ letters, lena }) => letters > 100 && lena > 50, 'the note is in the picture');
  assert.equal(stored()[0].isShown, false, 'only the wall says that a note was seen, so it still writes itself there');

  await button(card(page), words.takeAwayIt('Home in 20 minutes ♥')).click();
  await comes(page, isEmpty, 'it is gone');

  // One that is over goes by itself.
  await choose(page, words.lasts.half_hour);
  await send(page, 'Bald vorbei');
  await comes(page, ({ letters }) => letters > 100, 'the next one is there');
  mock.timers.setTime(Date.now() + 31 * 60_000);
  await page.clock.fastForward(31 * 60_000);
  await comes(page, isEmpty, 'its time is over');
  await gone(list(page));
  assert.deepEqual(stored(), []);
  assert.deepEqual(page.problems, []);
});

describe('the rules', () => {
  for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de'], [{ width: 820, height: 1180 }, 'de']]) {
    test(`${size.width ?? size}, ${language}`, async () => {
      const texts = TEXTS[language].home.write;
      const page = await open({ size, language, hasTouch: size !== 'computer' });
      const box = card(page, texts);
      const [sender, note] = [box.getByRole('button', { name: texts.send, exact: true }), box.getByRole('textbox')];
      assert.equal(await sender.isVisible(), size !== 'phone', 'on a phone it is one field until somebody taps it');
      await note.focus();
      await seen(sender);
      await box.getByRole('radio', { name: 'Lena', exact: true }).click();
      await note.fill('Das Geburtstagspaket für Oma liegt bei den Nachbarn. Bitte vor sieben abholen, danach sind sie im Theater. Und die Katze hat Hunger! ☺');
      await checkRules(page, `without a place, ${language}`);
      await checkFocus(page, `without a place, ${language}`);
      await sender.click();
      await seen(box.getByRole('list', { name: texts.waiting }));
      await checkRules(page, `with a note, ${language}`);
      await hangTile(withAnimations);
      await page.reload();
      await seen(box.getByRole('list', { name: texts.now }));
      await note.focus();
      await seen(box.getByRole('switch'));
      await sender.click();
      await seen(box.getByRole('alert'));
      await checkRules(page, `with a place and nothing written, ${language}`);
    });
  }

  test('nothing is cut at any width, also with large text', async () => {
    for (const [width, scale] of [[320, 100], [390, 100], [768, 100], [1024, 100], [1280, 100], [390, 200], [768, 200], [1280, 200]]) {
      const page = await open({ size: { width, height: 900 }, language: 'de' });
      const box = card(page, de.home.write);
      await box.getByRole('textbox').focus();
      await box.getByRole('radio', { name: 'Lena', exact: true }).click();
      await box.getByRole('textbox').fill('Donaudampfschifffahrtsgesellschaftskapitänsmütze ist wieder da ♥');
      await box.getByRole('button', { name: de.home.write.send, exact: true }).click();
      await seen(box.getByRole('list'));
      await box.getByRole('textbox').focus();
      await box.getByRole('textbox').fill('Donaudampfschifffahrtsgesellschaftskapitänsmütze ist wieder da ♥');
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      await checkWidth(page, `a note, ${width} px, ${scale} %`);
      // What is typed lies over what is seen: a line that breaks somewhere else would put the cursor into the wrong word.
      const [typed, drawn] = await box.getByRole('textbox').evaluate((element) => [element.scrollHeight, element.clientHeight]);
      assert.ok(typed <= drawn, `${width} px, ${scale} %: the text needs ${typed} px and has ${drawn} px`);
      await page.context().close();
    }
  });

  test('nothing moves for somebody who does not want it', async () => {
    const page = await open({ reducedMotion: 'reduce', size: SIZES.phone });
    await field(page).focus();
    await seen(button(card(page), words.send));
    await checkCalm(page, 'writing');
  });
});
