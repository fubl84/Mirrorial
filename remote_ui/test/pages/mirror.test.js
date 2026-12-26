import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import process from 'node:process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTargets, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// The Mirror page in a real browser: moving parts with the mouse, a finger, the keyboard and the buttons, undo and redo, the
// ready-made layouts and the celebrations. How the places are worked out is in test/layout.test.js. Without `withPicture` the
// boxes stand in the place of the live picture, as on a mirror that has none.

const PICTURE = new URL('../../dist/preview/', import.meta.url);
const hasPicture = existsSync(PICTURE) && readdirSync(PICTURE).length > 0;
const pictureOptions = { skip: !hasPicture && !process.env.MIRRORIAL_NEEDS_PICTURE && 'build the picture first: scripts/build_preview.sh', timeout: 90_000 };

const { en, de } = TEXTS;
const words = en.mirror;
const TABLET = { width: 820, height: 1180 };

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
beforeEach(async (t) => {
  mirror = await startMirror({ folder: site.folder });
  t.after(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()));
    await mirror.close();
  });
});
const open = async ({ withPicture = false, ...options } = {}) => {
  const page = await openPage(withPicture ? browser : withoutPicture(browser), mirror, { address: 'mirror', ...options });
  await page.locator('[data-parts]').or(page.locator('h1')).first().waitFor();
  return page;
};

const part = (page, id) => page.locator(`[data-part="${id}"]`);
const inList = (page, id) => page.locator(`[data-row="${id}"]`);
const panel = (page) => page.locator('[data-panel]');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const inPanel = (page, name) => panel(page).getByRole('button', { name, exact: true });
const bar = (page, language = 'en') => page.getByRole('region', { name: TEXTS[language].shell.bar.label });
const save = async (page) => {
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await bar(page).getByText(en.shell.bar.saved).waitFor();
};
const says = (page, text) => page.waitForFunction((wanted) => [...document.querySelectorAll('[role=status]')].some((element) => element.textContent.includes(wanted)), text);
const nextFrame = (page) => page.evaluate(() => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); }));
const focused = (page) => page.evaluate(() => document.activeElement.outerHTML);
const places = async (side = 'portrait') => Object.fromEntries((await mirror.tree()).layouts[side].places.map(({ id, x, y, w, h }) => [id, [x, y, w, h]]));
// The places as the page has them, read from the words of the parts: "Weather, column 13, row 1, 12 wide, 12 high".
const shown = (page) => page.locator('[data-part]').evaluateAll((all) => Object.fromEntries(all.map((element) => {
  const [column, row, w, h] = element.getAttribute('aria-label').match(/\d+/g).slice(-4).map(Number);
  return [element.dataset.part, [column - 1, row - 1, w, h]];
})));
const middleOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};
const dragWithMouse = async (page, from, to, { letsGo = true } = {}) => {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  if (letsGo) await page.mouse.up();
};
// WebKit has no way to send real touches from outside, so there the events of a finger are made in the page.
const dragWithFinger = async (page, id, from, to) => {
  if (browser.browserType().name() === 'chromium') {
    const devtools = await page.context().newCDPSession(page);
    const touch = (type, [x, y]) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', from);
    for (let step = 1; step <= 8; step += 1) await touch('touchMove', from.map((start, axis) => start + ((to[axis] - start) * step) / 8));
    await touch('touchEnd', to);
    return;
  }
  await part(page, id).evaluate((element, [[x0, y0], [x1, y1]]) => {
    const send = (type, x, y) => element.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    send('pointerdown', x0, y0);
    for (let step = 1; step <= 8; step += 1) send('pointermove', x0 + ((x1 - x0) * step) / 8, y0 + ((y1 - y0) * step) / 8);
    send('pointerup', x1, y1);
  }, [from, to]);
};

const AT_START = { clock_1: [0, 0, 12, 9], weather_1: [12, 0, 12, 12], ha_1: [0, 9, 12, 10], travel_1: [12, 12, 12, 7], brief_1: [0, 19, 24, 12], calendar_1: [0, 31, 24, 17] };
const SWAPPED = { ...AT_START, weather_1: [0, 9, 12, 10], ha_1: [12, 0, 12, 12] };

// ---- Moving ----
test('a part that is dragged into the middle of another one changes places with it, and Undo and Save know it as one step', async () => {
  const page = await open();
  assert.deepEqual(await shown(page), AT_START);
  await dragWithMouse(page, await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'ha_1')), { letsGo: false });
  await page.getByText(words.swapWith('Smart Home')).waitFor();
  assert.equal(await part(page, 'weather_1').evaluate((element) => getComputedStyle(element).outlineStyle), 'none', 'the place it comes from has no ring of the keyboard');
  assert.deepEqual(await shown(page), AT_START, 'nothing changes before the part is let go');
  await page.mouse.up();
  await says(page, words.swapped('Weather', 'Smart Home'));
  assert.match(await focused(page), /data-part="weather_1"/, 'the arrow keys go on from here, in Safari too');
  assert.deepEqual(await shown(page), SWAPPED);
  await panel(page).getByRole('heading', { name: 'Weather' }).waitFor();

  await button(page, en.shell.undo).click();
  assert.deepEqual(await shown(page), AT_START);
  assert.equal(await bar(page).count(), 0);
  await button(page, words.redo).click();
  await save(page);
  assert.deepEqual(await places(), SWAPPED);
  assert.equal(await button(page, en.shell.undo).first().getAttribute('aria-disabled'), 'true', 'after a save the undo of the bar takes over');
  assert.deepEqual(page.problems, []);
});

