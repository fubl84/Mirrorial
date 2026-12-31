import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { endFrom, nameOfWay, newWay, placesIn } from '../../src/modules/ways/ways.js';
import { homeOf } from '../../src/settings/homes.js';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { partOf, refusal, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTargets, checkTitle, checkWidth } from '../helpers/rules.js';
import { buildSite, comesIntoView, openBrowser, openPage, withoutPicture } from '../helpers/site.js';
import { addGoogle, addHouse } from '../modules/house.js';

// The settings of every part in a real browser, with the real backend behind them. Home Assistant and Google are invented
// (test/modules/house.js), and the page around the forms is test/modules/ModulePage.jsx.

const { en } = TEXTS;
const { tiles: TILE, ways: WAY, turns: TURN } = en.modules;
const addButtons = ({ shell, mirror: { settings }, modules: { turns } }) => ({ tile: `${shell.add}: ${settings.tile}`, way: `${shell.add}: ${settings.way}`, slide: `${shell.add}: ${turns.slide}` });
const ADD = addButtons(en);
const TILES = '/modules/ha_1/config/entityCards';
const BEDROOM = 'sensor.sonde_schlafzimmer_temperatur';
const BATH = 'sensor.sonde_bad_temperatur';
const WAYS = '/modules/travel_1/config/items';
const PAGES = '/modules/rotator_1/config/pages';

let site;
let browser;
let mirror;
let house;
let google;
before(async () => {
  site = await buildSite('test/modules/site.html');
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
beforeEach(async (t) => {
  mirror = await startMirror({ folder: site.folder });
  house = addHouse(mirror);
  google = addGoogle(mirror);
  t.after(async () => {
    await Promise.all(browser.contexts().map((context) => context.close()));
    await mirror.close();
  });
});

// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).waitFor({ state: 'visible', timeout: 6000 });
const gone = (locator) => locator.waitFor({ state: 'hidden', timeout: 6000 });
const removed = (page, name) => page.locator('p:not([role=status])').filter({ hasText: en.shell.isRemoved(name) }); // the same words are read out
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const input = (page, path) => field(page, path).locator('input, select').first();
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const focused = (page) => page.evaluate(() => {
  const element = document.activeElement;
  return element.getAttribute('aria-label') ?? (element.querySelector('.font-semibold') ?? element).textContent;
});
const stored = async (path) => getAt(await mirror.tree(), path);
const idsOf = (list) => list.map(({ id, entityId }) => id ?? entityId);
const save = async (page) => {
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved, { exact: true }));
};
const openAll = async (page) => {
  const closed = page.locator('h3 > button[aria-expanded=false]');
  while (await closed.count()) await closed.first().click();
};
const open = async (address, options) => {
  const page = await openPage(withoutPicture(browser), mirror, { address, ...options });
  await seen(page.locator('h1'));
  return page;
};
const openTiles = async (options) => {
  const page = await open('mirror/ha_1', options);
  await seen(page.getByText('18,5°C').first());
  return page;
};
const names = (page) => page.locator('h3 > button').evaluateAll((all) => all.map((each) => each.getAttribute('aria-label') ?? each.querySelector('.font-semibold').textContent));
// A row by the name of what it is about.
const rowOf = (page, name) => page.locator('h3 > button').filter({ has: page.locator('.font-semibold').getByText(name, { exact: true }) });
const removeRow = async (page, name) => {
  if (await rowOf(page, name).getAttribute('aria-expanded') === 'false') await rowOf(page, name).click();
  await button(page, `${en.shell.remove}: ${name}`).click();
};

// ---- every field ----

const fill = (value) => (page, path) => input(page, path).fill(value);
const press = (name) => (page, path) => field(page, path).getByRole('radio', { name, exact: true }).click();
const choose = (value) => (page, path) => input(page, path).selectOption(value);
const switchIt = (page, path) => input(page, path).click();
const pickTown = (text, label) => async (page, path) => {
  await input(page, path).fill(text);
  await field(page, path).getByRole('button', { name: en.shell.place.search }).click();
  await field(page, path).getByRole('button', { name: label }).click();
};
// [address, path, change it, what the mirror stores then, set it back]
const FIELDS = [
  ['mirror/clock_1', '/modules/clock_1/config/showSeconds', switchIt, true, switchIt],
  ['mirror/weather_1', '/modules/weather_1/config/location', pickTown('Delmen', 'Delmenhorst, Deutschland'), 'Delmenhorst, Deutschland', pickTown('Bremen', 'Bremen, Deutschland')],
  ['mirror/weather_1', '/modules/weather_1/config/displayName', fill('Bei uns'), 'Bei uns', fill('Bremen')],
  ['mirror/calendar_1', '/modules/calendar_1/config/viewMode', press('List'), 'list', press('One card per day')],
  ['mirror/calendar_1', '/modules/calendar_1/config/maxItems', fill('9'), 9, fill('6')],
  ['mirror/calendar_1', '/modules/calendar_1/config/daysToShow', fill('7'), 7, fill('4')],
  [`mirror/ha_1/${BEDROOM}`, `${TILES}/${BEDROOM}/name`, fill('Oben'), 'Oben', fill('Schlafzimmer')],
  [`mirror/ha_1/${BATH}`, `${TILES}/${BATH}/color`, press('Blue'), '#3b82f6', press('Standard')],
  [`mirror/ha_1/${BATH}`, `${TILES}/${BATH}/displayType`, press('Large'), 'large', press('Medium')],
  [`mirror/ha_1/${BATH}`, `${TILES}/${BATH}/icon`, press('Home'), 'home', press('Automatic')],
  ['mirror/travel_1/travel_route_1', `${WAYS}/travel_route_1/originType`, choose('saved_place place_1'), 'saved_place', choose('home')],
  ['mirror/travel_1/travel_route_1', `${WAYS}/travel_route_1/destinationType`, choose('home_airport'), 'home_airport', choose('member_work member_1')],
  ['mirror/travel_1/travel_route_1', `${WAYS}/travel_route_1/mode`, press('Bus and train'), 'public_transport', press('Car')],
  ['mirror/travel_1/travel_route_1', `${WAYS}/travel_route_1/label`, fill('Arbeit'), 'Arbeit', fill('Büro')],
  ['mirror/travel_1/travel_route_1', `${WAYS}/travel_route_1/enabled`, switchIt, false, switchIt],
  ['mirror/rotator_1', '/modules/rotator_1/config/rotationSeconds', fill('30'), 30, fill('15')],
  ['mirror/rotator_1', '/modules/rotator_1/config/animation', press('Grow'), 'lift', press('Fade')],
];

