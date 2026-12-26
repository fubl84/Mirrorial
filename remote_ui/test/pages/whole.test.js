import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { MENU } from '../../src/app/menu.js';
import { differences, typeAt } from '../../src/settings/changes.js';
import { THINGS, homeOf } from '../../src/settings/homes.js';
import { getAt, idOf, isListWithIds, isObject, pathTo, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { checkWidth } from '../helpers/rules.js';
import { buildSite, openBrowser, openPage, withoutPicture } from '../helpers/site.js';

// All pages together, as the mirror gives them to a browser, with the backend itself and the invented family of the contract.

const { en } = TEXTS;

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

const button = (where, name) => where.getByRole('button', { name, exact: true });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const sheet = (page) => page.getByRole('dialog');
const stored = async (path) => getAt(await mirror.tree(), path);

// ---- Every view that has settings ----

const openAll = async (page) => {
  await page.answered();
  // What is folded away can have rows in it, and an open row something that is folded away.
  for (const closed of ['details:not([open]) > summary', 'h3 > button[aria-expanded=false]', 'details:not([open]) > summary']) {
    const each = page.locator(closed);
    for (let count = await each.count(); count; count = await each.count()) {
      await each.first().click();
      assert.ok(await each.count() < count, `it opens: ${closed}`);
    }
  }
};
const setMany = (tree, values) => Object.entries(values).reduce((next, [path, value]) => setAt(next, path, value), tree);
const go = async (page, address) => {
  await page.evaluate((next) => { window.location.hash = `#/${next}`; }, address);
  await page.answered();
  await page.evaluate(() => new Promise((resolve) => {
    let timer;
    const wait = () => { clearTimeout(timer); timer = setTimeout(resolve, 300); };
    new MutationObserver(wait).observe(document.body, { subtree: true, childList: true });
    wait();
  }));
  await page.answered(); // the first answer after a start can lead to more questions
};

// At each time of day there are other settings. Switched off there are none.
const visitTimes = async (page, look) => {
  await field(page, '/scenes/enabled').waitFor();
  for (const name of Object.values(en.mirror.times.names)) {
    const time = page.getByRole('button', { name: new RegExp(`^${name} `) });
    if (!(await time.count())) return;
    await time.click();
    await look('mirror', 'mirror/times');
  }
};

// Goes to every page and opens every row in it. After each one it calls look(page of the menu, address).
const visitPages = async (page, look) => {
  const { modules } = await mirror.tree();
  for (const address of [...MENU.map(({ id }) => id), 'mirror/celebrations', 'mirror/times', ...Object.keys(modules).map((id) => `mirror/${id}`)]) {
    await go(page, address);
    await openAll(page);
    await look(address.split('/')[0], address);
    if (address === 'mirror/times') await visitTimes(page, look);
  }
};
// And to the views that only a large screen has.
const visitAll = async (page, look) => {
  await visitPages(page, look);
  await go(page, 'mirror');
  await button(page, en.mirror.menu).click();
  await page.getByRole('button', { name: new RegExp(en.mirror.settings.gap) }).click();
  await look('mirror');
  // Where a part hangs stands beside the picture, also for one that has a page of its own.
  for (const side of ['portrait', 'landscape']) {
    await button(page, en.mirror.sides[side]).click();
    const rows = page.locator('[data-row]');
    for (const id of await rows.evaluateAll((all) => all.map((row) => row.dataset.row))) {
      await go(page, 'mirror');
      await page.locator(`[data-row="${id}"]`).click();
      await openAll(page);
      await look('mirror');
    }
  }
};

const walk = (value, path = '') => {
  const inside = isListWithIds(value) ? value.map((item) => [idOf(item), item]) : Object.entries(isObject(value) ? value : {});
  return [...(isObject(value) ? [] : [path]), ...inside.flatMap(([key, item]) => walk(item, `${path}${pathTo(key)}`))];
};

test('H2: every setting is found, on one page only and only once', async () => {
  // Some fields wait for another one: a calendar of work, the key of the other weather service, the time in the evening, the times
  // of day.
  await mirror.edit((tree) => Object.entries(tree.household.calendarRoles).reduce(
    (next, [id, role]) => setAt(next, `/household/calendarRoles${pathTo(id)}`, { ...role, role: role.role === 'person' ? 'person' : 'shared', info: null, work: true }),
    setMany(tree, { '/services/weather/provider': 'openweathermap', '/system/power/autoShutdownEnabled': true, '/scenes/enabled': true }),
  ));
  const tree = await mirror.tree();
  const { secrets } = await mirror.readSettings();
  const homeAt = (path) => homeOf(path, typeAt(tree, path));

  const page = await openPage(withoutPicture(browser), mirror);
  const pagesOf = new Map(); // { [setting]: the pages that have a field for it }
  const look = async (where) => {
    const found = await page.locator('[data-setting]').evaluateAll((all) => all.map(({ dataset }) => dataset.setting));
    assert.deepEqual(found.filter((path, at) => found.indexOf(path) !== at), [], `twice at one time on ${where}`);
    for (const path of found) pagesOf.set(homeAt(path).key, new Set([...(pagesOf.get(homeAt(path).key) ?? []), where]));
  };
  await visitAll(page, look);
  // The Slides of this family hang on it only when it is turned, and the times of day are those of the mirror as it hangs.
  await mirror.edit((now) => setAt(now, '/system/rotation', 0));
  await go(page, 'home');
  await page.reload();
  await go(page, 'mirror/times');
  await visitTimes(page, look);

  for (const [key, pages] of pagesOf) assert.deepEqual([...pages], [key.split(/[/ ]/)[0]], key);
  const stored = [...walk(tree), ...Object.keys(secrets).map((name) => `/secrets/${name}`)].map(homeAt).filter(({ page: where }) => where);
  const missing = [...new Set(stored.map((home) => home.key))].filter((key) => !pagesOf.has(key) && !THINGS.some((thing) => key.endsWith(` ${thing}`)));
  // A person, a calendar or a tile is a row of its own, and these are whole lists of them.
  assert.deepEqual(missing.sort(), ['mirror order', 'people calendars', 'people onMirror', 'people order']);
});

// ---- One word that never ends ----

test('a name without a space, longer than any screen, breaks on every page', async () => {
  const LONG = 'Donaudampfschifffahrt'.repeat(12);
  const named = (list, what = 'name') => list.map((one) => ({ ...one, [what]: LONG + one.id }));
  await mirror.edit((tree) => ({
    ...tree,
    household: { ...tree.household, members: named(tree.household.members), savedPlaces: named(tree.household.savedPlaces) },
    sources: named(tree.sources),
  }));
  const page = await openPage(withoutPicture(browser), mirror, { size: 'phone' });
  const wide = [];
  await visitPages(page, (_, address) => checkWidth(page, address).catch(({ message }) => wide.push(message)));
  assert.deepEqual(wide, []);
});

// ---- Nothing changes by itself ----

const FILES = ['config', 'household', 'calendar-sources', 'secrets'];
const pathOf = (name) => (name === 'config' ? join(mirror.dir, 'config.json') : mirror.dataFile(`${name}.json`));
const readFiles = () => Object.fromEntries(FILES.map((name) => [name, readFileSync(pathOf(name), 'utf8')]));
// All files as one tree. What the display reads is made from the rest.
const treeIn = (files) => {
  const { gridLayouts, gridLayout, shown, ...config } = JSON.parse(files.config);
  return { ...config, household: JSON.parse(files.household), sources: JSON.parse(files['calendar-sources']).sources, keys: JSON.parse(files.secrets).secrets };
};

const fill = (text) => (where) => where.locator('input').first().fill(text);
const press = (name) => (where) => where.getByRole('radio', { name, exact: true }).click();
// One field of every page: [address, path, change it, what is stored then, the file]
const FIELDS = [
  ['mirror', '/theme/fontSizeBase', fill('20'), 20, 'config'],
  ['mirror/weather_1', '/modules/weather_1/config/displayName', fill('Bei uns'), 'Bei uns', 'config'],
  ['brief', '/services/context/maxLines', press('1'), 1, 'config'],
  ['people', '/household/members/member_4/name', fill('Benno'), 'Benno', 'household'],
  ['people', '/sources/calendar_source_2/name', fill('Schule 4b'), 'Schule 4b', 'calendar-sources'],
  ['connections', '/services/llm/timeoutSeconds', fill('30'), 30, 'config'],
  ['system', '/system/timeFormat', press('12 h'), '12h', 'config'],
];

test('S3: opening everything changes nothing, and a save changes only what somebody has changed', async () => {
  const start = readFiles();
  const page = await openPage(withoutPicture(browser), mirror);
  await visitAll(page, async (where) => assert.equal(await bar(page).count(), 0, `nothing waits for a save on ${where}`));
  assert.deepEqual(readFiles(), start);

  for (const [address, path, change, value, file] of FIELDS) {
    const old = readFiles();
    await page.reload();
    await go(page, address);
    await openAll(page);
    await change(field(page, path));
    await button(bar(page), en.shell.save).click();
    await bar(page).getByText(en.shell.bar.saved, { exact: true }).waitFor();
    const now = readFiles();
    assert.deepEqual(differences(treeIn(old), treeIn(now)), [{ path, kind: 'changed' }]);
    assert.equal(getAt(treeIn(now), path), value);
    assert.deepEqual(FILES.filter((name) => now[name] !== old[name]), [file], `only this file is written: ${path}`);
  }
  assert.deepEqual(page.problems, []);
});

// ---- Two devices ----

test('S2: a tile that went to the Slides here and is removed for good on another device is a question', async () => {
  const WEATHER = '/modules/weather_1';
  const SIDEWAYS = '/layouts/landscape/places/weather_1';
  await mirror.edit((tree) => setAt(tree, SIDEWAYS, undefined));
  const page = await openPage(withoutPicture(browser), mirror, { address: 'mirror/weather_1' });
  await page.getByRole('button', { name: en.mirror.takeOff('Weather') }).click();
  await go(page, 'mirror/rotator_1');
  await button(page, `${en.shell.add}: ${en.modules.turns.slide}`).click();
  await sheet(page).getByRole('button', { name: /Bremen/ }).click();
  await mirror.edit((tree) => ['/layouts/portrait/places/weather_1', WEATHER].reduce((next, path) => setAt(next, path, undefined), tree));

  await button(bar(page), en.shell.save).click();
  await sheet(page).getByText(en.shell.both.goneThere('Weather')).waitFor();
  await button(sheet(page), en.shell.both.bringBack).click();
  await bar(page).getByText(en.shell.bar.saved, { exact: true }).waitFor();
  assert.ok(await stored(WEATHER));
  assert.ok((await stored('/modules/rotator_1/config/pages')).some(({ id }) => id === 'weather_1'));
  await row(page, 'Weather').first().waitFor();
  assert.deepEqual(page.problems, []);
});

// ---- A4: the eight journeys. Each begins at Home, and nobody has a mouse ----

const start = async () => {
  const page = await openPage(withoutPicture(browser), mirror);
  await page.getByRole('list', { name: en.home.parts.title }).waitFor();
  let clicks = 0;
  // Goes there with the Tab key, as somebody does who sees where the focus is.
  const to = async (target) => {
    await target.first().waitFor();
    for (let count = 0; count < 250; count += 1) {
      if (await target.first().evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`The Tab key does not reach ${target}`);
  };
  return Object.assign(page, {
    to,
    press: async (target, key = 'Enter') => {
      await to(target);
      await page.keyboard.press(key);
      clicks += 1;
    },
    type: async (target, text) => {
      await to(target);
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(text);
    },
    // To the field. What follows there, and Save, does not count.
    tookAtMost: (most) => assert.ok(clicks <= most, `${clicks} clicks, and ${most} are enough`),
    save: async () => {
      await page.press(button(bar(page), en.shell.save));
      await bar(page).getByText(en.shell.bar.saved, { exact: true }).waitFor();
    },
  });
};
const menu = (page, id) => page.getByRole('navigation').first().getByRole('link', { name: new RegExp(`^${en[id].title}`) });
const atHome = (page, name) => page.getByRole('list', { name: en.home.parts.title }).getByRole('link', { name });
const row = (page, name) => page.locator('h3 > button').filter({ hasText: name });

test('A4: the weather of another place', async () => {
  const page = await start();
  await page.press(atHome(page, /^Weather/));
  const place = field(page, '/modules/weather_1/config/location');
  await page.to(place.locator('input'));
  page.tookAtMost(1);
  await page.type(place.locator('input'), 'Delmen');
  await page.keyboard.press('Enter');
  await page.press(button(place, 'Delmenhorst, Deutschland'));
  await page.save();
  const { location, lat, lon } = await stored('/modules/weather_1/config');
  assert.deepEqual([location, lat, lon], ['Delmenhorst, Deutschland', 53.0508, 8.6316]);
});

test('A4: a new calendar, and whose it is', async () => {
  mirror.services['club.example.org'] = () => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen Halle 2', 'END:VCALENDAR', ''].join('\r\n');
  const page = await start();
  await page.press(menu(page, 'people'));
  await page.press(button(page, `${en.shell.add}: ${en.people.settings.calendar}`));
  const link = sheet(page).getByLabel(en.people.sheet.link, { exact: true });
  await page.to(link);
  page.tookAtMost(2);
  await page.type(link, 'https://club.example.org/geheim-turnen.ics');
  await page.press(sheet(page).getByRole('button', { name: 'Mia' }), 'Space');
  await page.press(button(sheet(page), en.people.sheet.testAndAdd));
  await sheet(page).waitFor({ state: 'hidden' });
  await row(page, 'Turnen Halle 2').waitFor();
  const { id } = (await stored('/sources')).find(({ name }) => name === 'Turnen Halle 2');
  assert.ok((await stored('/household/members/member_3/calendarIds')).includes(id));
});

test('A4: whose a calendar is', async () => {
  const page = await start();
  await page.press(menu(page, 'people'));
  await page.press(row(page, 'Schule 3b'));
  const ben = field(page, '/household/calendarRoles/calendar_source_2').getByRole('button', { name: 'Ben' });
  await page.to(ben);
  page.tookAtMost(2);
  await page.press(ben, 'Space');
  await page.save();
  assert.ok((await stored('/household/members/member_4/calendarIds')).includes('calendar_source_2'));
});

test('A4: another name for a tile', async () => {
  const page = await start();
  const path = '/modules/ha_1/config/entityCards/sensor.sonde_schlafzimmer_temperatur/name';
  await page.press(atHome(page, /^Smart Home/));
  await page.press(page.locator('h3 > button').filter({ hasText: 'Schlafzimmer' }));
  await page.to(field(page, path).locator('input'));
  page.tookAtMost(2);
  await page.type(field(page, path).locator('input'), 'Oben');
  await page.save();
  assert.equal(await stored(path), 'Oben');
});

test('A4: whether a key is stored', async () => {
  const page = await start();
  await page.press(menu(page, 'connections'));
  const { names, states } = en.connections;
  for (const [id, state] of [['googleRoutes', states.not_asked], ['openRouteService', states.key_unused], ['aviationStack', states.no_key]]) {
    await row(page, names[id]).getByText(state, { exact: true }).filter({ visible: true }).waitFor();
  }
  page.tookAtMost(1);
});

test('A4: a mistake is taken back', async () => {
  await mirror.edit((tree) => setAt(tree, '/household/members/member_4/name', 'Bne'));
  const page = await start();
  await page.press(button(page, en.shell.last.title));
  const undo = button(page.getByRole('region', { name: en.shell.last.title }), en.shell.undo);
  await page.to(undo);
  page.tookAtMost(1);
  await page.press(undo);
  await bar(page).getByText(en.shell.bar.restored).waitFor();
  assert.equal(await stored('/household/members/member_4/name'), 'Ben');
});

test('A4: a part moves', async () => {
  const page = await start();
  await page.press(menu(page, 'mirror'));
  const weather = page.locator('[data-part="weather_1"]');
  await page.to(weather);
  page.tookAtMost(1);
  await page.press(weather, 'ArrowLeft');
  await page.save();
  assert.equal((await stored('/layouts/portrait/places/weather_1')).x, 0);
});

test('A4: a new key in the place of the old one', async () => {
  mirror.services['routes.googleapis.com'] = () => ({ routes: [{ duration: '600s' }] });
  const page = await start();
  await page.press(menu(page, 'connections'));
  await page.press(row(page, 'Google Routes'));
  const replace = button(page, `${en.shell.secret.replace}: Google Routes`);
  await page.to(replace);
  page.tookAtMost(2);
  await page.press(replace);
  await page.type(sheet(page).locator('input').last(), 'geheim-neu');
  await page.press(button(sheet(page), en.shell.secret.testAndSave));
  await sheet(page).waitFor({ state: 'hidden' });
  assert.equal(mirror.inFile('secrets').secrets['routes.google'].value, 'geheim-neu');
});
