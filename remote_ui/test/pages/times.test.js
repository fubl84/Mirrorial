import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import process from 'node:process';
import { after, before, beforeEach, describe, test } from 'node:test';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTargets, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, isInView, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// The page Times of day, the ways to it and what is stored. What the mirror makes of it is in display_app/test/day_scene_test.dart,
// and what is stored in backend/test/httpTimes.test.js.

const PICTURE = new URL('../../dist/preview/', import.meta.url);
const hasPicture = existsSync(PICTURE) && readdirSync(PICTURE).length > 0;
const pictureOptions = { skip: !hasPicture && !process.env.MIRRORIAL_NEEDS_PICTURE && 'build the picture first: scripts/build_preview.sh', timeout: 90_000 };

const { en, de } = TEXTS;
const words = en.mirror.times;
const TABLET = { width: 820, height: 1180 };
const ALL_SIZES = Object.entries({ ...SIZES, tablet: TABLET });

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
  await change({ '/scenes/enabled': true });
  t.after(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()));
    await mirror.close();
  });
});

const change = (values) => mirror.edit((tree) => Object.entries(values).reduce((next, [path, value]) => setAt(next, path, value), tree));
const stored = async (path) => getAt(await mirror.tree(), path);
// The contract has its Slides only on a mirror that hangs sideways. Here they take the place of the routes.
const hangSlides = async () => {
  const places = await stored('/layouts/portrait/places');
  await change({ '/layouts/portrait/places': places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'rotator_1' } : place)) });
};

const open = (options) => openPage(withoutPicture(browser), mirror, { address: 'mirror/times', ...options });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const time = (page, name, texts = en) => page.getByRole('button', { name: new RegExp(`^${texts.mirror.times.names[name]} `) });
const tile = (page, name) => page.getByRole('switch', { name, exact: true });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const start = (page, name) => field(page, `/scenes/starts/${name}`).locator('input');
const bar = (page, texts = en) => page.getByRole('region', { name: texts.shell.bar.label });
const save = async (page, texts = en) => {
  await bar(page, texts).getByRole('button', { name: texts.shell.save, exact: true }).click();
  await bar(page, texts).getByText(texts.shell.bar.saved, { exact: true }).waitFor();
};
const hasFocus = (locator) => locator.and(locator.page().locator(':focus')).waitFor();
const unseen = (page) => page.locator('[data-unseen]').evaluateAll((all) => all.map((element) => [element.dataset.unseen, element.textContent]));
const switches = (page) => page.getByRole('list').getByRole('switch').evaluateAll((all) => all.map((element) => [document.querySelector(`label[for="${CSS.escape(element.id)}"]`).textContent, element.checked]));

test('each time has a switch for every tile and an empty frame for what is not seen then', async () => {
  const page = await open();
  await page.getByRole('heading', { name: en.mirror.settings.seenMorning }).waitFor();
  assert.deepEqual(await switches(page), [['Clock', true], ['Weather', true], ['Smart Home', false], ['Routes', true], ['Daily brief', true], ['Calendar', false]], 'from top to bottom');
  assert.deepEqual(await unseen(page), [['ha_1', 'Smart Home'], ['calendar_1', 'Calendar']]);
  await time(page, 'day').click();
  assert.deepEqual(await unseen(page), []);
  await time(page, 'night').click();
  assert.deepEqual((await unseen(page)).map(([id]) => id), ['weather_1', 'ha_1', 'travel_1', 'calendar_1']);
  await tile(page, 'Weather').click();
  assert.deepEqual((await unseen(page)).map(([id]) => id), ['ha_1', 'travel_1', 'calendar_1'], 'at once, before it is saved');
  assert.deepEqual(page.problems, []);
});