test('every field says that it is not saved, can be set back by hand, and is stored', async () => {
  const start = await mirror.tree();
  for (const [address, path, change, value, setBack] of FIELDS) {
    const page = await open(address);
    const isMarked = field(page, path).getByText(en.shell.notSaved);
    await change(page, path);
    await seen(isMarked);
    assert.equal(await page.locator('[data-setting]').getByText(en.shell.notSaved).count(), 1, `only this one is marked: ${path}`);
    await setBack(page, path);
    await gone(isMarked);
    await gone(bar(page));
    await change(page, path);
    await save(page);
    assert.equal(await stored(path), value, path);
    await page.context().close();
    await mirror.edit(() => start);
  }
});

test('every setting of a part stands once on its own page, and nowhere else', async () => {
  const { modules } = await mirror.tree();
  const page = await open('mirror');
  const found = [];
  for (const id of Object.keys(modules)) {
    await page.evaluate((address) => { window.location.hash = `#/${address}`; }, `mirror/${id}`);
    await page.waitForFunction((wanted) => document.title.startsWith(wanted), en.modules.types[modules[id].type]);
    await openAll(page);
    found.push(...await page.locator('[data-setting]').evaluateAll((all) => all.map((each) => each.dataset.setting)));
  }
  const keyOf = (path) => homeOf(path, modules[path.split('/')[2]].type).key;
  const keys = found.map(keyOf);
  assert.deepEqual(keys.filter((key, at) => keys.indexOf(key) !== at), []);
  // What a tile, a way or a page is, is its row. How the text of a page stands is beside the picture.
  const values = Object.entries(modules).flatMap(([id, { config }]) => Object.entries(config).flatMap(([name, value]) => [
    `/modules/${id}/config/${name}`,
    ...(Array.isArray(value) && name !== 'pages' ? value.flatMap((item) => Object.keys(item).filter((key) => !['id', 'entityId'].includes(key)).map((key) => `/modules/${id}/config/${name}/${item.id ?? item.entityId}/${key}`)) : []),
  ]));
  assert.deepEqual(values.filter((path) => !keys.includes(keyOf(path))), []);
});

test('two weather parts keep two places', async () => {
  const other = await stored('/modules/rotator_weather_1/config');
  const page = await open('mirror/weather_1');
  await pickTown('Delmen', 'Delmenhorst, Deutschland')(page, '/modules/weather_1/config/location');
  await save(page);
  const { location, lat, lon } = await stored('/modules/weather_1/config');
  assert.deepEqual([location, lat, lon], ['Delmenhorst, Deutschland', 53.0508, 8.6316]);
  assert.deepEqual(await stored('/modules/rotator_weather_1/config'), other);
});

test('the weather says that a street is not looked up', async () => {
  const page = await open('mirror/weather_1');
  await seen(page.getByText(en.modules.weather.onlyTowns));
  await input(page, '/modules/weather_1/config/location').fill('Lindenweg 4');
  await button(page, en.shell.place.search).click();
  await seen(page.getByText(en.shell.place.howTown));
  await gone(bar(page));
});

// ---- tiles ----

test('a tile shows its name, its value and the name in Home Assistant, and only the tiles are asked for', async () => {
  const page = await openTiles();
  assert.deepEqual(await names(page), ['Schlafzimmer', 'Bad', 'Flur', 'Fenster Küche']);
  await seen(page.getByText(TILE.origin('Sonde Schlafzimmer Temperatur')));
  await seen(page.getByText(TILE.isConnected));
  assert.deepEqual([...new Set(house.asked)].sort(), (await stored(TILES)).map(({ entityId }) => `/api/states/${entityId}`).sort());
});

test('an empty name is the one from Home Assistant, and blanks nobody sees are not stored', async () => {
  const page = await openTiles();
  await rowOf(page, 'Bad').click();
  await input(page, `${TILES}/${BATH}/name`).fill('');
  await seen(rowOf(page, 'Sonde Bad Temperatur'));
  await input(page, `${TILES}/${BATH}/name`).fill('  Bad   oben ');
  await input(page, `${TILES}/${BATH}/name`).blur();
  await save(page);
  assert.equal(await stored(`${TILES}/${BATH}/name`), 'Bad oben');

  // A phone can save while the field still has the focus, and a page can be loaded again in the middle of a word.
  await input(page, `${TILES}/${BATH}/name`).fill('Bad ');
  assert.equal(await input(page, `${TILES}/${BATH}/name`).inputValue(), 'Bad ', 'the next word can follow');
  await page.reload();
  await save(page);
  assert.equal(await stored(`${TILES}/${BATH}/name`), 'Bad');
});

test('the name of a tile can be read beside it, and a screen reader hears its value', async () => {
  const page = await openTiles({ size: 'phone' });
  await seen(rowOf(page, 'Bad'));
  await seen(page.getByRole('button', { name: '21,4°C Bad In Home Assistant: Sonde Bad Temperatur', exact: true }));
  await seen(page.getByRole('button', { name: /^AN Flur / }));
  await seen(page.getByText(TILE.isOrigin), 'the window has no name of its own');
});

test('a colour is on the preview at once, for on and for off', async () => {
  const page = await openTiles();
  await rowOf(page, 'Flur').click();
  await seen(page.getByText(TILE.when.on));
  const colors = () => page.locator('figure > span').evaluateAll((all) => all.map((each) => each.style.background));
  const before = await colors();
  await field(page, `${TILES}/light.flur_eg/color`).getByRole('radio', { name: 'Purple' }).click();
  const now = await colors();
  assert.equal(now.length, 2);
  assert.ok(now.every((each, at) => each !== before[at]) && now[0] !== now[1]);
  assert.match(now[0], /rgb\(168, 85, 247\)/);
});

const grip = (page, name) => page.getByRole('button', { name: new RegExp(`^Move ${name}, number`) });

