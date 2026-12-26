// The live picture in a real browser: the page asks, the display app draws. The files of the picture come from the backend,
// the answers of the mirror are invented here. It needs scripts/build_preview.sh first, and says so when nobody ran it.
//
// With MIRRORIAL_NEEDS_PICTURE=1 a picture that nobody built fails the tests, instead of leaving them out. The browser is chosen in
// helpers/browser.js.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './helpers/browser.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PICTURE = path.join(ROOT, 'remote_ui/dist/preview');
const hasPicture = existsSync(PICTURE) && readdirSync(PICTURE).length > 0;
const options = { skip: !hasPicture && !process.env.MIRRORIAL_NEEDS_PICTURE && 'build the picture first: scripts/build_preview.sh', timeout: 180_000 };

const example = (name) => JSON.parse(readFileSync(path.join(ROOT, `backend/test/fixtures/contract/${name}.json`)));
const contract = example('settings');
const settings = { ...contract.sections.mirror.value, ...contract.sections.system.value };
const PANEL = { width: 1920, height: 1080 }; // stands on its side, as the display reports it
const NOW = '2026-03-18T07:02:00+01:00';

const event = (id, title, start, end) => ({ id, title, start, end, isAllDay: false, isRecurring: false, calendarSummary: 'Familie', location: '', calendarColor: '#38BDF8' });
const invented = () => ({
  'GET /api/display/context': {
    card: { lines: [{ key: 'a', tone: 'act', when: { day: '', time: '08:10' }, main: 'Ben: Kinderarzt', detail: ['Gelbes Heft mitnehmen'], until: '2026-03-20T20:00:00Z', liveUntil: null }], note: null },
    birthdays: [],
  },
  'GET /api/display/calendar/events': { events: [event('1', 'Schwimmen', '2026-03-18T14:00:00Z', '2026-03-18T15:00:00Z')] },
  'GET /api/display/weather': example('weather')[0].answer,
  'GET /api/ha/entities': {
    entities: [
      { id: 'sensor.sonde_schlafzimmer_temperatur', name: 'Sonde Schlafzimmer Temperatur', state: '18.5', domain: 'sensor', unit: '°C', deviceClass: 'temperature', icon: null },
      { id: 'light.flur_eg', name: 'Flur EG', state: 'off', domain: 'light', unit: null, deviceClass: null, icon: null },
    ],
  },
  'POST /api/display/travel-time': {
    updatedAt: '2026-03-18T06:00:00Z',
    items: [{ id: 'travel_route_1', label: 'Büro', originLabel: 'Zuhause', destinationLabel: 'Büro', mode: 'car', status: 'live', summary: '', durationMinutes: 24, distanceKm: 14, severity: 'green', trafficSeverity: 'green', trafficDelayMinutes: 0, lineDetails: [], lineDetailsDetailed: [] }],
  },
});

let backend;
let vite;
let browser;
let page;
let answers;
let requests; // every one that the browser sends, of the page and of the frame
let asked; // those to the API: 'GET /api/...'
let tokens; // what they brought as Authorization

before(async () => {
  if (options.skip) return;
  assert.ok(hasPicture, 'build the picture first: scripts/build_preview.sh');
  const { createServer } = await import('vite');
  backend = await createRequire(import.meta.url)('../../backend/test/helpers/server.js').startServer();
  vite = await createServer({
    root: path.join(ROOT, 'remote_ui'),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [ROOT] }, proxy: { '/preview': `http://127.0.0.1:${backend.port}` } },
  });
  await vite.listen();
  browser = await openBrowser();
});

after(async () => {
  await browser?.close();
  await vite?.close();
  await backend?.close();
});