test('Slides have a switch for each slide, and are seen when one of them is', async () => {
  await hangSlides();
  await change({ '/modules/rotator_1/config/pages': [...(await stored('/modules/rotator_1/config/pages')), { id: 'travel_1', align: 'stretch' }] });
  const page = await open();
  await page.getByText(words.inSlides, { exact: true }).first().waitFor();
  assert.equal(await page.getByText(words.inSlides, { exact: true }).count(), 3);
  assert.deepEqual((await switches(page)).map(([name]) => name), ['Clock', 'Weather', 'Smart Home', 'Weather', 'Smart Home', 'Routes', 'Daily brief', 'Calendar']);
  await time(page, 'night').click();
  assert.ok((await unseen(page)).some(([id, name]) => id === 'rotator_1' && name === 'Slides'));
  await tile(page, 'Routes').click();
  assert.ok(!(await unseen(page)).some(([id]) => id === 'rotator_1'));
  await save(page);
  assert.equal(await stored('/modules/travel_1/seen/night'), true);

  // Two slides of the same kind also say what they are about.
  await change({ '/modules/travel_1': { type: 'weather', config: { ...await stored('/modules/weather_1/config'), displayName: 'Delmenhorst' }, seen: { morning: true, day: true, night: false } } });
  await page.reload();
  await page.getByText(`Delmenhorst, ${words.inSlides}`).waitFor();
});

test('switched off there is only the switch, Home has no line, and the menu says so', async () => {
  await change({ '/scenes/enabled': false });
  const page = await open();
  await page.getByText(words.off, { exact: true }).waitFor();
  assert.deepEqual([await time(page, 'morning').count(), await page.getByRole('switch').count(), await unseen(page)], [0, 1, []], 'and the picture with everything');
  await page.evaluate(() => { window.location.hash = '#/home'; });
  await page.getByRole('link', { name: en.home.picture.change }).waitFor();
  assert.equal(await page.getByRole('link', { name: words.title }).count(), 0);
  await page.evaluate(() => { window.location.hash = '#/mirror'; });
  await button(page, en.mirror.menu).click();
  const entry = page.getByRole('link', { name: new RegExp(`^${words.title}`) });
  assert.ok((await entry.textContent()).endsWith(words.none));
  await entry.click();
  await tile(page, en.mirror.settings.times).click();
  await time(page, 'night').waitFor();
  await save(page);
  assert.equal(await stored('/scenes/enabled'), true);
  assert.deepEqual(page.problems, []);
});

// ---- The journeys. Each begins at Home ----

const journey = async (size, language) => {
  const texts = TEXTS[language];
  const page = await open({ address: 'home', size, language });
  let taps = 0;
  const tap = async (target) => {
    await target.click();
    taps += 1;
  };
  await tap(page.getByRole('link', { name: texts.mirror.times.title, exact: true }));
  await time(page, 'night', texts).waitFor();
  const saveIt = async () => {
    await save(page, texts);
    taps += 1;
  };
  return { page, texts, tap, saveIt, taps: () => taps };
};

for (const language of ['en', 'de']) {
  for (const [name, size] of ALL_SIZES) {
    test(`from Home: the calendar in the morning too, and a night that begins later: ${language}, ${name}`, async () => {
      const morning = await journey(name === 'phone' ? 'phone' : size, language);
      const { types } = morning.texts.modules;
      if (name === 'phone') for (const type of ['clock', 'calendar']) assert.ok(await isInView(tile(morning.page, types[type])), 'nobody has to scroll');
      await morning.tap(tile(morning.page, types.calendar));
      await morning.saveIt();
      assert.deepEqual([morning.taps(), await stored('/modules/calendar_1/seen')], [3, { morning: true, day: true, night: false }]);

      const night = await journey(name === 'phone' ? 'phone' : size, language);
      await night.tap(time(night.page, 'night', night.texts));
      await night.tap(start(night.page, 'night'));
      await start(night.page, 'night').fill('22:00');
      await night.saveIt();
      assert.deepEqual([night.taps(), await stored('/scenes/starts')], [4, { morning: '05:00', day: '11:00', night: '22:00' }]);
      assert.deepEqual([...morning.page.problems, ...night.page.problems], []);
    });
  }
}