test('Undo or another device during a drag: what they did stays, and the drag counts for nothing', async () => {
  const page = await open();
  const hold = async () => dragWithMouse(page, await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'travel_1')), { letsGo: false });
  const swap = page.getByText(words.swapWith('Routes'));
  await part(page, 'clock_1').focus();
  await page.keyboard.press('ArrowDown');
  await hold();
  await swap.waitFor();
  await page.keyboard.press('Control+z');
  await swap.waitFor({ state: 'hidden' });
  await page.mouse.up();
  assert.deepEqual(await shown(page), AT_START);

  const { travel_1: _, ...withoutWays } = AT_START;
  await hold();
  await swap.waitFor();
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/travel_1', undefined));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await part(page, 'travel_1').waitFor({ state: 'detached' });
  await page.mouse.move(700, 500);
  await page.mouse.up();
  assert.deepEqual(await shown(page), withoutWays);

  // The same while an edge is pulled, and a part comes.
  await part(page, 'weather_1').click();
  const [x, y] = await middleOf(page.locator('[data-handle="s"] > span'));
  await dragWithMouse(page, [x, y], [x, y + 60], { letsGo: false });
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/travel_1', { id: 'travel_1', x: 12, y: 12, w: 12, h: 7, align: 'stretch' }));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await part(page, 'travel_1').waitFor();
  await page.mouse.up();
  assert.deepEqual(await shown(page), AT_START);
  assert.equal(await bar(page).count(), 0);
  assert.deepEqual(page.problems, []);
});

test('A7: finger, mouse, keyboard and buttons do the same', async () => {
  const ways = {
    'a finger, after a tap': async (page) => {
      await part(page, 'weather_1').tap();
      await dragWithFinger(page, 'weather_1', await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'ha_1')));
    },
    mouse: async (page) => dragWithMouse(page, await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'ha_1'))),
    'the button Swap and a tap on the picture': async (page) => {
      await inList(page, 'weather_1').click();
      await inPanel(page, words.tools.swap).click();
      await part(page, 'ha_1').click();
    },
    'the button Swap and the list in it': async (page) => {
      await inList(page, 'weather_1').click();
      await inPanel(page, words.tools.swap).click();
      await inPanel(page, words.swapWith('Smart Home')).click();
    },
  };
  for (const [name, go] of Object.entries(ways)) {
    for (const size of name === 'mouse' ? ['computer'] : ['phone', TABLET]) {
      const page = await open({ size, hasTouch: name !== 'mouse' });
      await go(page);
      await says(page, words.swapped('Weather', 'Smart Home'));
      assert.deepEqual(await shown(page), SWAPPED, `${name}, ${JSON.stringify(size)}`);
      await page.context().close();
    }
  }
});

test('a thumb that scrolls over the picture of a phone moves nothing', async () => {
  const page = await open({ size: 'phone' });
  const from = await middleOf(part(page, 'calendar_1'));
  await dragWithFinger(page, 'calendar_1', from, [from[0], from[1] - 250]);
  assert.deepEqual(await shown(page), AT_START);
  assert.equal(await bar(page).count(), 0);
  if (browser.browserType().name() === 'chromium') assert.ok(await page.evaluate(() => window.scrollY) > 100, 'the page scrolls');
});

test('what happens with a part that is dragged stands on the picture, also on a phone', async () => {
  const page = await open({ size: 'phone', language: 'de' });
  for (const [id, over, name] of [['weather_1', 'brief_1', 'Tagesüberblick'], ['clock_1', 'brief_1', 'Tagesüberblick'], ['ha_1', 'travel_1', 'Wege']]) {
    await dragWithMouse(page, await middleOf(part(page, id)), await middleOf(part(page, over)), { letsGo: false });
    const label = await page.locator('p:not(.sr-only)', { hasText: de.mirror.swapWith(name) }).boundingBox();
    assert.ok(label.x >= 0 && label.x + label.width <= SIZES.phone.width, `${id}: from ${label.x} to ${label.x + label.width}`);
    await page.keyboard.press('Escape');
    await page.mouse.up();
  }
});