test('the order of the tiles can be changed with the mouse, the keyboard and the buttons', async () => {
  const page = await openTiles();
  const [from, to] = [await grip(page, 'Schlafzimmer').boundingBox(), await grip(page, 'Bad').boundingBox()];
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, to.y + 40, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector('h3 > button .font-semibold').textContent === 'Bad');
  assert.deepEqual(await names(page), ['Bad', 'Schlafzimmer', 'Flur', 'Fenster Küche']);
  await seen(field(page, TILES).getByText(en.shell.notSaved));

  await grip(page, 'Flur').focus();
  await page.keyboard.press('ArrowUp');
  assert.deepEqual(await names(page), ['Bad', 'Flur', 'Schlafzimmer', 'Fenster Küche']);
  assert.match(await focused(page), /^Move Flur, number 2/);

  await rowOf(page, 'Bad').click();
  await button(page, en.shell.order.down).click();
  assert.deepEqual(await names(page), ['Flur', 'Bad', 'Schlafzimmer', 'Fenster Küche']);
  await save(page);
  assert.deepEqual(idsOf(await stored(TILES)), ['light.flur_eg', BATH, BEDROOM, 'binary_sensor.fenster_kueche']);
});

test('a removed tile stays in its place until somebody saves, and can be kept', async () => {
  const before = await stored(TILES);
  const page = await openTiles();
  await removeRow(page, 'Bad');
  await seen(removed(page, 'Bad'));
  assert.equal(await focused(page), en.shell.keepIt('Bad'));
  await page.keyboard.press('Enter');
  assert.deepEqual(await names(page), ['Schlafzimmer', 'Bad', 'Flur', 'Fenster Küche']);
  assert.equal(await focused(page), 'Bad');
  await gone(bar(page));

  // Also the first and all of them.
  for (const name of ['Schlafzimmer', 'Bad', 'Flur', 'Fenster Küche']) await removeRow(page, name);
  await seen(page.getByText(TILE.none));
  const rows = await page.locator('p:not([role=status])').filter({ hasText: /is removed when you save$/ }).allTextContents();
  assert.deepEqual(rows, ['Schlafzimmer', 'Bad', 'Flur', 'Fenster Küche'].map(en.shell.isRemoved));
  for (const name of ['Flur', 'Schlafzimmer', 'Fenster Küche']) await button(page, en.shell.keepIt(name)).click();
  await save(page);
  assert.deepEqual(await stored(TILES), before.filter(({ entityId }) => entityId !== BATH));
  await gone(removed(page, 'Bad'));
});

test('a new tile is found by its name or its kind, and stands at the end', async () => {
  const page = await openTiles();
  await button(page, ADD.tile).click();
  const sheet = page.getByRole('dialog');
  await page.keyboard.type('Steck'); // at once, the house has not answered yet
  await seen(sheet.getByText(TILE.search.found(14)));
  await sheet.getByLabel(TILE.search.label).fill('');
  await seen(sheet.getByText(TILE.search.found(21)));
  await button(sheet, TILE.search.more).click();
  assert.equal(await sheet.getByRole('listitem').count(), 21);
  await sheet.getByLabel(TILE.search.kind).selectOption('lock');
  await seen(sheet.getByText(TILE.search.found(1)));
  await sheet.getByLabel(TILE.search.kind).selectOption('');
  await sheet.getByLabel(TILE.search.label).fill('haustur');
  await button(sheet, TILE.search.addIt('Haustür')).click();
  assert.equal(await focused(page), TILE.search.isAdded('Haustür'), 'somebody with a keyboard goes on from here');
  await button(sheet, TILE.search.done).click();
  assert.deepEqual((await names(page)).at(-1), 'Haustür');
  // A new one that nobody has saved is gone at once.
  await removeRow(page, 'Haustür');
  await gone(bar(page));
  assert.equal(await focused(page), ADD.tile);
  await button(page, ADD.tile).click();
  await button(sheet, TILE.search.addIt('Haustür')).click();
  await button(sheet, TILE.search.done).click();
  await save(page);
  assert.deepEqual((await stored(TILES)).at(-1), { entityId: 'lock.haustuer', icon: 'auto', displayType: 'small', name: '', color: '' });
});

test('on a phone a new tile is in view after the search, with the keyboard at it', async () => {
  const page = await openTiles({ size: 'phone' });
  await button(page, ADD.tile).tap();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel(TILE.search.label).fill('haustur');
  await button(sheet, TILE.search.addIt('Haustür')).tap();
  await button(sheet, TILE.search.done).tap();
  await page.waitForFunction(() => document.activeElement?.closest('[data-thing="lock.haustuer"]'));
  await comesIntoView(page.locator('[data-thing="lock.haustuer"] h3'), 'the new tile');
});

test('a tile without a value says why', async () => {
  house.things = house.things.filter(({ entity_id: id }) => id !== BATH).map((thing) => (thing.entity_id === 'light.flur_eg' ? { ...thing, state: 'unavailable' } : thing));
  const page = await openTiles();
  await seen(page.getByText(TILE.gone).first());
  await seen(rowOf(page, 'Flur').locator('.text-amber').getByText(TILE.noValue), 'a small tile has no room for it');
  await page.context().close();

  house.refuses = true;
  const refused = await open('mirror/ha_1');
  await seen(refused.getByText(TILE.problems.auth));
  await seen(refused.getByText(TILE.isNotConnected));
  assert.equal(await refused.getByText(TILE.noConnection, { exact: true }).count(), 2, 'on the tiles that have room for it');
  house.refuses = false;
  await button(refused, en.shell.tryAgain).click();
  await seen(refused.getByText('18,5°C'));
  await gone(refused.getByText(TILE.problems.auth));
});

test('a tile keeps its name when Home Assistant goes silent, and the page goes on with the answer that a sheet got', async () => {
  await mirror.edit((tree) => setAt(tree, `${TILES}/${BATH}/name`, ''));
  const page = await openTiles();
  await page.clock.install();
  await page.reload();
  await seen(rowOf(page, 'Sonde Bad Temperatur'));
  const all = house.things;
  house.things = null;
  await page.clock.runFor(31_000);
  await seen(page.getByText(TILE.problems.network));
  await seen(rowOf(page, 'Sonde Bad Temperatur'));

  await button(page, ADD.tile).click();
  const sheet = page.getByRole('dialog');
  await seen(sheet.getByText(TILE.problems.network));
  house.things = all;
  await button(sheet, en.shell.tryAgain).click();
  await seen(sheet.getByText(TILE.search.found(21)));
  await button(sheet, TILE.search.done).click();
  await seen(page.getByText('18,5°C').first());
  await gone(page.getByText(TILE.problems.network));
});

// ---- ways ----

const wayRow = (page, name) => page.locator('h3 > button').filter({ hasText: name });
// The time stands beside the way or below it, by the width of the page.
const says = (page, name, text) => wayRow(page, name).getByText(text).filter({ visible: true });