for (const language of ['en', 'de']) {
  for (const [name, size] of ALL_SIZES) {
    test(`from Home: dark now, for one hour: ${language}, ${name}`, async () => {
      const before = await mirror.states();
      const { page, texts, tap, taps } = await journey(name === 'phone' ? 'phone' : size, language);
      const { hour, hourHelp, stop, until } = texts.mirror.times;
      await tap(time(page, 'night', texts));
      if (name === 'phone') assert.ok(await isInView(button(page, hour)), 'nobody has to scroll');
      await page.getByText(hourHelp, { exact: true }).waitFor();
      await tap(button(page, hour));
      await button(page, stop).waitFor();
      const { scene, until: end } = mirror.inFile('config').scenes.now;
      assert.deepEqual([taps(), scene], [3, 'night']);
      await page.locator('p:not(.sr-only)').getByText(until(texts.format.clock(end)), { exact: true }).waitFor();
      await hasFocus(button(page, stop));
      if (name === 'phone') assert.ok(await isInView(button(page, stop)));
      await checkRules(page, `one hour, ${language}, ${name}`);
      assert.deepEqual([await bar(page, texts).count(), await mirror.states()], [0, before], 'nothing is to be saved, and nothing was');

      await button(page, stop).click();
      await button(page, hour).waitFor();
      assert.equal(mirror.inFile('config').scenes.now, undefined);
      assert.equal(await time(page, 'night', texts).getAttribute('aria-pressed'), 'true');
    });
  }
}

test('Home and the menu say when each time begins', async () => {
  await change({ '/scenes/starts/day': '10:15' });
  for (const [language, line] of [['en', 'morning from 05:00, day from 10:15, night from 21:30'], ['de', 'morgens ab 05:00, tagsüber ab 10:15, nachts ab 21:30']]) {
    const page = await open({ address: 'home', language });
    await page.getByText(line, { exact: true }).waitFor();
    await page.evaluate(() => { window.location.hash = '#/mirror'; });
    await button(page, TEXTS[language].mirror.menu).click();
    await page.getByRole('link', { name: new RegExp(`^${TEXTS[language].mirror.times.title}`) }).getByText(line, { exact: true }).waitFor();
  }
});

// ---- One hour ----