test('A7: the arrow keys, the arrows of Move and the numbers do the same', async () => {
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/travel_1', undefined));
  const to = { x: 12, y: 13, w: 12, h: 6 };
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/weather_1', { id: 'weather_1', x: 12, y: 0, w: 12, h: 6, align: 'stretch' }));
  const ways = {
    keys: async (page) => {
      await part(page, 'weather_1').focus();
      for (const key of ['Alt+ArrowDown', 'Alt+ArrowDown', 'Alt+ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
    },
    buttons: async (page) => {
      await inList(page, 'weather_1').click();
      await inPanel(page, words.tools.move).click();
      for (let count = 0; count < 13; count += 1) await inPanel(page, words.arrows.down).click();
    },
    numbers: async (page) => {
      await inList(page, 'weather_1').click();
      await panel(page).getByLabel(words.cells.y, { exact: true }).fill('14');
      await page.keyboard.press('Enter');
    },
    mouse: async (page) => {
      const [[x, y], { height }] = [await middleOf(part(page, 'weather_1')), await part(page, 'brief_1').boundingBox()];
      await dragWithMouse(page, [x, y], [x, y + (height / 12) * 13]);
    },
  };
  for (const [name, go] of Object.entries(ways)) {
    const page = await open();
    await go(page);
    await says(page, words.at('Weather', to));
    assert.deepEqual((await shown(page)).weather_1, [to.x, to.y, to.w, to.h], name);
    await page.context().close();
  }
});

test('A4: everything on the picture works with the keyboard alone', async () => {
  const page = await open();
  await page.locator('h1').focus();
  for (let count = 0; count < 40 && !(await focused(page)).includes('data-part="weather_1"'); count += 1) await page.keyboard.press('Tab');
  assert.match(await focused(page), /data-part="weather_1"/);

  await page.keyboard.press('ArrowLeft');
  await says(page, words.swapped('Weather', 'Clock'));
  await page.keyboard.press('Control+z');
  await says(page, words.undone('Clock: moved'));
  assert.deepEqual(await shown(page), AT_START);
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual((await shown(page)).weather_1, [0, 0, 12, 9]);
  await page.keyboard.press('Control+z');

  await page.keyboard.press('Shift+ArrowUp');
  await says(page, words.sized('Weather', { w: 12, h: 11 }));
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 12, 11]);
  await page.keyboard.press('ArrowUp');
  await says(page, words.why.edge);
  await panel(page).getByText(words.why.edge).waitFor();

  await page.keyboard.press('Delete');
  await says(page, en.shell.isRemoved('Weather'));
  assert.equal(await part(page, 'weather_1').count(), 0);
  assert.match(await focused(page), new RegExp(en.shell.keepIt('Weather')), 'the focus is at the way back');
  await page.keyboard.press('Enter');
  assert.deepEqual(await shown(page), AT_START, 'it is as the mirror has it');
  assert.match(await focused(page), /data-row="weather_1"/);
  assert.equal(await bar(page).count(), 0, 'nothing is left to save');
  assert.deepEqual(page.problems, []);
});

test('Ctrl and Z in a text field stay with the text', async () => {
  const page = await open();
  await inList(page, 'weather_1').click();
  await inPanel(page, words.tools.move).click();
  await inPanel(page, words.arrows.left).click();
  const moved = await shown(page);
  assert.notDeepEqual(moved, AT_START);
  await panel(page).getByLabel(words.cells.x, { exact: true }).focus();
  await page.keyboard.press('Control+z');
  assert.deepEqual(await shown(page), moved);
});

test('a corner that is pulled changes the size as far as there is room, and Escape takes it back', async () => {
  await mirror.edit((tree) => ['travel_1', 'brief_1'].reduce((next, id) => setAt(next, `/layouts/portrait/places/${id}`, undefined), tree));
  const page = await open();
  await part(page, 'weather_1').click();
  const cell = (await part(page, 'calendar_1').boundingBox()).height / 17;
  const corner = async (name) => middleOf(page.locator(`[data-handle="${name}"] > span`));
  const pull = async (name, across, down, options) => {
    const [x, y] = await corner(name);
    await dragWithMouse(page, [x, y], [x + across * cell, y + down * cell], options);
  };
  const [, before] = await corner('se');
  await pull('se', 0, 5, { letsGo: false });
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 12, 12], 'the settings wait until it is let go');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 12, 12]);
  assert.equal(await bar(page).count(), 0);
  // The frame stands where the picture draws the part, and the picture needs a moment. A hand is slower than that.
  await page.waitForFunction((y) => {
    const box = document.querySelector('[data-handle="se"] > span').getBoundingClientRect();
    return Math.abs(box.y + box.height / 2 - y) < 1;
  }, before);

  await pull('se', 0, 5);
  await says(page, words.sized('Weather', { w: 12, h: 17 }));
  await pull('nw', -8, 3);
  assert.deepEqual((await shown(page)).weather_1, [12, 3, 12, 14], 'the clock is in the way to the left');
  await button(page, en.shell.undo).click();
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 12, 17]);
  assert.deepEqual((await shown(page)).clock_1, AT_START.clock_1);
});

test('a part that is tiny since an earlier version can be moved between its handles on a phone', async () => {
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/clock_1', { id: 'clock_1', x: 0, y: 0, w: 3, h: 2, align: 'start' }));
  const page = await open({ size: 'phone' });
  await inList(page, 'clock_1').click();
  await page.locator('[data-handle="se"]').waitFor();
  const [x, y] = await middleOf(part(page, 'clock_1'));
  const { height } = await part(page, 'clock_1').boundingBox();
  await dragWithMouse(page, [x, y], [x, y + 2 * height]);
  assert.deepEqual((await shown(page)).clock_1, [0, 4, 3, 2]);
});

test('the numbers and Size stop where nobody could read it, and say why something is not possible', async () => {
  const page = await open();
  await inList(page, 'weather_1').click();
  const width = panel(page).getByLabel(words.cells.w, { exact: true });
  await width.fill('99');
  await page.keyboard.press('Tab');
  assert.equal(await width.getAttribute('aria-invalid'), 'true');
  await panel(page).getByText(en.shell.between(6, 24)).waitFor();
  await width.fill('7');
  await page.keyboard.press('Enter');
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 7, 12]);
  await inPanel(page, words.tools.size).click();
  await inPanel(page, words.sizes.small).click();
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 6, 4]);
  await inPanel(page, words.smaller).click();
  await panel(page).getByText(words.why.smallest).waitFor();
  await inPanel(page, words.sizes.medium).click();
  assert.deepEqual((await shown(page)).weather_1, [12, 0, 12, 12]);
  // The mirror is full. The others make room.
  await inPanel(page, words.sizes.large).click();
  const after = await shown(page);
  assert.ok(after.weather_1[3] > 12 && after.calendar_1[3] < 17, JSON.stringify(after));
  // Who also uses the keys or the finger finds the buttons where they were.
  await part(page, 'weather_1').click();
  await page.keyboard.press('Shift+ArrowUp');
  await inPanel(page, words.sizes.medium).waitFor();
  await inList(page, 'clock_1').click();
  assert.equal(await inPanel(page, words.sizes.medium).count(), 0, 'another part begins with everything closed');
});