test('a way has its time beside it, and a question for each is enough', async () => {
  const page = await open('mirror/travel_1');
  await seen(says(page, 'Büro', '24 min'));
  await seen(says(page, 'Schule', /^about \d+ min$/));
  assert.equal(google.asked.length, 1, 'the way by bike is estimated');
  await wayRow(page, 'Schule').click();
  await seen(page.getByText(WAY.googleLeftOut));
  await wayRow(page, 'Schule').click();
  // A name leads to no question, and neither does the order.
  await wayRow(page, 'Büro').click();
  await input(page, `${WAYS}/travel_route_1/label`).fill('Arbeit');
  await button(page, en.shell.order.down).click();
  await page.waitForTimeout(1500);
  assert.equal(mirror.requests.filter(({ path }) => path === '/display/travel-time').length, 2, 'only the new order was asked for');
  assert.equal(google.asked.length, 1);
});

test('a way without a name is called the same on the page and on the wall', async () => {
  const tree = await mirror.tree();
  const words = TEXTS[tree.system.displayLocale];
  const places = placesIn(tree, words);
  const ways = places.filter(({ address }) => address).map(({ key }, at) => newWay(`way_${at}`, { from: { type: 'home' }, to: endFrom(key), mode: 'bike' }));
  assert.ok(ways.length >= 7);
  const { json: { items } } = await mirror.ask('POST', '/api/display/travel-time', { items: ways });
  assert.deepEqual(ways.map((way) => nameOfWay(way, places, words)), items.map(({ label }) => label));
});

test('a new way goes to a place that the mirror knows, as this person usually travels', async () => {
  const page = await open('mirror/travel_1');
  await button(page, ADD.way).click();
  const sheet = page.getByRole('dialog');
  const add = button(sheet, WAY.addIt);
  assert.equal(await add.getAttribute('aria-disabled'), 'true');
  await sheet.getByLabel(WAY.where).selectOption({ label: 'Schwimmbad' });
  await add.click();
  await gone(sheet);
  await seen(says(page, 'Schwimmbad', '24 min'));
  await save(page);
  const { id, ...way } = (await stored(WAYS)).at(-1);
  assert.match(id, /^travel_route_/);
  assert.deepEqual(way, {
    label: '', enabled: true, mode: 'car',
    originType: 'home', originReferenceId: '', originLabel: '', originAddress: '',
    destinationType: 'saved_place', destinationReferenceId: 'place_1', destinationLabel: '', destinationAddress: '',
  });
});

test('a way to another address is worked out after it was chosen, not while somebody types', async () => {
  const page = await open('mirror/travel_1');
  await seen(says(page, 'Büro', '24 min'));
  await wayRow(page, 'Büro').click();
  const asked = google.asked.length;
  await input(page, `${WAYS}/travel_route_1/destinationType`).selectOption({ label: WAY.other });
  const address = page.getByLabel(WAY.addressOf.to);
  await seen(says(page, 'Büro', WAY.problems.no_to()));
  await address.pressSequentially('Lindenweg 4, Bremen', { delay: 10 });
  await page.waitForTimeout(1300);
  assert.equal(google.asked.length, asked);
  await button(page, en.shell.place.search).click();
  await page.getByRole('button', { name: /^Lindenweg 4/ }).click();
  await seen(says(page, 'Büro', '24 min'));
  assert.equal(google.asked.length, asked + 1);
  await save(page);
  const way = await stored(`${WAYS}/travel_route_1`);
  assert.deepEqual([way.destinationType, way.destinationReferenceId], ['custom', '']);
  assert.match(way.destinationAddress, /^Lindenweg 4/);
});

test('when nothing may leave the house, an address is taken as it is, and the way says why it has no time', async () => {
  await mirror.edit((tree) => setAt(tree, '/services', { ...tree.services, llm: { ...tree.services.llm, privacyMode: 'local-only' }, travel: { ...tree.services.travel, googleRoutesEnabled: false } }));
  const page = await open('mirror/travel_1/travel_route_1');
  await input(page, `${WAYS}/travel_route_1/destinationType`).selectOption({ label: WAY.other });
  await page.getByLabel(WAY.addressOf.to).fill('Lindenallee 3, Bremen');
  const asItIs = en.shell.place.asItIs;
  await seen(page.getByText(WAY.takeAsItIs(asItIs)));
  await gone(page.getByText(en.shell.place.notChosen));
  await button(page, asItIs).click();
  await seen(page.getByText(WAY.problems.search_off()).last());
  assert.equal(await page.getByRole('link', { name: en.modules.brief.open }).getAttribute('href'), '#/brief');
  await save(page);
  assert.equal(await stored(`${WAYS}/travel_route_1/destinationAddress`), 'Lindenallee 3, Bremen');
});

test('a way that cannot be worked out says why in its row, and leads to where it can be put right', async () => {
  google.minutes = refusal(403);
  const page = await open('mirror/travel_1');
  await seen(says(page, 'Büro', /^Google Routes refuses the key\./));
  await wayRow(page, 'Büro').click();
  assert.equal(await page.getByRole('link', { name: WAY.toService('Google Routes') }).getAttribute('href'), '#/connections/googleRoutes');
  await page.context().close();

  await mirror.edit((tree) => ({ ...tree, services: { ...tree.services, travel: { ...tree.services.travel, homeAirport: '' } } }));
  const next = await open('mirror/travel_1/travel_route_1');
  await seen(input(next, `${WAYS}/travel_route_1/destinationType`));
  assert.ok(!(await input(next, `${WAYS}/travel_route_1/destinationType`).locator('option').allTextContents()).includes('Airport'), 'a place without an address is not offered');
});

test('a way to a place that another device took away says so', async () => {
  const page = await open('mirror/travel_1');
  await seen(says(page, 'Büro', '24 min'));
  // Another device takes the school away. This page learns it with the answer.
  await mirror.edit((tree) => setAt(tree, '/household/members/member_3', undefined));
  await wayRow(page, 'Büro').click();
  await field(page, `${WAYS}/travel_route_1/mode`).getByRole('radio', { name: 'Bus and train' }).click();
  await seen(says(page, 'Schule', WAY.problems.no_to()));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await seen(says(page, 'Schule', WAY.problems.gone()));
});