const open = () => page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/test/livePicture/index.html`);

beforeEach(async () => {
  if (options.skip) return;
  answers = invented();
  requests = [];
  asked = [];
  tokens = new Set();
  const context = await browser.newContext({ viewport: { width: 900, height: 1000 }, timezoneId: 'Europe/Berlin' });
  context.on('request', (request) => requests.push(request.url()));
  await context.route('**/api/**', async (route) => {
    const request = route.request();
    const question = `${request.method()} ${new URL(request.url()).pathname}`;
    asked.push(question);
    tokens.add(request.headers().authorization);
    const answer = answers[question];
    await (answer ? route.fulfill({ json: answer }) : route.fulfill({ status: 503, json: { error: 'invented' } }));
  });
  await context.addInitScript(() => localStorage.setItem('mirrorial.deviceKey', 'invented-token'));
  page = await context.newPage();
  await page.clock.install({ time: new Date(NOW) });
  await open();
});

afterEach(() => page?.context().close());

const show = async (more = {}) => {
  await page.evaluate((props) => window.show(props), { settings, size: PANEL, ...more });
  await page.waitForFunction(() => window.rects.length > 0 || !document.querySelector('[role="img"]'));
};
const lastRects = () => page.evaluate(() => window.rects.at(-1));
const rectOf = async (id) => (await lastRects()).find((rect) => rect.id === id);
const pictureIsThere = () => page.waitForFunction(() => document.querySelector('iframe') && !document.querySelector('[role="img"] + .bg-black'), null, { timeout: 60000 });

// What stands at a part of the mirror, as pixels. Without its rim, where the moving cloud of the weather beside it glows a little.
const look = async (id) => {
  const mirror = await page.getByRole('img').boundingBox();
  const scale = mirror.width / 1080;
  const { x, y, w, h } = await rectOf(id);
  const rim = 24;
  const clip = { x: mirror.x + (x + rim) * scale, y: mirror.y + (y + rim) * scale, width: (w - 2 * rim) * scale, height: (h - 2 * rim) * scale };
  return (await page.screenshot({ clip })).toString('base64');
};

// Waits until a part of the picture has stopped to change, and says how it looks then.
const settled = async (id) => {
  let last = '';
  for (let tries = 0; tries < 40; tries += 1) {
    const now = await look(id);
    if (now === last) return now;
    last = now;
    await page.clock.runFor(400);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  throw new Error(`${id} never stops to change`);
};

const change = (edit) => {
  const copy = structuredClone(settings);
  edit(copy);
  return { settings: copy };
};

for (const [how, rotation, seen, ids] of [
  ['upright', 90, [360, 640], ['clock_1', 'weather_1', 'ha_1', 'travel_1', 'brief_1', 'calendar_1']],
  ['on its side', 0, [360, 202.5], ['clock_1', 'weather_1', 'brief_1', 'calendar_1', 'rotator_1']],
]) {
  test(`the picture shows the mirror ${how}, and each part where the page expects it`, options, async () => {
    await show(change((copy) => { copy.system.rotation = rotation; }));
    const expected = await lastRects();
    await pictureIsThere();
    const mirror = await page.getByRole('img').boundingBox();
    assert.deepEqual([mirror.width, mirror.height], seen);
    const drawn = await lastRects();
    assert.deepEqual(drawn.map(({ id }) => id), ids);
    drawn.forEach((rect, index) => ['x', 'y', 'w', 'h'].forEach((side) => {
      assert.ok(Math.abs(rect[side] - expected[index][side]) < 1, `${rect.id} ${side}: ${rect[side]} and not ${expected[index][side]}`);
    }));
  });
}

test('the picture holds a time of day, and every part keeps its place then', options, async () => {
  const times = change((copy) => { copy.scenes.enabled = true; });
  await show(times);
  await pictureIsThere();
  const [everything, places] = [await settled('calendar_1'), await lastRects()];
  const seen = {};
  for (const [name, now] of Object.entries({ morning: { scene: 'morning', until: null }, day: { scene: 'day', until: null }, night: { scene: 'night', until: null }, clock: null })) {
    await show({ ...times, now });
    await page.waitForTimeout(500);
    seen[name] = await settled('calendar_1');
    assert.deepEqual(await lastRects(), places, name);
  }
  assert.equal(seen.day, everything);
  assert.notEqual(seen.morning, everything);
  assert.equal(seen.night, seen.morning, 'nothing stands there');
  assert.equal(seen.clock, seen.morning, 'it is 07:02');
});

test('a changed setting is seen at once, and what did not change stays', options, async () => {
  await show();
  await pictureIsThere();
  const [clock, calendar] = [await settled('clock_1'), await settled('calendar_1')];

  await show(change((copy) => { copy.theme.accentColor = '#00FF00'; }));
  await page.waitForTimeout(300);
  assert.notEqual(await settled('clock_1'), clock, 'the day under the clock has the new colour');

  const { h: before } = await rectOf('clock_1');
  await show(change((copy) => { copy.layouts.portrait.places[0].h = 6; }));
  await page.waitForFunction((height) => window.rects.at(-1)[0].h < height - 50, before);
  assert.equal(await settled('calendar_1'), calendar);
});

test('changed data is seen without a changed setting', options, async () => {
  await show();
  await pictureIsThere();
  const [tiles, calendar] = [await settled('ha_1'), await settled('calendar_1')];
  answers['GET /api/ha/entities'].entities[0].state = '23.0';
  answers['GET /api/display/calendar/events'].events[0].title = 'Zahnarzt';
  await page.clock.runFor(31000);
  assert.notEqual(await settled('ha_1'), tiles, 'the tiles are asked every 30 seconds');
  await page.clock.runFor(5 * 60000);
  assert.notEqual(await settled('calendar_1'), calendar, 'the calendar every 5 minutes, as on the wall');
});

test('the picture can ask for its data and for nothing else', options, async () => {
  await show();
  await pictureIsThere();
  await settled('travel_1');
  const allowed = ['GET /api/display/calendar/events', 'GET /api/display/context', 'GET /api/display/weather', 'GET /api/ha/entities', 'POST /api/display/travel-time'];
  assert.deepEqual([...new Set(asked)].sort(), allowed, 'and not POST /api/display/status, which every start of the display sends');
  assert.deepEqual([...tokens], ['Bearer invented-token'], 'every phone and computer needs it, only the mirror itself does not');

  asked = [];
  const got = await page.frames()[1].evaluate(async () => {
    const heard = [];
    window.addEventListener('message', ({ data }) => heard.push(data));
    const ask = (id, method, address) => window.parent.postMessage({ from: 'mirror', type: 'ask', id, method, path: address, body: {} }, window.location.origin);
    ask(9001, 'POST', '/api/display/status');
    ask(9002, 'POST', '/api/system/reboot');
    ask(9003, 'GET', '/api/settings');
    ask(9004, 'GET', '/api/display/context?shown=ca03d16b');
    while (!heard.some(({ id }) => id === 9004)) {
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
    }
    return heard.filter(({ id }) => id > 9000).map(({ id, status }) => [id, status]);
  });
  assert.deepEqual(got, [[9004, 200]]);
  assert.deepEqual(asked, ['GET /api/display/context']);
});

test('nothing goes to another host, whatever font and letters the picture needs', options, async () => {
  answers['GET /api/display/calendar/events'].events.push(event('2', '🎂 Oma ♥ 東京 →', '2026-03-18T16:00:00Z', '2026-03-18T17:00:00Z'));
  await show();
  await pictureIsThere();
  for (const fontFamily of ['Inter', 'Open Sans', 'Montserrat', 'Roboto']) {
    await show(change((copy) => { copy.theme.fontFamily = fontFamily; }));
    await page.waitForTimeout(500);
  }
  await settled('calendar_1');
  const names = requests.map((url) => new URL(url)).filter(({ protocol }) => protocol.startsWith('http'));
  assert.deepEqual([...new Set(names.map(({ hostname }) => hostname))], ['127.0.0.1']);
  for (const font of ['Inter', 'OpenSans', 'Montserrat', 'Roboto']) {
    const files = new Set(names.map(({ pathname }) => path.basename(pathname)).filter((name) => name.startsWith(`${font}-`)));
    assert.deepEqual([...files].sort(), [`${font}-Bold.ttf`, `${font}-Medium.ttf`, `${font}-Regular.ttf`]);
  }
});

test('one part alone, also a page of a part that takes turns', options, async () => {
  const width = async () => (await page.getByRole('img').boundingBox()).width;
  const ratio = async () => { const box = await page.getByRole('img').boundingBox(); return box.width / box.height; };
  await show({ only: 'calendar_1', layer: true });
  await pictureIsThere();
  const { w, h } = await rectOf('calendar_1');
  assert.equal(await width(), 360);
  assert.ok(Math.abs((await ratio()) - w / h) < 0.02);
  const layer = await page.locator('#layer').boundingBox();
  assert.ok(Math.abs(layer.width - (360 * 1080) / w) < 1, 'the layer of the page still lies over the whole mirror');

  const lying = change((copy) => { copy.system.rotation = 0; });
  await show({ ...lying, only: 'rotator_home_assistant_1' });
  await page.waitForFunction(() => window.rects.at(-1).some(({ id }) => id === 'rotator_1'));
  await page.waitForTimeout(500);
  const before = await page.getByRole('img').screenshot();
  await page.clock.runFor(16000); // longer than a page stands otherwise
  await page.waitForTimeout(500);
  assert.ok(before.equals(await page.getByRole('img').screenshot()), 'the page is held');

  await show({ only: 'rotator_home_assistant_1' });
  assert.equal(await page.getByRole('img').count(), 0, 'upright this part is not on the mirror');
  await show({ only: 'weather_1' });
  await page.getByText('Weather').waitFor(); // the frame starts anew, and until then the box stands there
  await pictureIsThere();
});

test('a mirror without the files of the picture shows boxes with names, at the same places', options, async () => {
  await page.context().route('**/preview/**', (route) => route.fulfill({ status: 404 }));
  await show({ layer: true });
  await page.getByRole('status').waitFor();
  assert.equal(await page.getByRole('status').textContent(), 'The picture is missing, everything else works.');
  assert.equal(await page.locator('iframe').count(), 0);
  const { x, y, w } = await rectOf('weather_1');
  const box = await page.getByText('Weather').locator('..').boundingBox();
  const mirror = await page.locator('#layer').boundingBox();
  assert.ok(Math.abs(box.x - mirror.x - x / 3) < 1 && Math.abs(box.y - mirror.y - y / 3) < 1 && Math.abs(box.width - w / 3) < 1);
  await show(change((copy) => { copy.layouts.portrait.places[1].x = 8; }));
  await page.waitForFunction((from) => window.rects.at(-1)[1].x < from - 100, x);
});

test('a picture that does not come within 20 seconds is given up, and taken all the same when it comes', options, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.context().route('**/main.dart.js', async (route) => {
    await held;
    await route.continue();
  });
  await show();
  await page.locator('iframe').waitFor();
  await page.clock.runFor(19000);
  assert.equal(await page.getByRole('status').count(), 0);
  await page.clock.runFor(2000);
  await page.getByRole('status').waitFor();
  release();
  await pictureIsThere();
  assert.equal(await page.getByRole('status').count(), 0);
});

test('a picture that has died is not taken for the mirror: the boxes go on with the settings', options, async () => {
  await show();
  await pictureIsThere();
  const { h } = await rectOf('clock_1');
  await page.frames()[1].evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.waitForTimeout(100);
  await show(change((copy) => { copy.layouts.portrait.places[0].h = 6; }));
  await page.clock.runFor(21000);
  await page.getByRole('status').waitFor();
  await page.getByText('Weather').waitFor();
  await page.waitForFunction((before) => window.rects.at(-1)[0].h < before - 50, h);
});

test('settings that the display cannot draw do not take the places of the parts away', options, async () => {
  await show();
  await pictureIsThere();
  const before = await lastRects();
  await show(change((copy) => { copy.theme.accentColor = ''; copy.layouts.portrait.gap = '8'; }));
  await page.waitForTimeout(500);
  assert.deepEqual((await lastRects()).map(({ id }) => id), before.map(({ id }) => id));
  await show(change((copy) => { copy.layouts.portrait.places.pop(); }));
  await page.waitForFunction(() => window.rects.at(-1).length === 5);
  await page.waitForTimeout(500);
  await page.clock.runFor(21000);
  assert.equal(await page.getByRole('status').count(), 0, 'and the picture goes on afterwards');
});

test('the picture is only looked at: it takes no key, adds nothing to the history and goes with its page', options, async () => {
  const before = await page.evaluate(() => window.history.length);
  await page.locator('#before').focus();
  await show();
  await pictureIsThere();
  await page.getByRole('img').click({ force: true });
  await page.locator('#before').focus();
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.activeElement?.tagName !== 'IFRAME'));
  assert.equal(await page.evaluate(() => window.history.length), before);
  await page.evaluate(() => window.show(null));
  await page.waitForFunction(() => !document.querySelector('iframe'));
});

test('a hidden page asks nothing, and catches up when somebody looks again', options, async () => {
  await show();
  await pictureIsThere();
  await settled('travel_1');
  const hide = (hidden) => Promise.all(page.frames().map((frame) => frame.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden)));
  await hide(true);
  asked = [];
  await page.clock.fastForward('10:00');
  assert.deepEqual(asked, []);
  await hide(false);
  await page.clock.runFor(2000);
  await page.waitForTimeout(300);
  assert.deepEqual([...new Set(asked)].sort(), ['GET /api/display/calendar/events', 'GET /api/display/context', 'GET /api/display/weather', 'GET /api/ha/entities']);
  assert.equal(asked.length, 4, 'once each');
});

test('a way is worked out when its address is typed, not for each letter, and not at all for its name', options, async () => {
  await show();
  await pictureIsThere();
  await settled('travel_1');
  const questionsFor = async (setting, texts) => {
    asked = [];
    for (const text of texts) {
      await show(change((copy) => { copy.modules.travel_1.config.items[0][setting] = text; }));
      await page.clock.runFor(200);
      await page.waitForTimeout(100);
    }
    await page.clock.runFor(1500);
    await page.waitForTimeout(300);
    return asked.filter((question) => question === 'POST /api/display/travel-time').length;
  };
  const before = await settled('travel_1');
  assert.equal(await questionsFor('label', ['A', 'Ar', 'Arb', 'Arbe', 'Arbeit']), 0);
  assert.notEqual(await settled('travel_1'), before, 'the name is seen at once');
  assert.equal(await questionsFor('destinationAddress', ['H', 'Ha', 'Haf', 'Hafenweg 1']), 1);
});