// ---- What hangs there ----
test('a part that is taken off keeps its settings, also after a save, and can be hung up again', async () => {
  const page = await open();
  await inList(page, 'ha_1').click();
  await button(page, words.takeOff('Smart Home')).click();
  await page.getByText(en.shell.isRemoved('Smart Home')).first().waitFor();
  await save(page);
  assert.equal((await places()).ha_1, undefined);
  assert.equal((await mirror.tree()).modules.ha_1.config.entityCards.length, 4);

  await button(page, words.addPart).click();
  await panel(page).getByRole('button', { name: new RegExp(words.add.nowhere) }).click();
  await panel(page).getByRole('heading', { name: 'Smart Home' }).waitFor();
  assert.match(await focused(page), /<h2/);
  await save(page);
  assert.deepEqual((await places()).ha_1, AT_START.ha_1, 'the only free place is the old one');
});

test('a new part comes to a full mirror, everything else stays readable, and one Undo takes it away again', async () => {
  const page = await open();
  await button(page, words.addPart).click();
  await panel(page).getByRole('button', { name: new RegExp(en.modules.about.clock) }).click();
  await says(page, words.add.added('Clock'));
  await panel(page).getByRole('heading', { name: 'Clock 2' }).waitFor();
  assert.equal(Object.keys(await shown(page)).length, 7);
  await save(page);
  assert.equal(Object.keys(await places()).length, 7);
  await button(page, words.addPart).click();
  await panel(page).getByRole('button', { name: new RegExp(en.modules.about.clock) }).click();
  await panel(page).getByRole('heading', { name: 'Clock 3' }).waitFor();
  await page.keyboard.press('Control+z');
  assert.equal(Object.keys(await shown(page)).length, 7);
  await page.waitForFunction(() => document.activeElement !== document.body);
  assert.equal(await bar(page).getByText(en.shell.bar.notSaved).count(), 0);
});

test('a ready-made layout keeps every part and its settings, and one Undo brings back what was there', async () => {
  const page = await open();
  const before = await mirror.tree();
  for (const name of Object.values(words.readyMade.names)) {
    await button(page, words.menu).click();
    await page.getByRole('button', { name: new RegExp(words.readyMade.title) }).click();
    await inPanel(page, name).click();
    await says(page, words.readyMade.done(name));
    const after = await shown(page);
    assert.notDeepEqual(after, AT_START);
    assert.deepEqual(Object.keys(after).sort(), Object.keys(AT_START).sort());
    await button(page, en.shell.undo).click();
    assert.deepEqual(await shown(page), AT_START, name);
  }
  assert.equal(await bar(page).count(), 0);
  await inPanel(page, words.readyMade.names.even).click();
  await save(page);
  assert.deepEqual((await mirror.tree()).modules, before.modules);
});

test('parts that lay on each other in an earlier version stay as they are until somebody tidies up', async () => {
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/places/weather_1/h', 16));
  const page = await open();
  await page.getByText(words.overlap.title).waitFor();
  await page.getByText(words.overlap.text('Weather and Routes')).waitFor();
  assert.equal(await bar(page).count(), 0, 'opening the page changes nothing');
  await button(page, words.overlap.tidy).click();
  await says(page, words.overlap.done);
  assert.equal(await page.getByText(words.overlap.title).count(), 0);
  await save(page);
  const after = await places();
  assert.deepEqual(Object.keys(after), Object.keys(AT_START));
});

test('an empty mirror offers a beginning', async () => {
  await mirror.edit((tree) => ({ ...tree, layouts: Object.fromEntries(Object.entries(tree.layouts).map(([side, layout]) => [side, { ...layout, places: [] }])), modules: {} }));
  const page = await open();
  await page.getByText(words.empty.title).waitFor();
  await button(page, words.empty.begin).click();
  assert.deepEqual((await page.locator('[data-row]').allInnerTexts()).sort(), ['Calendar', 'Clock', 'Daily brief', 'Weather']);
  await says(page, words.empty.done);
  assert.match(await focused(page), /^<h2/, 'the button is gone, the keyboard goes on at the list');
  await save(page);
});

test('the other side of the mirror has its own places, and says that it is not the one on the wall', async () => {
  await mirror.edit((tree) => setAt(tree, '/system/rotation', 90));
  const page = await open();
  assert.equal(await button(page, words.sides.portrait).getAttribute('aria-pressed'), 'true', 'a screen of 1920 x 1080 that is turned hangs upright');
  await button(page, words.sides.landscape).click();
  await page.getByText(words.otherSide.landscape).waitFor();
  await inList(page, 'rotator_home_assistant_1').click();
  await panel(page).getByText(words.inTurn).waitFor();
  await dragWithMouse(page, await middleOf(part(page, 'clock_1')), await middleOf(part(page, 'weather_1')));
  await button(page, words.sides.portrait).click();
  assert.deepEqual(await shown(page), AT_START);
  // Undo shows what it changes.
  await button(page, en.shell.undo).click();
  assert.equal(await button(page, words.sides.landscape).getAttribute('aria-pressed'), 'true');
});