test('a way can be removed and kept, and one that is not shown is not asked for', async () => {
  const page = await open('mirror/travel_1/travel_route_2');
  await button(page, `${en.shell.remove}: Schule`).click();
  await seen(removed(page, 'Schule'));
  await button(page, en.shell.keepIt('Schule')).click();
  await gone(bar(page));
  await wayRow(page, 'Büro').click();
  await input(page, `${WAYS}/travel_route_1/enabled`).click();
  await seen(says(page, 'Büro', WAY.hidden));
  await page.waitForTimeout(1300);
  assert.deepEqual(mirror.requests.filter(({ path }) => path === '/display/travel-time').at(-1).body.items.map(({ id }) => id), ['travel_route_2']);
});

// ---- the next hours ----

test('the next hours lead to the calendars', async () => {
  await mirror.edit((tree) => setAt(tree, '/modules/hours_1', partOf('hours_ahead', {})));
  const page = await open('mirror/hours_1');
  assert.equal(await page.getByRole('link', { name: en.modules.hours.open }).getAttribute('href'), '#/people');
});

// ---- pollen, UV and air ----

const AIR = '/modules/air_1/config';
const everything = { pollen: { alder: true, birch: true, grass: true, mugwort: true, ragweed: true, olive: true }, uv: true, air: true };

test('the kinds of pollen are chosen one by one, and UV and the air each have a switch', async () => {
  await mirror.edit((tree) => setAt(tree, '/modules/air_1', partOf('air', everything)));
  const page = await open('mirror/air_1');
  const kinds = field(page, `${AIR}/pollen`).getByRole('button');
  assert.deepEqual(await kinds.allTextContents(), Object.values(en.modules.air.kinds));
  await button(page, 'Olive').click();
  await button(page, 'Birch').click();
  await button(page, 'Birch').click();
  await input(page, `${AIR}/uv`).click();
  assert.deepEqual(await kinds.evaluateAll((all) => all.map((kind) => kind.getAttribute('aria-pressed'))), ['true', 'true', 'true', 'true', 'true', 'false']);
  await save(page);
  assert.deepEqual(await stored(AIR), { ...everything, pollen: { ...everything.pollen, olive: false }, uv: false });
  assert.deepEqual(await page.locator('main a[target=_blank]').allTextContents(), ['Open-Meteo.com', 'CAMS ENSEMBLE, Copernicus']);
});

test('the form for pollen, UV and air follows the rules of every page, also at 320 px', async () => {
  await mirror.edit((tree) => setAt(tree, '/modules/air_1', partOf('air', everything)));
  for (const [size, language] of [['computer', 'en'], ['phone', 'de'], [{ width: 320, height: 640 }, 'de']]) {
    const page = await open('mirror/air_1', { size, language });
    await seen(button(page, TEXTS[language].modules.air.kinds.ragweed));
    await (size.width ? checkWidth(page, `air 320 ${language}`) : checkRules(page, `air ${size} ${language}`));
    await page.context().close();
  }
});

// ---- the departures ----

const BUS = '/modules/bus_1/config';
const { departures: BUSES } = en.modules;
const openBus = async (config = {}, options) => {
  await mirror.edit((tree) => setAt(tree, '/modules/bus_1', partOf('departures', { stop: { name: '', town: '', lat: null, lon: null }, walkMinutes: 0, lines: [], ...config })));
  return open('mirror/bus_1', options);
};
const STERN = { name: 'Am Stern', town: 'Bremen', lat: 53.0897, lon: 8.8372 };
const pressed = (page) => field(page, `${BUS}/lines`).locator('button[aria-pressed=true]').allTextContents();
const chip = (page, name) => field(page, `${BUS}/lines`).getByRole('button', { name, exact: true });
const linesAsked = () => mirror.requests.filter(({ path }) => path === '/departures/lines');

test('the stop near the home, its line and one direction of it', async () => {
  const page = await openBus();
  assert.equal(linesAsked().length, 0, 'there is no stop yet');
  await seen(page.getByText(BUSES.near));
  assert.deepEqual(await page.locator('button', { hasText: /\d k?m$/ }).allTextContents(), ['Lindenweg80 m', 'Am Stern740 m', 'Kulenkampffallee1 km']);
  await page.getByRole('button', { name: 'Am Stern 740 m' }).click();
  await seen(field(page, `${BUS}/stop`).getByText('Am Stern, Bremen'));
  await seen(chip(page, '24'));
  assert.deepEqual(await field(page, `${BUS}/lines`).locator('button').allTextContents(), [BUSES.allLines, '6', '24']);
  assert.deepEqual(await pressed(page), [BUSES.allLines]);

  await chip(page, '6').click();
  await seen(page.getByText(BUSES.directionsOf('6')));
  assert.deepEqual(await pressed(page), ['6', BUSES.allDirections]);
  await chip(page, 'Universität, Riensberg').click();
  assert.deepEqual(await pressed(page), ['6', 'Universität, Riensberg']);
  await input(page, `${BUS}/walkMinutes`).fill('7');
  await save(page);
  assert.deepEqual(await stored(BUS), { stop: STERN, walkMinutes: 7, lines: [{ id: '6', to: ['Universität', 'Riensberg'] }] });
});

test('another stop by its name, and the lines of the one before are gone', async () => {
  const page = await openBus({ stop: STERN, lines: [{ id: '6', to: [] }] });
  await button(page, en.shell.place.change).click();
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'INPUT');
  await button(page, en.shell.cancel).click();
  assert.equal(await focused(page), en.shell.place.change);
  assert.equal(await bar(page).count(), 0);

  await button(page, en.shell.place.change).click();
  await page.keyboard.type('Nirgendwo');
  await page.keyboard.press('Enter');
  await seen(page.getByText(en.shell.place.notFound('Nirgendwo')));
  await input(page, `${BUS}/stop`).fill('Kulenkamp');
  await page.keyboard.press('Enter');
  await button(page, 'Kulenkampffallee, Bremen').click();
  assert.equal(await focused(page), en.shell.place.change);
  await save(page);
  assert.deepEqual(await stored(BUS), { stop: { name: 'Kulenkampffallee', town: 'Bremen', lat: 53.0896, lon: 8.8437 }, walkMinutes: 0, lines: [] });
});

test('chosen lines stay when Transitous is silent, and the page says why there are no others', async () => {
  mirror.services['api.transitous.org'] = () => refusal(502);
  const page = await openBus({ stop: STERN, lines: [{ id: '6', to: ['Universität'] }, { id: 'N7', to: [] }] });
  await seen(field(page, `${BUS}/lines`).getByText(BUSES.problems.network));
  assert.deepEqual(await field(page, `${BUS}/lines`).locator('button').allTextContents(), [BUSES.allLines, '6', 'N7', BUSES.allDirections, 'Universität']);
  await chip(page, 'Universität').click();
  await chip(page, 'N7').click();
  await save(page);
  assert.deepEqual(await stored(`${BUS}/lines`), [{ id: '6', to: [] }]);
  await button(page, en.shell.place.change).click();
  await seen(page.getByText(BUSES.problems.network).first());
});