const lookAgain = (page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

test('a second phone opens with what is shown for one hour, and can end it', async () => {
  const first = await open();
  await time(first, 'night').click();
  await button(first, words.hour).click();
  await button(first, words.stop).waitFor();
  const second = await open({ size: 'phone' });
  await button(second, words.stop).waitFor();
  assert.equal(await time(second, 'night').getAttribute('aria-pressed'), 'true');
  await time(second, 'day').click();
  await button(second, words.hour).waitFor(); // another one can take its place
  await time(second, 'night').click();
  await button(second, words.stop).click();
  await button(second, words.hour).waitFor();
  await lookAgain(first);
  await button(first, words.hour).waitFor();
  assert.deepEqual([...first.problems, ...second.problems], []);
});

test('when the hour is over the page stays where it is', async () => {
  await mirror.ask('POST', '/api/scenes/now', { scene: 'night' });
  const page = await open();
  await button(page, words.stop).waitFor();
  await mirror.ask('POST', '/api/scenes/now', { scene: null });
  await lookAgain(page);
  await button(page, words.hour).waitFor();
  assert.equal(await time(page, 'night').getAttribute('aria-pressed'), 'true');
});

test('one hour is as it is saved: the page says so, and there is no button before the times are in use', async () => {
  const page = await open();
  await tile(page, 'Calendar').click();
  await page.getByText(words.asSaved, { exact: true }).waitFor();
  await change({ '/scenes/enabled': false });
  await page.reload();
  await tile(page, en.mirror.settings.times).click();
  await time(page, 'night').click();
  assert.equal(await button(page, words.hour).count(), 0);
  await save(page);
  await button(page, words.hour).waitFor();
});

test('a mirror that cannot show it says so at the button', async () => {
  mirror.answers['POST /scenes/now'] = () => [507, { error: 'full', code: 'card_full' }];
  const page = await open();
  await button(page, words.hour).click();
  await page.getByRole('alert').getByText(en.shell.codes.card_full).waitFor();
  assert.equal(await button(page, words.stop).count(), 0);
});

test('the picture on Home shows the time of day that is on the wall, and the page Mirror always everything', pictureOptions, async () => {
  const { json: { until } } = await mirror.ask('POST', '/api/scenes/now', { scene: 'night' });
  const listening = {
    newContext: async (options) => {
      const context = await browser.newContext(options);
      await context.addInitScript(() => window.addEventListener('message', ({ data }) => { if (data?.type === 'show') window.told = [data.config.scenes]; }));
      return context;
    },
  };
  const page = await openPage(listening, mirror, { address: 'home' });
  const told = async (isWanted) => {
    for (let tries = 0; tries < 300; tries += 1) {
      const [scenes] = await page.frames().find((frame) => frame.url().includes('/preview/'))?.evaluate(() => window.told).catch(() => null) ?? [];
      if (scenes !== undefined && isWanted(scenes)) return;
      await page.waitForTimeout(100);
    }
    throw new Error('The picture was told something else');
  };
  await told((scenes) => scenes?.now?.scene === 'night' && scenes.now.until === until);
  await mirror.ask('POST', '/api/scenes/now', { scene: null });
  await lookAgain(page);
  await told((scenes) => scenes?.now === null);
  await page.evaluate(() => { window.location.hash = '#/mirror'; });
  await told((scenes) => scenes === null);
});

// ---- What can go wrong ----

test('a night at 09:30 is refused with the reason at its field, also when another time is open', async () => {
  const page = await open();
  await time(page, 'night').click();
  await start(page, 'night').fill('09:30');
  await time(page, 'morning').click();
  await bar(page).getByRole('button', { name: en.shell.save, exact: true }).click();
  await field(page, '/scenes/starts/night').getByText(words.order, { exact: true }).waitFor();
  await hasFocus(start(page, 'night'));
  assert.equal(await stored('/scenes/starts/night'), '21:30');

  await start(page, 'night').fill('00:30');
  await save(page);
  assert.equal(await stored('/scenes/starts/night'), '00:30', 'after midnight is fine');
  assert.equal(await page.getByText(words.order).count(), 0);
});

test('when the mirror goes off is a link to System, and an amber line says when it is off before the night begins', async () => {
  const page = await open();
  await time(page, 'night').click();
  await page.getByText(words.celebrates).waitFor();
  assert.equal(await page.getByRole('link', { name: new RegExp(words.inSystem) }).count(), 0, 'it never goes off by itself');
  await change({ '/system/power/autoShutdownEnabled': true, '/system/power/autoShutdownTime': '23:00', '/festive/christmas/enabled': false, '/festive/birthday/enabled': false });
  await page.reload();
  await time(page, 'night').click();
  await page.getByText(words.goesOff('23:00')).waitFor();
  assert.equal(await page.getByText(words.celebrates).count(), 0, 'nothing is celebrated here');
  assert.equal(await page.getByText(words.isOff('21:30')).count(), 0);
  for (const [off, isOff] of [['21:00', true], ['00:30', false], ['21:30', true], ['14:00', true]]) {
    await change({ '/system/power/autoShutdownTime': off });
    await page.reload();
    await time(page, 'night').click();
    await page.getByText(words.goesOff(off)).waitFor();
    assert.equal(await page.getByText(words.isOff('21:30'), { exact: true }).count(), isOff ? 1 : 0, off);
  }
  await page.getByRole('link', { name: new RegExp(words.inSystem) }).click();
  await field(page, '/system/power/autoShutdownTime').waitFor();
});

test('two tiles changed at once are two sentences in Last changes, and each leads to its time of day', async () => {
  const page = await open();
  await tile(page, 'Calendar').click();
  await time(page, 'night').click();
  await tile(page, 'Weather').click();
  await button(page, en.shell.last.title).click();
  const last = page.getByRole('region', { name: en.shell.last.title });
  await button(last, 'Calendar: seen in the morning').click();
  await hasFocus(tile(page, 'Calendar'));
  assert.equal(await time(page, 'morning').getAttribute('aria-pressed'), 'true');
  await button(page, en.shell.last.title).click();
  await button(last, 'Weather: seen at night').click();
  await hasFocus(tile(page, 'Weather'));
  assert.equal(await time(page, 'night').getAttribute('aria-pressed'), 'true');
  await save(page);
  await button(page, en.shell.last.title).click();
  await last.getByText('Calendar: seen in the morning. Weather: seen at night', { exact: true }).or(last.getByText('Weather: seen at night. Calendar: seen in the morning', { exact: true })).waitFor();
});

test('two phones change one tile at different times of day: both stay, and nobody is asked', async () => {
  const page = await open();
  await tile(page, 'Calendar').click();
  await change({ '/modules/calendar_1/seen/night': true });
  await save(page);
  assert.deepEqual(await stored('/modules/calendar_1/seen'), { morning: true, day: true, night: true });
});

test('the arrow on the page Mirror takes back a switch, and so do the keys here', async () => {
  const page = await open();
  await tile(page, 'Calendar').click();
  await page.getByRole('link', { name: en.mirror.title }).last().click();
  await button(page, en.shell.undo).click();
  await bar(page).waitFor({ state: 'hidden' });
  await page.goBack();
  await tile(page, 'Calendar').click();
  await page.keyboard.press('Control+z');
  await bar(page).waitFor({ state: 'hidden' });
  assert.equal(await tile(page, 'Calendar').isChecked(), false);
});

test('a change that was made before the times were switched off is still found', async () => {
  const page = await open();
  await start(page, 'morning').fill('06:00');
  await tile(page, en.mirror.settings.times).click();
  await page.getByText(words.off, { exact: true }).waitFor();
  assert.equal(await start(page, 'morning').inputValue(), '06:00');
  await save(page);
  await start(page, 'morning').waitFor({ state: 'hidden' });
});

// ---- The rules for every page ----

describe('the rules for every page', () => {
  const views = async (page, texts, check) => {
    for (const name of ['morning', 'day', 'night']) {
      await time(page, name, texts).click();
      await check(name);
    }
  };
  for (const [language, texts] of [['en', en], ['de', de]]) {
    test(`A1, A2, A3, A9, A13: ${language}`, async () => {
      await hangSlides();
      await change({ '/system/power/autoShutdownEnabled': true, '/system/power/autoShutdownTime': '21:00' });
      for (const [name, size] of ALL_SIZES) {
        const page = await open({ size: name === 'phone' ? 'phone' : size, language });
        await views(page, texts, (each) => checkRules(page, `${each}, ${language}, ${name}`));
        await checkTitle(page, 'times', { title: texts.mirror.times.title, language });
        await tile(page, texts.modules.types.clock).click();
        await start(page, 'night').fill('09:30');
        await bar(page, texts).getByRole('button', { name: texts.shell.save, exact: true }).click();
        await page.getByText(texts.mirror.times.order).waitFor();
        await checkRules(page, `with a wrong time, ${language}, ${name}`);
      }
      await change({ '/scenes/enabled': false });
      await checkRules(await open({ size: 'phone', language }), `switched off, ${language}`);
    });

    test(`A3: 320 px, a mirror that hangs sideways and a text of 200 %, ${language}`, async () => {
      for (const size of [{ width: 320, height: 640 }, SIZES.phone, { width: 768, height: 1024 }, TABLET, { width: 1280, height: 800 }, SIZES.computer]) {
        const page = await open({ size, language });
        if (size.width > 320) await page.addStyleTag({ content: 'html { font-size: 200% }' });
        await views(page, texts, async (each) => {
          await checkWidth(page, `${size.width} px, ${each}, ${language}`);
          await checkTargets(page, `${size.width} px, ${each}, ${language}`);
        });
        await page.context().close();
      }
      await change({ '/system/rotation': 0 });
      for (const size of ['phone', 'computer']) {
        const page = await open({ size, language });
        await page.locator('[data-unseen]').first().waitFor();
        await checkWidth(page, `sideways, ${size}, ${language}`);
      }
    });
  }

  test('A5, A12: the keyboard reaches everything, the focus is always seen, and nothing moves for those who do not want it', async () => {
    for (const size of ['computer', 'phone']) {
      const page = await open({ size, reducedMotion: 'reduce' });
      await time(page, 'night').click();
      const all = await page.locator('button, a, input:not([type=radio])').evaluateAll((every) => every.filter((element) => element.checkVisibility()).length);
      assert.equal(await checkFocus(page, `times, ${size}`), all + 1, 'and the light, which is one stop');
      await checkCalm(page, `times, ${size}`);
    }
  });
});