// ---- Links ----
test('a link from the list of changes leads to the field, also behind a button of a phone', async () => {
  for (const size of ['computer', 'phone']) {
    const page = await open({ size });
    await dragWithMouse(page, await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'ha_1')));
    await button(page, words.look).click();
    await panel(page).getByLabel(words.settings.textSize).fill('21');
    await page.locator('header').getByRole('button', { name: new RegExp(en.shell.last.title) }).click();
    await page.getByRole('button', { name: 'Weather: moved' }).click();
    await page.waitForFunction(() => document.activeElement.closest('[data-setting="/layouts/portrait/places/weather_1/x"]'));
    await nextFrame(page); // until then the page can still move the focus, and that closes the list
    await page.locator('header').getByRole('button', { name: new RegExp(en.shell.last.title) }).click();
    await page.getByRole('button', { name: words.settings.textSize }).last().click();
    await page.waitForFunction(() => document.activeElement.closest('[data-setting="/theme/fontSizeBase"]'));
    await page.context().close();
  }
});

test('a part that hangs on both sides says "Not saved" on the side that was changed, and the link leads there', async () => {
  const page = await open();
  const openChange = async (name) => {
    await page.locator('header').getByRole('button', { name: new RegExp(en.shell.last.title) }).click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  const side = (name) => button(page, words.sides[name]);
  await side('landscape').click();
  await part(page, 'clock_1').focus();
  await page.keyboard.press('Shift+ArrowUp');
  await panel(page).getByText(en.shell.notSaved, { exact: true }).waitFor();
  await side('portrait').click();
  await inList(page, 'clock_1').click();
  assert.equal(await panel(page).getByText(en.shell.notSaved, { exact: true }).count(), 0);
  await openChange('Clock: size');
  await page.waitForFunction(() => document.activeElement.closest('[data-setting="/layouts/landscape/places/clock_1/w"]'));

  await page.keyboard.press('Escape');
  await button(page, words.takeOff('Clock')).click();
  await side('portrait').click();
  await openChange(en.shell.changes.removed('Clock'));
  await page.waitForFunction(() => document.activeElement.closest('[data-removed="clock_1"]'));
  assert.equal(await side('landscape').getAttribute('aria-pressed'), 'true');
});

test('the address of a part opens it, a reload keeps it, and Back leaves the page', async () => {
  const page = await open({ address: 'home' });
  await page.evaluate(() => { window.location.hash = '#/mirror/rotator_weather_1'; });
  await panel(page).getByText(words.inTurn).waitFor();
  assert.equal(await button(page, words.sides.landscape).getAttribute('aria-pressed'), 'true', 'it hangs only there');
  await inList(page, 'calendar_1').click();
  await page.waitForFunction(() => window.location.hash === '#/mirror/calendar_1');
  await page.reload();
  await panel(page).getByRole('heading', { name: 'Calendar' }).waitFor();
  await page.goBack();
  await page.waitForFunction(() => window.location.hash === '#/home');
});

test('a part with a page of its own: its place is changed on the picture, everything else there', async () => {
  const page = await open({ address: 'mirror/ha_1' });
  assert.equal(await page.locator('h1').innerText(), 'Smart Home');
  await page.getByRole('link', { name: words.title }).last().click();
  await panel(page).getByRole('heading', { name: 'Smart Home' }).waitFor();
  assert.equal(await page.evaluate(() => window.location.hash), '#/mirror');
  await panel(page).getByRole('link', { name: words.everything }).waitFor();

  await part(page, 'ha_1').focus();
  await page.keyboard.press('ArrowUp');
  await says(page, words.swapped('Smart Home', 'Clock'));
  await page.locator('header').getByRole('button', { name: new RegExp(en.shell.last.title) }).click();
  await page.getByRole('button', { name: 'Smart Home: moved' }).click();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting="/layouts/portrait/places/ha_1/x"]'));
  await panel(page).getByRole('link', { name: words.everything }).click();
  await page.locator('h1', { hasText: 'Smart Home' }).waitFor();
  await page.keyboard.press('Control+z');
  await bar(page).waitFor({ state: 'hidden' });
});

// ---- The look, the space and the names ----
test('a colour that is hard to read on the black mirror gets a hint', async () => {
  const page = await open();
  const color = page.locator('[data-setting="/theme/secondaryColor"]');
  await color.locator('input[type=color]').fill('#333355');
  await color.getByText(words.hardToRead).waitFor();
  for (const name of Object.keys(en.shell.colors).filter((each) => each !== 'other')) {
    await color.getByRole('radio', { name: en.shell.colors[name], exact: true }).check();
    assert.equal(await panel(page).getByText(words.hardToRead).count(), 0, name);
  }
});

test('two devices with another space between the parts: the question names both in words', async () => {
  const page = await open();
  await button(page, words.menu).click();
  await page.getByRole('button', { name: new RegExp(words.settings.gap) }).click();
  await panel(page).getByRole('radio', { name: words.choices.gap[16], exact: true }).check();
  await mirror.edit((tree) => setAt(tree, '/layouts/portrait/gap', 24));
  await button(page, en.shell.save).click();
  const question = page.getByRole('dialog', { name: en.shell.both.title });
  for (const gap of [16, 24]) await question.getByText(words.choices.gap[gap], { exact: true }).waitFor();
});