test('without the home, or when nothing may leave the house, there is only the search', async () => {
  await mirror.edit((tree) => setAt(tree, '/services/llm/privacyMode', 'local-only'));
  await seen((await openBus()).getByText(BUSES.nearIsOff));
  await mirror.edit((tree) => setAt(setAt(tree, '/services/llm/privacyMode', 'off'), '/household/home', { ...getAt(tree, '/household/home'), address: '', location: null }));
  await seen((await openBus()).getByText(BUSES.noHome));
});

test('a walk of more than an hour is not taken', async () => {
  const page = await openBus({ stop: STERN });
  await input(page, `${BUS}/walkMinutes`).fill('61');
  await page.keyboard.press('Tab');
  await seen(field(page, `${BUS}/walkMinutes`).getByText(en.shell.between(0, 60)));
});

test('the rules of every page, with long names and also at 320 px', async () => {
  const stop = { ...STERN, name: 'Zentralomnibusbahnhof/Donaudampfschifffahrtsgesellschaftsplatz' };
  for (const [size, language] of [['computer', 'en'], ['phone', 'de'], [{ width: 320, height: 640 }, 'de']]) {
    const page = await openBus({ stop, lines: [{ id: '6', to: [] }, { id: 'Schienenersatzverkehr', to: ['Donaudampfschifffahrtsgesellschaftsplatz Nord'] }] }, { size, language });
    const where = `departures ${size.width ?? size} ${language}`;
    const check = () => (size.width ? checkWidth(page, where) : checkRules(page, where));
    await seen(chip(page, '24'));
    await check();
    await button(page, TEXTS[language].shell.place.change).click();
    await seen(page.getByText(TEXTS[language].modules.departures.near));
    await check();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    if (size === 'phone') await checkWidth(page, `${where} with text of 200 %`);
    await page.context().close();
  }
});

// ---- the house check ----

const CHECK = '/modules/house_1/config/things';
const { house: HOUSE } = en.modules;
const inHouse = (id, name, state, deviceClass) => ({ entity_id: id, state, attributes: { friendly_name: name, ...(deviceClass && { device_class: deviceClass }) } });
const WINDOWS = ['Bad', 'Küche', 'Mia'].map((room, at) => inHouse(`binary_sensor.window_${at + 1}`, `Fenster ${room}`, 'off', 'window'));
const HOME = [
  ...WINDOWS,
  inHouse('binary_sensor.terrace', 'Terrassentür', 'off', 'door'),
  inHouse('binary_sensor.hall', 'Bewegung Flur', 'off', 'motion'),
  inHouse('binary_sensor.water', 'Waschküche', 'off', 'moisture'),
  inHouse('lock.front', 'Haustür', 'locked'),
  inHouse('light.hall', 'Licht Flur', 'off'),
  inHouse('light.bath', 'Licht Bad', 'off'),
  inHouse('switch.stove', 'Herd', 'off'),
  inHouse('sensor.bath', 'Temperatur Bad', '21'),
];
const checked = (...ids) => ids.map((entityId) => ({ entityId, name: '' }));
const openCheck = async (things = [], { address = 'mirror/house_1', ...options } = {}) => {
  if (house.things) house.things = HOME;
  await mirror.edit((tree) => setAt(tree, '/modules/house_1', partOf('house_check', { things })));
  return open(address, options);
};
const box = (page, name) => field(page, CHECK).getByRole('checkbox', { name });
const ticked = (page) => field(page, CHECK).getByRole('checkbox').evaluateAll((all) => all.map((each) => [each.closest('label').textContent, each.indeterminate ? 'some' : each.checked]));
const oneByOne = (page, group) => button(page, HOUSE.oneByOne(HOUSE.groups[group])).click();

test('all windows at once, and one of them not', async () => {
  const page = await openCheck();
  await seen(box(page, 'Windows'));
  assert.deepEqual(await ticked(page), [['Windows0 of 3', false], ['Doors0 of 1', false], ['Locks0 of 1', false], ['Lights0 of 2', false], ['Smoke, gas and water0 of 1', false]]);
  await box(page, 'Windows').click();
  await box(page, 'Locks').click();
  await oneByOne(page, 'windows');
  await box(page, 'Fenster Küche').click();
  assert.deepEqual((await ticked(page)).slice(0, 5), [['Windows2 of 3', 'some'], ['Fenster Bad', true], ['Fenster Küche', false], ['Fenster Mia', true], ['Doors0 of 1', false]]);
  await seen(bar(page).getByText(`${en.modules.types.house_check}: what is checked`)); // one change, and not one for each window
  await save(page);
  assert.deepEqual(await stored(CHECK), checked('binary_sensor.window_1', 'binary_sensor.window_3', 'lock.front'));

  await box(page, 'Windows').click();
  assert.deepEqual((await ticked(page))[0], ['Windows3 of 3', true]);
  await box(page, 'Windows').click();
  assert.deepEqual((await ticked(page))[0], ['Windows0 of 3', false]);
  await oneByOne(page, 'windows');
  await box(page, 'Windows').click();
  await save(page);
  assert.deepEqual(await stored(CHECK), checked('binary_sensor.window_1', 'binary_sensor.window_3', 'lock.front', 'binary_sensor.window_2'));
});

test('what is taken out and put in again is no change, and keeps its name', async () => {
  const page = await openCheck([{ entityId: 'binary_sensor.window_1', name: 'Bad oben' }, ...checked('binary_sensor.window_2', 'light.hall')]);
  await oneByOne(page, 'windows');
  await seen(page.getByText(TILE.origin('Fenster Bad')));
  await box(page, 'Bad oben').click();
  await seen(field(page, CHECK).getByText(en.shell.notSaved));
  await box(page, 'Fenster Bad').click();
  await seen(box(page, 'Bad oben'));
  await gone(bar(page));
});