test('two parts of the same kind say in the list what is set there', async () => {
  await mirror.edit((tree) => {
    const weather = getAt(tree, '/modules/weather_1');
    const next = setAt(tree, '/modules/weather_2', { ...weather, config: { ...weather.config, displayName: 'Bad Beispiel' } });
    return setAt(next, '/layouts/portrait/places/weather_2', { ...getAt(tree, '/layouts/portrait/places/weather_1'), id: 'weather_2', y: 6, h: 6 });
  });
  const page = await open();
  assert.deepEqual((await inList(page, 'weather_2').innerText()).split('\n'), ['Weather 2', 'Bad Beispiel']);
  assert.equal(await inList(page, 'clock_1').innerText(), 'Clock', 'one alone needs no more words');
  await inList(page, 'clock_1').click();
  await button(page, words.addPart).click();
  await panel(page).getByRole('button', { name: new RegExp(en.modules.about.clock) }).click();
  await page.locator('[data-row]').getByText('Clock 2', { exact: true }).waitFor();
  assert.equal(await inList(page, 'clock_1').innerText(), 'Clock', 'nor do two that are the same');
});

// ---- Celebrations ----
test('the celebrations: every field says that it is not saved, and Undo works there too', async () => {
  const page = await open({ address: 'mirror/celebrations' });
  const field = (path) => page.locator(`[data-setting="/festive/${path}"]`);
  const { celebrations } = words;
  await page.getByText(`${celebrations.everyYear('from 23 to 27 December', false)}`).waitFor();
  await field('christmas/from').getByLabel(celebrations.dayOf('From', celebrations.month)).selectOption('11');
  await field('christmas/look').getByRole('radio', { name: words.choices.christmasLook.paper }).check();
  await field('birthday/enabled').getByRole('switch').uncheck();
  for (const path of ['christmas/from', 'christmas/look', 'birthday/enabled']) await field(path).getByText(en.shell.notSaved, { exact: true }).waitFor();
  await page.getByText(celebrations.everyYear('from 23 November to 27 December', false)).waitFor();
  await page.keyboard.press('Control+z');
  assert.equal(await field('birthday/enabled').getByRole('switch').isChecked(), true);
  await save(page);
  assert.deepEqual((await mirror.tree()).festive, { christmas: { enabled: true, from: '11-23', to: '12-27', look: 'paper' }, birthday: { enabled: true }, animations: false });
});

test('the animations are off, the page says what they can do to a small board, and its words follow the switch', async () => {
  const page = await open({ address: 'mirror/celebrations' });
  const { celebrations } = words;
  const animations = page.locator('[data-setting="/festive/animations"]').getByRole('switch');
  await page.getByText(celebrations.canCrash, { exact: true }).waitFor();
  assert.equal(await animations.isChecked(), false);
  await page.getByText(celebrations.christmasHelp(false), { exact: true }).waitFor();
  await animations.check();
  for (const text of [celebrations.canCrash, celebrations.christmasHelp(true), celebrations.birthdaysHelp(true)]) await page.getByText(text, { exact: true }).waitFor();
  await button(page, celebrations.modes.christmas).click();
  await says(page, celebrations.shown);
  assert.equal(mirror.inFile('config').festive.tryOut.animations, true, 'also before it is saved');
  assert.equal((await mirror.tree()).festive.animations, false);
  await save(page);
  assert.equal((await mirror.tree()).festive.animations, true);
});

test('"Show it now" shows the look that stands on the page, and changes no setting', async () => {
  const page = await open({ address: 'mirror/celebrations' });
  const { celebrations } = words;
  await page.getByRole('radio', { name: words.choices.christmasLook.paper }).check();
  const states = (await mirror.states()).length;
  await button(page, celebrations.modes.christmas_eve).click();
  await says(page, celebrations.shown);
  const sent = mirror.requests.filter(({ path }) => path.endsWith('/festive/try-out'));
  assert.deepEqual(sent.map(({ body }) => body), [{ mode: 'christmas_eve', look: 'paper', animations: false }]);
  assert.equal(mirror.inFile('config').festive.tryOut.look, 'paper');
  assert.equal((await mirror.states()).length, states);
  for (const mode of ['birthday_before', 'birthday']) {
    await button(page, celebrations.modes[mode]).click();
    await page.waitForFunction(() => !document.querySelector('button[aria-disabled]'));
    assert.equal(mirror.inFile('config').festive.tryOut.mode, mode);
  }
  mirror.trouble.isDown = true;
  await button(page, celebrations.modes.christmas).click();
  await page.getByRole('alert').getByText(en.shell.problems.silent).waitFor();
});

test('whose birthday comes next, who has none entered, and who is not celebrated', async () => {
  const day = new Date();
  day.setDate(day.getDate() + 2);
  const birthdate = `2016-${`${day.getMonth() + 1}`.padStart(2, '0')}-${`${day.getDate()}`.padStart(2, '0')}`;
  await mirror.edit((tree) => [['member_3/birthdate', birthdate], ['member_4/birthdate', ''], ['member_2/shareInBrief', false]]
    .reduce((next, [path, value]) => setAt(next, `/household/members/${path}`, value), tree));
  const page = await open({ address: 'mirror/celebrations' });
  const { celebrations } = words;
  const rows = page.getByRole('list', { name: celebrations.nextBirthdays }).getByRole('listitem');
  const [first, , last] = (await rows.allInnerTexts()).map((text) => text.split('\n').filter((line) => line.length > 1));
  assert.deepEqual(first, ['Mia', `${en.format.dayOfYear(birthdate)}, in 2 days`]);
  assert.deepEqual(last, ['Lena', celebrations.notCelebrated]);
  await page.getByText(celebrations.missing('Ben')).waitFor();

  await button(page, celebrations.enterIt).click();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting="/household/members/member_4/birthdate"]'));
  await page.locator('[data-setting="/household/members/member_4/birthdate"] input').fill('2021-05-04');
  await page.goBack();
  await rows.nth(2).waitFor();
  assert.equal(await page.getByText(celebrations.missing('Ben')).count(), 0, 'also what is not saved yet counts');
  await page.locator('[data-setting="/festive/birthday/enabled"]').getByRole('switch').uncheck();
  await rows.first().waitFor({ state: 'detached' });
});