test('a window that comes later is not looked at until somebody ticks it', async () => {
  const page = await openCheck(checked('binary_sensor.window_1', 'binary_sensor.window_2', 'binary_sensor.window_3'));
  await seen(box(page, 'Windows'));
  assert.deepEqual((await ticked(page))[0], ['Windows3 of 3', true]);
  house.things = [...HOME, inHouse('binary_sensor.window_4', 'Fenster Dach', 'on', 'window')];
  await page.reload();
  await seen(box(page, 'Windows'));
  assert.deepEqual((await ticked(page))[0], ['Windows3 of 4', 'some']);
  await seen(page.getByText(HOUSE.later));
});

test('a name of its own, also from the link to it', async () => {
  const page = await openCheck(checked('lock.front'));
  await oneByOne(page, 'locks');
  await button(page, HOUSE.rename('Haustür')).click();
  assert.equal(await input(page, `${CHECK}/lock.front/name`).getAttribute('placeholder'), 'Haustür');
  await input(page, `${CHECK}/lock.front/name`).fill('  Vorne ');
  await seen(bar(page).getByText('Vorne: name'));
  await save(page);
  assert.deepEqual(await stored(CHECK), [{ entityId: 'lock.front', name: 'Vorne' }]);
  const other = await openCheck([{ entityId: 'lock.front', name: 'Vorne' }], { address: 'mirror/house_1/lock.front' });
  await seen(input(other, `${CHECK}/lock.front/name`));
});

test('a single device from the same search as the tiles, which offers only what can be checked', async () => {
  const page = await openCheck();
  await button(page, HOUSE.add).click();
  const sheet = page.getByRole('dialog');
  await seen(sheet.getByText(TILE.search.found(9)));
  await sheet.getByRole('searchbox').fill('herd');
  await button(sheet, TILE.search.addIt('Herd')).click();
  await seen(button(sheet, TILE.search.isAdded('Herd')));
  await button(sheet, TILE.search.done).click();
  await seen(button(page, `${en.shell.remove}: Herd`));
  await save(page);
  assert.deepEqual(await stored(CHECK), checked('switch.stove'));

  await button(page, `${en.shell.remove}: Herd`).click();
  await seen(removed(page, 'Herd'));
  assert.equal(await focused(page), en.shell.keepIt('Herd'));
  await button(page, en.shell.keepIt('Herd')).click();
  await gone(bar(page));
  assert.equal(await focused(page), `${en.shell.remove}: Herd`);
});

test('what is gone or cannot be checked is seen and can be taken out', async () => {
  const page = await openCheck([...checked('binary_sensor.gone', 'binary_sensor.hall', 'light.hall'), { entityId: 'lock.old', name: 'Gartentor' }]);
  await seen(page.getByText(TILE.gone).first());
  assert.deepEqual(await field(page, CHECK).locator('[data-thing]').allTextContents(), [`binary_sensor.gone${TILE.gone}`, `Bewegung Flur${HOUSE.cannotCheck}`, `Gartentor${TILE.gone}`]);
  await button(page, `${en.shell.remove}: binary_sensor.gone`).click();
  await save(page);
  assert.deepEqual((await stored(CHECK)).map(({ entityId }) => entityId), ['binary_sensor.hall', 'light.hall', 'lock.old']);
});

test('while Home Assistant is silent the list stays, and the page says why there are no groups', async () => {
  house.things = null;
  const page = await openCheck([{ entityId: 'lock.front', name: 'Vorne' }, ...checked('light.hall')]);
  await seen(page.getByText(TILE.problems.network));
  assert.equal(await field(page, CHECK).getByRole('checkbox').count(), 0);
  assert.deepEqual(await field(page, CHECK).locator('[data-thing]').allTextContents(), [`Vorne${TILE.noConnection}`, `light.hall${TILE.noConnection}`]);
  assert.equal(await page.getByRole('link', { name: HOUSE.toConnection }).getAttribute('href'), '#/connections/homeAssistant');
  assert.equal(await bar(page).count(), 0);
  house.things = HOME;
  await button(page, en.shell.tryAgain).click();
  await seen(box(page, 'Locks'));
  assert.equal(await field(page, CHECK).locator('[data-thing]').count(), 0);
});

test('more than two hundred things are not taken, and the page says so', async () => {
  const lamps = Array.from({ length: 201 }, (_, at) => inHouse(`light.lamp_${at}`, `Lampe ${at}`, 'off'));
  const page = await openCheck();
  house.things = lamps;
  await page.reload();
  await box(page, 'Lights').click();
  await seen(field(page, CHECK).getByText(HOUSE.tooMany(201, 200)));
  await oneByOne(page, 'lights');
  await box(page, 'Lampe 7').first().click();
  await gone(page.getByText(HOUSE.tooMany(201, 200)));
  await save(page);
  assert.equal((await stored(CHECK)).length, 200);
});

test('the house check keeps the rules of every page, with long names and also at 320 px', async () => {
  const long = [inHouse('binary_sensor.long', 'Dachflächenfensterkontaktsensorbatterie', 'unavailable', 'window'), inHouse('switch.long', 'Steckdose für das Bügeleisen im Hauswirtschaftsraum', 'off')];
  for (const [size, language] of [['computer', 'en'], ['phone', 'de'], [{ width: 320, height: 640 }, 'de']]) {
    const page = await openCheck([...checked('binary_sensor.window_1', 'binary_sensor.long', 'switch.long', 'cover.verschwundenes_garagentor_hinten'), { entityId: 'light.hall', name: 'Donaudampfschifffahrtsgesellschaft' }], { size, language });
    house.things = [...HOME, ...long];
    await page.reload();
    const texts = TEXTS[language].modules;
    const where = `house check ${size.width ?? size} ${language}`;
    const check = () => (size.width ? checkWidth(page, where) : checkRules(page, where));
    for (const group of ['windows', 'lights']) await button(page, texts.house.oneByOne(texts.house.groups[group])).click();
    await button(page, texts.house.rename('Fenster Bad')).click();
    await seen(page.getByText(texts.tiles.noValue));
    await check();
    await button(page, `${TEXTS[language].shell.remove}: Steckdose für das Bügeleisen im Hauswirtschaftsraum`).click();
    await check();
    await button(page, texts.house.add).click();
    await seen(page.getByRole('dialog').getByText(texts.tiles.search.found(11)));
    await check();
    await page.keyboard.press('Escape');
    if (size === 'computer') await checkFocus(page, where);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    if (size === 'phone') await checkWidth(page, `${where} with text of 200 %`);
    await page.context().close();
  }
});

// ---- parts that take turns ----

test('at most three parts take turns, and none of them takes turns itself', async () => {
  const page = await open('mirror/rotator_1');
  await button(page, ADD.slide).click();
  const sheet = page.getByRole('dialog');
  assert.deepEqual(await sheet.locator('button .font-semibold').allTextContents(), ['Clock', 'Weather', 'Calendar', 'Daily brief', 'Bins', 'Hours ahead', 'Pollen, UV and air', 'Departures', 'Smart Home', 'House check', 'Routes', 'Notes']);
  await sheet.getByRole('button', { name: /^Clock/ }).click();
  await gone(sheet);
  await seen(page.getByText(TURN.most(3)));
  assert.equal(await button(page, ADD.slide).count(), 0);
  await save(page);
  const added = (await stored(PAGES)).at(-1);
  assert.equal(added.align, 'stretch');
  assert.deepEqual(await stored(`/modules/${added.id}`), partOf('clock', { showSeconds: false }));
});

test('two devices can add one part each, and the page says that one of them has to go', async () => {
  const [page, other] = [await open('mirror/rotator_1'), await open('mirror/rotator_1')];
  for (const [each, name] of [[page, 'Clock'], [other, 'Calendar']]) {
    await button(each, ADD.slide).click();
    await each.getByRole('dialog').getByRole('button', { name }).click();
  }
  await save(other);
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(field(page, PAGES).getByText(TURN.tooMany(4, 3)));
  await removeRow(page, 'Clock');
  await gone(page.getByText(TURN.tooMany(4, 3)));
  assert.equal((await stored(PAGES)).length, 3);
  await gone(bar(page));
});

test('a part that was taken out keeps its settings and can come back later', async () => {
  const before = await stored('/modules/rotator_weather_1');
  const page = await open('mirror/rotator_1');
  await page.locator('h3 > button').first().click();
  assert.equal(await page.getByRole('link', { name: TURN.settings }).getAttribute('href'), '#/mirror/rotator_weather_1');
  await button(page, `${en.shell.remove}: Weather`).click();
  await seen(removed(page, 'Weather'));
  await button(page, en.shell.keepIt('Weather')).click();
  await gone(bar(page));
  await page.locator('h3 > button').first().click();
  await button(page, `${en.shell.remove}: Weather`).click();
  await save(page);
  assert.deepEqual(idsOf(await stored(PAGES)), ['rotator_home_assistant_1']);
  assert.deepEqual(await stored('/modules/rotator_weather_1'), before);
  await button(page, ADD.slide).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Weather Oma/ }).click();
  await save(page);
  assert.deepEqual(idsOf(await stored(PAGES)), ['rotator_home_assistant_1', 'rotator_weather_1']);
});

// ---- the rules of every page ----

const PARTS = ['clock_1', 'weather_1', 'calendar_1', 'brief_1', 'ha_1', 'travel_1', 'rotator_1'];

for (const size of ['computer', 'phone']) {
  for (const language of ['en', 'de']) {
    test(`A1 to A13: every part, on a ${size}, ${language}`, async () => {
      const { modules: texts } = TEXTS[language];
      const { modules } = await mirror.tree();
      for (const id of PARTS) {
        const where = `${id} ${size} ${language}`;
        const page = await open(`mirror/${id}`, { size, language });
        await page.waitForTimeout(400);
        await openAll(page);
        await checkRules(page, where);
        await checkTitle(page, where, { title: texts.types[modules[id].type], language });
        for (const add of Object.values(addButtons(TEXTS[language]))) {
          if (!await button(page, add).count()) continue;
          await button(page, add).click();
          await seen(page.getByRole('dialog'));
          await page.waitForTimeout(400);
          await checkRules(page, `${where}, sheet`);
          await page.keyboard.press('Escape');
          await gone(page.getByRole('dialog'));
        }
        await page.context().close();
      }
    });
  }
}

test('A3: nothing is lost at 320 px and with text twice as large', async () => {
  for (const id of PARTS) {
    const page = await open(`mirror/${id}`, { size: { width: 320, height: 640 }, language: 'de' });
    await openAll(page);
    await checkWidth(page, `${id} at 320 px`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await page.waitForTimeout(100);
    await checkWidth(page, `${id} with text of 200 %`);
    await page.context().close();
  }
});

test('A5: the focus is seen everywhere, also above the bar', async () => {
  for (const [id, path] of [['ha_1', `${TILES}/${BEDROOM}/name`], ['travel_1', `${WAYS}/travel_route_1/label`]]) {
    const page = await open(`mirror/${id}`, { size: 'phone' });
    await openAll(page);
    await input(page, path).fill('Neu');
    await seen(bar(page));
    await checkFocus(page, id);
    await page.context().close();
  }
});

test('A12: nothing moves for somebody who does not want it', async () => {
  const page = await openTiles({ reducedMotion: 'reduce' });
  await openAll(page);
  await checkCalm(page, 'tiles');
});

const realFinger = async (page, x, y, down) => {
  const session = await page.context().newCDPSession(page);
  const touch = (type, top) => session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: top }] });
  await touch('touchStart', y);
  for (let step = 1; step <= 10; step += 1) await touch('touchMove', y + (down * step) / 10);
  await touch('touchEnd');
};
// WebKit has no way to touch and move from outside. Its page cannot hold on to a finger that does not exist.
const inventedFinger = (page, x, y, down) => page.evaluate(async ([left, top, way]) => {
  const grip = document.elementFromPoint(left, top).closest('button');
  grip.setPointerCapture = () => {};
  const fire = (type, clientY) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: left, clientY }));
  fire('pointerdown', top);
  for (let step = 1; step <= 10; step += 1) {
    await new Promise((resolve) => { requestAnimationFrame(resolve); });
    fire('pointermove', top + (way * step) / 10);
  }
  await new Promise((resolve) => { requestAnimationFrame(resolve); });
  fire('pointerup', top + way);
}, [x, y, down]);

test('a finger moves a tile, and the page does not scroll with it', async () => {
  const page = await openTiles({ size: 'phone' });
  await checkTargets(page, 'tiles');
  const [from, to] = [await grip(page, 'Schlafzimmer').boundingBox(), await grip(page, 'Bad').boundingBox()];
  const [x, y, down] = [from.x + 20, from.y + 20, to.y - from.y + 30];
  await (browser.browserType().name() === 'chromium' ? realFinger : inventedFinger)(page, x, y, down);
  await page.waitForFunction(() => document.querySelector('h3 > button .font-semibold').textContent === 'Bad');
  assert.equal(await grip(page, 'Bad').evaluate((element) => getComputedStyle(element).touchAction), 'none');
});