test('nobody has a birthday yet: the page says it and leads to the field', async () => {
  await mirror.edit((tree) => tree.household.members.reduce((next, { id }) => setAt(next, `/household/members/${id}/birthdate`, ''), tree));
  const page = await open({ address: 'mirror/celebrations' });
  await page.getByText(words.celebrations.noBirthdays).waitFor();
  await button(page, words.celebrations.enterOne).click();
  await page.waitForFunction(() => document.activeElement.closest('[data-setting="/household/members/member_1/birthdate"]'));
});

// ---- The rules for every page (ADMIN.md, section 10) ----
const VIEWS = {
  look: async () => {},
  'a part with each of its buttons': async (page, texts, check) => {
    await inList(page, 'weather_1').click();
    await page.locator('summary').click();
    for (const name of Object.values(texts.tools)) {
      await inPanel(page, name).click();
      await check(name);
    }
  },
  'a new part': async (page, texts) => page.getByRole('button', { name: new RegExp(`^(${texts.addPart}|${texts.addShort})$`) }).click(),
  'the ready-made layouts': async (page, texts) => {
    await button(page, texts.menu).click();
    await page.getByRole('button', { name: new RegExp(texts.readyMade.title) }).click();
  },
  'the space': async (page, texts) => {
    await button(page, texts.menu).click();
    await page.getByRole('button', { name: new RegExp(texts.settings.gap) }).click();
  },
  'the menu': async (page, texts) => button(page, texts.menu).click(),
  'a part that is removed': async (page, texts) => {
    await inList(page, 'brief_1').click();
    await page.getByRole('button', { name: texts.takeOff('').trim().split(' ')[0] === 'Take' ? /^Take/ : /vom Spiegel nehmen$/ }).click();
  },
  'a part that takes turns': async (page) => { await page.evaluate(() => { window.location.hash = '#/mirror/rotator_weather_1'; }); await inList(page, 'rotator_weather_1').waitFor(); },
};
describe('the rules for every page', () => {
  for (const [language, texts] of [['en', en], ['de', de]]) {
    for (const [name, size] of Object.entries({ ...SIZES, tablet: TABLET })) {
      test(`A1, A2, A3, A9, A13: ${language}, ${name}`, async () => {
        for (const [what, show] of Object.entries(VIEWS)) {
          const page = await open({ size: name === 'phone' ? 'phone' : size, language });
          const check = async (more = '') => checkRules(page, `${what} ${more}, ${language}, ${name}`);
          await show(page, texts.mirror, check);
          await check();
          await checkTitle(page, what, { title: texts.mirror.title, language });
          await page.context().close();
        }
        const page = await open({ size: name === 'phone' ? 'phone' : size, language, address: 'mirror/celebrations' });
        await checkRules(page, `celebrations, ${language}, ${name}`);
        await checkTitle(page, 'celebrations', { title: texts.mirror.celebrations.title, language });
      });
    }
    test(`A3: 320 px and a text of 200 %, ${language}`, async () => {
      for (const [what, show] of Object.entries(VIEWS)) {
        const page = await open({ size: { width: 320, height: 640 }, language });
        await show(page, texts.mirror, async (more) => checkWidth(page, `320 px, ${what} ${more}`));
        await checkWidth(page, `320 px, ${what}, ${language}`);
        await checkTargets(page, `320 px, ${what}, ${language}`);
        await page.context().close();
        const large = await open({ size: 'phone', language });
        await large.addStyleTag({ content: 'html { font-size: 200% }' });
        await show(large, texts.mirror, async (more) => checkWidth(large, `200 %, ${what} ${more}`));
        await checkWidth(large, `200 %, ${what}, ${language}`);
        await large.context().close();
      }
      for (const size of [{ width: 320, height: 640 }, { width: 768, height: 1024 }, TABLET, { width: 1280, height: 800 }]) {
        const page = await open({ size, language, address: 'mirror/celebrations' });
        if (size.width > 320) await page.addStyleTag({ content: 'html { font-size: 200% }' });
        await page.locator('[data-setting="/festive/christmas/to"]').waitFor();
        await checkWidth(page, `celebrations, ${size.width} px, ${language}`);
        await page.context().close();
      }
    });
  }

  test('A5, A12: the focus is always seen, and nothing moves for those who do not want it', async () => {
    for (const size of ['computer', 'phone']) {
      const page = await open({ size, reducedMotion: 'reduce' });
      await inList(page, 'weather_1').click();
      await inPanel(page, words.tools.size).click();
      await inPanel(page, words.sizes.small).click();
      await bar(page).waitFor();
      await checkFocus(page, `mirror, ${size}`);
      await checkCalm(page, `mirror, ${size}`);
      await page.context().close();
      const celebrations = await open({ size, address: 'mirror/celebrations' });
      await checkFocus(celebrations, `celebrations, ${size}`);
    }
  });
});

// ---- With the live picture ----
const isDrawn = (page) => page.waitForFunction(() => document.querySelector('iframe') && !document.querySelector('[role="img"] + .bg-black'), null, { timeout: 60_000 });

test('the frame of every part stands where the picture draws it, and a part that is dragged looks as on the picture', pictureOptions, async () => {
  const page = await open({ withPicture: true });
  await page.evaluate(() => {
    window.addEventListener('message', ({ data }) => { if (data?.type === 'shown') window.drawn = data.rects; });
  });
  await isDrawn(page);
  await dragWithMouse(page, await middleOf(part(page, 'weather_1')), await middleOf(part(page, 'ha_1')));
  await page.waitForFunction(() => window.drawn);
  await page.waitForTimeout(500);
  const far = await page.evaluate(() => {
    const picture = document.querySelector('[role="img"]').getBoundingClientRect();
    const scale = picture.width / 1080;
    return window.drawn.map(({ id, x, y, w, h }) => {
      const box = document.querySelector(`[data-part="${id}"]`).getBoundingClientRect();
      return Math.max(...[box.left - picture.left - x * scale, box.top - picture.top - y * scale, box.width - w * scale, box.height - h * scale].map(Math.abs));
    });
  });
  assert.equal(far.length, 6);
  assert.ok(Math.max(...far) < 1, `px beside the picture: ${far.map((px) => px.toFixed(2))}`);

  // At another place that has colours, so the copy is no black box.
  await dragWithMouse(page, await middleOf(part(page, 'ha_1')), await middleOf(part(page, 'brief_1')), { letsGo: false });
  const colors = await page.locator('[data-photo] canvas').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return new Set(Array.from({ length: data.length / 4 }, (_, at) => data.slice(at * 4, at * 4 + 3).join())).size;
  });
  assert.ok(colors > 50, `${colors} colours`);
  await page.mouse.up();
});

test('on a festive day the frame stays on the part while its corner is pulled', pictureOptions, async () => {
  await mirror.edit((tree) => ['from', 'to'].reduce((next, edge) => setAt(next, `/festive/christmas/${edge}`, { from: '01-01', to: '12-31' }[edge]), setAt(tree, '/festive/christmas/enabled', true)));
  const page = await open({ withPicture: true });
  await isDrawn(page);
  await part(page, 'calendar_1').click();
  const frame = page.locator('[data-frame="calendar_1"]');
  // Until the picture stands still: it is drawn again with the celebration.
  const before = await frame.evaluate((element) => new Promise((resolve) => {
    let [last, since] = [null, performance.now()];
    const look = () => {
      const { top, bottom } = element.getBoundingClientRect();
      if (last !== `${top} ${bottom}`) [last, since] = [`${top} ${bottom}`, performance.now()];
      if (performance.now() - since > 2000) resolve({ top, bottom });
      else requestAnimationFrame(look);
    };
    look();
  }));
  const usual = await page.evaluate(() => { const { top, height } = document.querySelector('[data-frame]').parentElement.getBoundingClientRect(); return { bottom: top + height, height }; });
  assert.ok(usual.bottom - before.bottom > usual.height / 10, 'the calendar ends above the landscape');
  const [x, y] = await middleOf(page.locator('[data-handle="se"] > span'));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - usual.height / 60, y, { steps: 5 });
  const held = await frame.evaluate((element) => { const { top, bottom } = element.getBoundingClientRect(); return { top, bottom }; });
  await page.mouse.up();
  assert.ok(Math.abs(held.top - before.top) < 2 && Math.abs(held.bottom - before.bottom) < 2, JSON.stringify({ before, held }));
});

test('a party that begins after the picture was drawn moves the areas that can be touched too', pictureOptions, async () => {
  const always = (tree) => ['from', 'to'].reduce((next, edge) => setAt(next, `/festive/christmas/${edge}`, { from: '01-01', to: '12-31' }[edge]), setAt(tree, '/festive/christmas/enabled', true));
  const lowest = async (page) => {
    await isDrawn(page);
    let [last, since] = ['', Date.now()];
    // The party comes with the answer about the brief, some time after the settings.
    while (Date.now() - since < 5000) {
      const now = JSON.stringify(await page.locator('[data-part]').evaluateAll((all) => all.map((element) => element.getBoundingClientRect().bottom)));
      if (now !== last) [last, since] = [now, Date.now()];
      await page.waitForTimeout(200);
    }
    return Math.max(...JSON.parse(last));
  };
  const today = new Date();
  const born = (year, day) => `${year}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const far = new Date(today.getTime() + 150 * 24 * 3600000);
  const withBirthday = (day) => (tree) => ({ ...always(tree), household: { ...tree.household, members: tree.household.members.map((member, at) => ({ ...member, birthdate: at ? '' : born(1984, day) })) } });

  await mirror.edit(withBirthday(far));
  const alone = await lowest(await open({ withPicture: true }));
  await mirror.edit(withBirthday(today));
  const page = await open({ withPicture: true });
  await isDrawn(page);
  // The party moves everything up. Before it, the lowest tile ends where it ends without one.
  await page.waitForFunction((usual) => {
    const all = [...document.querySelectorAll('[data-part]')].map((element) => element.getBoundingClientRect().bottom);
    return all.length > 0 && Math.max(...all) < usual - 5;
  }, alone, { timeout: 45_000 });
});
