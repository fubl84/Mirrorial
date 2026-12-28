import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, test } from 'node:test';
import { costOf } from '../../src/pages/connections/cost.js';
import { getAt, setAt } from '../../src/settings/paths.js';
import { treeOf } from '../../src/settings/sections.js';
import { TEXTS } from '../../src/texts/index.js';
import { contract } from '../helpers/contract.js';
import { refusal, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, openBrowser, openPage } from '../helpers/site.js';

// The page Connections, with the backend itself. Every service is an invented one.

const require = createRequire(import.meta.url);
const { account, startGoogle } = require('../../../backend/test/helpers/fakeGoogle.js');
const { anthropicAnswer } = require('../../../backend/test/helpers/fakeLlm.js');

const { en } = TEXTS;
const t = en.connections;
const { secret } = en.shell;
const TRAVEL = '/services/travel';
const LLM = '/services/llm';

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
  mirror.services['ha.example'] = () => ({ message: 'API running.' });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = (id = '', options = {}) => openPage(browser, mirror, { address: `connections/${id}`, ...options });
const stored = async (path) => getAt(await mirror.tree(), path);
const TITLES = { ...t.names, weather: 'Open-Meteo', ai: 'Anthropic' };
// What a row says in its head, on a computer.
const head = (page, id, title = TITLES[id]) => page.locator('h3 > button').filter({ hasText: title });
const row = (page, id, title) => page.locator('li').filter({ has: head(page, id, title) });
const says = async (page, id, text, title) => {
  await seen(head(page, id, title).getByText(text, { exact: true }));
};
// The brief asks for these by itself, but not between midnight and five.
const OF_THE_BRIEF = ['api.brightsky.dev', 'openholidaysapi.org', 'api.open-meteo.com'];
const askOnce = async (...ids) => { for (const id of ids) assert.equal((await mirror.ask('POST', `/api/connections/${id}/test`)).status, 200, id); };
const testOf = (page, id, title = TITLES[id]) => page.getByRole('button', { name: `${t.test}: ${title}` });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const sheet = (page) => page.getByRole('dialog');
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).filter({ visible: true }).first().waitFor();
const said = (page, text) => page.locator('p.sr-only[role=status]').filter({ hasText: text }).first().waitFor({ state: 'attached' });
const save = async (page) => {
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
};
const typeKey = async (page, key, address) => {
  if (address !== undefined) await sheet(page).getByLabel(secret.address, { exact: true }).fill(address);
  await sheet(page).locator('input').last().fill(key);
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
};
const until = async (isSo) => {
  for (let tries = 0; !await isSo(); tries += 1) {
    if (tries > 100) assert.fail('It never happened.');
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
};
const askedFor = (method, path) => mirror.requests.filter((request) => request.method === method && request.path === path).length;
const openAll = async (page) => {
  const closed = page.locator('h3 > button[aria-expanded=false]');
  while (await closed.count()) await closed.first().click();
  const folded = page.locator('details:not([open]) > summary');
  while (await folded.count()) await folded.first().click();
};
const isAt = (locator) => locator.evaluate((element) => element === document.activeElement);
const putKey = (name, value) => mirror.ask('PUT', `/api/secrets/${encodeURIComponent(name)}`, { ...value, untested: true });

// ---- What the ways cost, without a browser ----

const familyTree = () => treeOf(contract('settings').sections);
// One way by car and one by bike are on the mirror.
const costAt = (minutes, isForAll = false) => costOf(setAt(setAt(familyTree(), `${TRAVEL}/refreshMinutes`, minutes), `${TRAVEL}/googleRoutesForAllModes`, isForAll));

test('what the ways cost: free up to the limit of Google, and only for the ways it is asked for', () => {
  assert.deepEqual(costAt(20), { ways: 1, questions: 2230, dollars: 0 });
  assert.deepEqual(costAt(10), { ways: 1, questions: 4460, dollars: 0 });
  assert.deepEqual(costAt(5), { ways: 1, questions: 8930, dollars: 40 }, '3,928 more than the 5,000 that are free, 10 dollars for 1,000');
  assert.deepEqual(costAt(1), costAt(5), 'the mirror asks no sooner than every 5 minutes');
  assert.deepEqual(costAt(20, true), { ways: 2, questions: 4460, dollars: 0 });
  assert.deepEqual(costAt(5, true), { ways: 2, questions: 17860, dollars: 40 }, 'the bike has its own 10,000 for free');
});

test('ways that do not hang on the mirror cost nothing, also when they do on the other side', () => {
  const tree = familyTree();
  const [id] = Object.entries(tree.modules).find(([, { type }]) => type === 'travel_time');
  const { places } = tree.layouts.portrait;
  const turning = setAt(setAt(tree, '/layouts/portrait/places', places.filter((place) => place.id !== id)), '/modules/rotator_1/config/pages', [{ id, align: 'center' }]);
  const reported = { width: 1920, height: 1080 };
  assert.deepEqual([tree, turning, setAt(turning, '/system/rotation', 0)].map((each) => costOf(each, reported).ways), [1, 0, 1]);
});

test('a way that is switched off costs nothing', () => {
  const off = Object.keys(familyTree().modules).reduce((tree, id) => {
    const { type, config } = tree.modules[id];
    return type === 'travel_time' ? setAt(tree, `/modules/${id}/config/items`, config.items.map((item) => ({ ...item, enabled: false }))) : tree;
  }, familyTree());
  assert.deepEqual(costOf(off), { ways: 0, questions: 0, dollars: 0 });
});

// ---- The states ----

test('every service has a row that says how it is doing', async () => {
  await askOnce('brightSky', 'openHolidays');
  const page = await open();
  await says(page, 'googleRoutes', t.states.not_asked);
  await says(page, 'openRouteService', t.states.key_unused);
  await says(page, 'transitous', t.states.off);
  await says(page, 'aviationStack', t.states.no_key);
  await says(page, 'googleCalendar', t.problems.signed_out);
  await says(page, 'homeAssistant', t.states.works);
  await seen(head(page, 'homeAssistant').getByText('ha.example'));
  await says(page, 'weather', t.states.not_asked);
  await says(page, 'ai', t.states.not_asked);
  await says(page, 'brightSky', t.states.works);
  await says(page, 'openHolidays', t.states.works);
  assert.equal(await page.locator('h3 > button').count(), 10);
});

test('every setting and every key stands on the page once', async () => {
  const page = await open('ai'); // open from the start, so it is drawn again when the models and the states come
  await says(page, 'ai', t.states.not_asked);
  await openAll(page);
  await seen(field(page, `${LLM}/model`));
  await page.waitForLoadState('networkidle');
  const found = await page.locator('[data-setting]').evaluateAll((all) => all.map(({ dataset }) => dataset.setting));
  assert.deepEqual(found.filter((path, at) => found.indexOf(path) !== at), []);
  const wanted = [`${TRAVEL}/googleRoutesEnabled`, `${TRAVEL}/googleRoutesForAllModes`, `${TRAVEL}/refreshMinutes`, `${TRAVEL}/routingProvider`, `${TRAVEL}/transportProvider`, '/services/google/clientId', '/services/google/redirectUri', '/services/weather/provider', `${LLM}/provider`, `${LLM}/model`, `${LLM}/timeoutSeconds`,
    ...['routes.google', 'routes.openrouteservice', 'flights.aviationstack', 'google.clientSecret', 'homeAssistant', 'ai.anthropic'].map((name) => `/secrets/${name}`)];
  assert.deepEqual([...found].sort(), wanted.sort());
});

test('opening the page asks no calendar, no way and no AI, and gets no key', async () => {
  const read = [];
  await askOnce('openHolidays');
  const page = await open();
  await says(page, 'openHolidays', t.states.works);
  mirror.network.requests.length = 0;
  page.on('response', async (response) => { if (response.url().includes('/api/')) read.push(await response.text().catch(() => '')); });
  await page.reload();
  await says(page, 'homeAssistant', t.states.works);
  await openAll(page);
  await page.waitForLoadState('networkidle');
  const asked = mirror.network.requests.map(({ url }) => new URL(url).hostname);
  assert.deepEqual(asked.filter((host) => !OF_THE_BRIEF.includes(host)), []);
  // The link of a calendar is a key too.
  const values = Object.values(mirror.inFile('secrets').secrets).flatMap(({ value, address }) => [value, address]).filter((text) => /geheim/.test(text));
  assert.equal(values.length, 10);
  const all = `${read.join('\n')}\n${await page.content()}`;
  assert.deepEqual(values.filter((value) => all.includes(value)), []);
});

// ---- Test now ----

const readsNothing = (body) => anthropicAnswer(JSON.stringify({ items: JSON.parse(JSON.parse(body).messages[0].content).entries.map(({ id }) => ({ id, outdoor: false, outdoor_quote: '', who: [], namesake: false, bring: [], meet: '' })) }));
const ANSWERS = {
  googleRoutes: ['routes.googleapis.com', () => ({ routes: [{ duration: '600s' }] })],
  openRouteService: ['api.openrouteservice.org', () => ({ features: [{ properties: { summary: { duration: 600 } } }] })],
  aviationStack: ['api.aviationstack.com', () => ({ data: [] })],
  homeAssistant: ['ha.example', () => ({ message: 'API running.' })],
  weather: ['api.open-meteo.com', null],
  ai: ['api.anthropic.com', (params, body) => (JSON.parse(body).messages[0].content.startsWith('Return') ? anthropicAnswer('{"ok":true}') : readsNothing(body))],
  brightSky: ['api.brightsky.dev', () => ({ alerts: [] })],
  openHolidays: ['openholidaysapi.org', () => []],
};

for (const [id, [host, answer]] of Object.entries(ANSWERS)) {
  test(`${id}: "Test now" says that it works, that it is refused, and that nobody answers`, async () => {
    if (id === 'aviationStack') await putKey('flights.aviationstack', { value: 'geheim-flug' });
    if (id === 'aviationStack') await mirror.edit((tree) => setAt(tree, `${TRAVEL}/transportProvider`, 'aviationstack'));
    if (id === 'openRouteService') await mirror.edit((tree) => setAt(tree, `${TRAVEL}/routingProvider`, 'openrouteservice'));
    if (answer) mirror.services[host] = answer;
    const page = await open(id);
    const why = { ...t.why, ...(id === 'homeAssistant' ? t.whyHomeAssistant : {}) };
    await testOf(page, id).click();
    await seen(row(page, id).getByText(t.itWorks));
    await says(page, id, t.states.works);
    await said(page, t.itWorks);

    mirror.services[host] = () => refusal(401);
    await testOf(page, id).click();
    await seen(row(page, id).getByText(why.auth));
    await says(page, id, t.problems.auth);
    assert.equal(await row(page, id).getByText(t.itWorks).count(), 0);

    mirror.services[host] = () => null;
    await testOf(page, id).click();
    await seen(row(page, id).getByText(why.network));
    await says(page, id, t.problems.network);
    await said(page, why.network);
    await seen(row(page, id).getByText(/^Last answer/));
    assert.deepEqual(page.problems, []);
  });
}

test('a key that nobody uses can be tested, and still says that it is not used', async () => {
  mirror.services['api.openrouteservice.org'] = () => refusal(401);
  const page = await open('openRouteService');
  await testOf(page, 'openRouteService').click();
  await seen(row(page, 'openRouteService').getByText(t.why.auth));
  await says(page, 'openRouteService', t.states.key_unused);
});

test('with a change that is not saved the test waits, because the mirror would test something else', async () => {
  const page = await open('googleRoutes');
  await seen(testOf(page, 'googleRoutes'));
  await field(page, `${TRAVEL}/googleRoutesForAllModes`).getByRole('switch').click();
  await seen(row(page, 'googleRoutes').getByText(t.saveFirst));
  assert.equal(await testOf(page, 'googleRoutes').isDisabled(), true);
  await save(page);
  await page.waitForFunction((name) => ![...document.querySelectorAll('button')].find((each) => each.getAttribute('aria-label') === name)?.disabled, `${t.test}: ${TITLES.googleRoutes}`);
});

test('the number in the menu follows what a person has to do', async () => {
  const page = await open('homeAssistant');
  const link = page.getByRole('link', { name: new RegExp(`^${t.title}`) }).first();
  const number = async () => Number((await link.textContent()).match(/\d+/)?.[0] ?? 0);
  await says(page, 'homeAssistant', t.states.works);
  const before = await number();
  mirror.services['ha.example'] = () => null;
  await testOf(page, 'homeAssistant').click();
  await says(page, 'homeAssistant', t.problems.network);
  assert.equal(await number(), before, 'a server at home that only restarts needs nobody');
  mirror.services['ha.example'] = () => refusal(401);
  await testOf(page, 'homeAssistant').click();
  await says(page, 'homeAssistant', t.problems.auth);
  assert.equal(await number(), before + 1);
  mirror.services['ha.example'] = () => ({ message: 'API running.' });
  await testOf(page, 'homeAssistant').click();
  await says(page, 'homeAssistant', t.states.works);
  assert.equal(await number(), before);
});

// ---- Keys ----

test('the first key puts the service to use at once, and leaves alone what is not saved yet', async () => {
  mirror.services['api.aviationstack.com'] = () => ({ data: [] });
  const page = await open('aviationStack');
  assert.equal(await testOf(page, 'aviationStack').count(), 0, 'without a key there is nothing to test');
  await head(page, 'weather').click();
  await field(page, '/services/weather/provider').locator('select').selectOption('openweathermap');
  await page.getByRole('button', { name: `${secret.enter}: ${TITLES.aviationStack}` }).click();
  await typeKey(page, 'geheim-flug');
  await seen(field(page, '/secrets/flights.aviationstack').getByText(secret.saved));
  await says(page, 'aviationStack', t.states.works); // the test of the key was an answer
  assert.equal(await field(page, `${TRAVEL}/transportProvider`).getByRole('switch').isChecked(), true);
  assert.equal(await stored(`${TRAVEL}/transportProvider`), 'aviationstack');
  assert.equal(mirror.inFile('secrets').secrets['flights.aviationstack'].value, 'geheim-flug');
  assert.ok(await isAt(page.getByRole('button', { name: `${secret.replace}: ${TITLES.aviationStack}` })), 'the keyboard goes on where the button was');
  assert.equal(await stored('/services/weather/provider'), 'open-meteo');
  await seen(bar(page).getByText(/^OpenWeatherMap|^Weather: service/));
});

test('the first key is stored, but its use cannot be: then that is a change like every other one', async () => {
  mirror.services['api.aviationstack.com'] = () => ({ data: [] });
  mirror.answers['PUT /settings'] = () => [500, { error: 'failed', code: 'failed' }];
  const page = await open('aviationStack');
  await page.getByRole('button', { name: `${secret.enter}: ${TITLES.aviationStack}` }).click();
  await typeKey(page, 'geheim-flug');
  await seen(bar(page).getByText(new RegExp(TITLES.aviationStack)));
  delete mirror.answers['PUT /settings'];
  await save(page);
  await says(page, 'aviationStack', t.states.works);
});

test('a key is replaced only when the service takes the new one', async () => {
  mirror.services['routes.googleapis.com'] = () => refusal(401);
  const page = await open('googleRoutes');
  const old = mirror.inFile('secrets').secrets['routes.google'].value;
  const button = page.getByRole('button', { name: `${secret.replace}: ${TITLES.googleRoutes}` });
  await button.click();
  await seen(sheet(page).getByText(secret.oldStays));
  await typeKey(page, 'geheim-neu');
  await seen(sheet(page).getByText(secret.codes.auth));
  assert.equal(mirror.inFile('secrets').secrets['routes.google'].value, old);

  // An answer that nobody can read. There is no address here that could be wrong.
  mirror.answers['PUT /secrets/routes.google'] = () => [400, { error: 'unreadable', code: 'format' }];
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
  await seen(sheet(page).getByText(new RegExp(secret.codes.format)));
  assert.equal(await sheet(page).getByText(new RegExp(secret.isAddressRight.replace('?', '\\?'))).count(), 0);
  delete mirror.answers['PUT /secrets/routes.google'];

  mirror.services['routes.googleapis.com'] = () => ({ routes: [{ duration: '600s' }] });
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
  await sheet(page).waitFor({ state: 'hidden' });
  assert.equal(mirror.inFile('secrets').secrets['routes.google'].value, 'geheim-neu');
  assert.equal(await field(page, `${TRAVEL}/googleRoutesEnabled`).getByRole('switch').isChecked(), true);
  assert.equal(await bar(page).count() ? await bar(page).isVisible() : false, false, 'nothing is left to save');
  assert.ok(await isAt(button), 'the keyboard is where it was');
  await seen(field(page, '/secrets/routes.google').getByText(secret.isSaved, { exact: true }));
});

test('a key is replaced while the page asks how the services are: the answer from before does not stay', async () => {
  mirror.services['ha.example'] = () => refusal(401);
  const page = await open('homeAssistant');
  await says(page, 'homeAssistant', t.problems.auth);
  let goOn;
  const gate = new Promise((resolve) => { goOn = resolve; });
  const isHeld = new Promise((resolve) => {
    mirror.trouble.holds = async (method, path) => {
      if (path !== '/state') return undefined;
      mirror.trouble.holds = undefined;
      const { json } = await mirror.ask('GET', '/api/state');
      resolve();
      await gate;
      return [200, json];
    };
  });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await isHeld;
  mirror.services['ha.example'] = () => ({ message: 'API running.' });
  await page.getByRole('button', { name: `${secret.replace}: ${TITLES.homeAssistant}` }).click();
  await typeKey(page, 'geheim-neu');
  await sheet(page).waitFor({ state: 'hidden' });
  goOn();
  await says(page, 'homeAssistant', t.states.works);
});

test('the answer to a new key gets lost: the page does not claim that it is not saved', async () => {
  mirror.services['routes.googleapis.com'] = () => ({ routes: [{ duration: '600s' }] });
  const page = await open('googleRoutes');
  await page.getByRole('button', { name: `${secret.replace}: ${TITLES.googleRoutes}` }).click();
  mirror.trouble.losesAnswers = 50; // Chrome sends it again by itself
  await typeKey(page, 'geheim-neu');
  await seen(sheet(page).getByText(en.shell.problems.silent));
  assert.equal(await sheet(page).getByText(new RegExp(secret.didNotWork)).count(), 0);
  assert.equal(mirror.inFile('secrets').secrets['routes.google'].value, 'geheim-neu');
  mirror.trouble.losesAnswers = 0;
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
  await sheet(page).waitFor({ state: 'hidden' });
  await says(page, 'googleRoutes', t.states.works);
});

test('a key is removed after a question', async () => {
  const page = await open('googleRoutes');
  await page.getByRole('button', { name: `${en.shell.remove}: ${TITLES.googleRoutes}` }).click();
  await seen(sheet(page).getByText(secret.removeText));
  await sheet(page).getByRole('button', { name: en.shell.remove, exact: true }).click();
  await says(page, 'googleRoutes', t.states.no_key);
  assert.equal(mirror.inFile('secrets').secrets['routes.google'], undefined);
  assert.ok(await isAt(page.getByRole('button', { name: `${secret.enter}: ${TITLES.googleRoutes}` })), 'the keyboard goes on where the button was');
  assert.equal(await row(page, 'googleRoutes').getByText(/questions to Google/).count(), 0, 'without a key nobody asks');
});

test('the key of a service that is not chosen is removed, and the keyboard goes on at its row', async () => {
  await putKey('ai.openai', { value: 'geheim-openai' });
  const page = await open('ai');
  await row(page, 'ai').locator('summary').click();
  await page.getByRole('button', { name: `${en.shell.remove}: OpenAI` }).click();
  await sheet(page).getByRole('button', { name: en.shell.remove, exact: true }).click();
  await sheet(page).waitFor({ state: 'hidden' });
  assert.equal(await row(page, 'ai').getByText(t.key.others).count(), 0);
  assert.ok(await isAt(head(page, 'ai')));
});

test('Home Assistant: the address and the key go together', async () => {
  const page = await open('homeAssistant');
  await page.getByRole('button', { name: `${secret.replace}: ${TITLES.homeAssistant}` }).click();
  await typeKey(page, 'geheim-haus', 'http://haus.example:8123');
  await seen(sheet(page).getByText(secret.codes.network));
  mirror.services['haus.example'] = () => ({ message: 'API running.' });
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
  await seen(head(page, 'homeAssistant').getByText('haus.example'));
  const { value, address } = mirror.inFile('secrets').secrets.homeAssistant;
  assert.deepEqual([value, address], ['geheim-haus', 'http://haus.example:8123']);
});

test('a stored key says when the service refuses it', async () => {
  mirror.services['ha.example'] = () => refusal(401);
  const page = await open('homeAssistant');
  await seen(field(page, '/secrets/homeAssistant').getByText(secret.refused));
  await says(page, 'homeAssistant', t.problems.auth);
});

// ---- How often the ways are asked for ----

test('how often the ways are asked for stands with what it costs, before it is saved', async () => {
  const page = await open('googleRoutes');
  const every = field(page, `${TRAVEL}/refreshMinutes`);
  const select = every.locator('select');
  const minutes = (count) => t.googleRoutes.minutes(count);
  await seen(row(page, 'googleRoutes').getByText('One route on the mirror: about 2,230 questions to Google a month. That costs nothing.'));
  assert.deepEqual(await select.locator('option').allTextContents(), [10, 15, 20, 30, 60, 120, 180].map(minutes));
  await select.selectOption({ label: minutes(10) });
  await seen(row(page, 'googleRoutes').getByText(/about 4,460 questions/));
  await save(page);
  assert.equal(await stored(`${TRAVEL}/refreshMinutes`), 10);
});

test('an interval that is no choice of the page stays, and its cost is told', async () => {
  await mirror.edit((tree) => setAt(tree, `${TRAVEL}/refreshMinutes`, 7));
  const page = await open('googleRoutes');
  const select = field(page, `${TRAVEL}/refreshMinutes`).locator('select');
  await seen(row(page, 'googleRoutes').getByText(/about 6,380 questions to Google a month\. That costs about 14 dollars\./));
  assert.equal(await select.inputValue(), '7');
  await field(page, `${TRAVEL}/googleRoutesEnabled`).getByRole('switch').click();
  await seen(row(page, 'googleRoutes').getByText(t.googleRoutes.notUsed));
});

// ---- Google Calendar ----

const google = async (context, { stored: isStored = false } = {}) => {
  const invented = await startGoogle();
  context.after(invented.close);
  await mirror.edit((tree) => setAt(tree, '/services/google/redirectUri', ''));
  const file = mirror.dataFile('accounts/google-account.json');
  mkdirSync(dirname(file), { recursive: true });
  if (isStored) {
    writeFileSync(file, JSON.stringify(account()));
    const cache = mirror.inFile('cache/calendar-events');
    Object.assign(cache.sources.find(({ id }) => id === 'google'), { status: 'ready', error: '', reconnectRequired: false, stale: false });
    writeFileSync(mirror.dataFile('cache/calendar-events.json'), JSON.stringify(cache));
  }
  return invented;
};
const inGoogle = (page, name) => row(page, 'googleCalendar').getByRole('button', { name, exact: true });
const signIn = async (page, name = t.google.signIn) => {
  const popup = page.waitForEvent('popup');
  await inGoogle(page, name).click();
  return popup;
};

test('signing in at Google: the window goes there and back, and the row knows the account', async (context) => {
  await google(context);
  await mirror.edit((tree) => setAt(tree, '/services/google/selectedCalendarIds', []));
  const page = await open('googleCalendar');
  await says(page, 'googleCalendar', t.notConnected);
  mirror.atGoogle = { code: 'one-time' };
  const popup = await signIn(page);
  await says(page, 'googleCalendar', t.states.works);
  await seen(row(page, 'googleCalendar').getByText(t.google.signedInAs('jonas@example.com')));
  await said(page, t.google.isConnected);
  if (!popup.isClosed()) await popup.waitForEvent('close'); // it closes itself
});

test('Google cuts its window off from the page: the row knows the account when somebody comes back', async (context) => {
  await google(context);
  await mirror.edit((tree) => setAt(tree, '/services/google/selectedCalendarIds', []));
  mirror.isGoogleApart = true;
  const page = await open('googleCalendar');
  const popup = await signIn(page);
  await inGoogle(page, t.google.signIn).waitFor(); // for the page it looks closed, and somebody is still at it
  const asked = new URL(popup.url()).searchParams;
  await popup.goto(`${asked.get('redirect_uri')}?code=one-time&state=${asked.get('state')}`).catch(() => {}); // it closes itself
  await until(async () => (await mirror.ask('GET', '/api/auth/google/status')).json.connected);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await says(page, 'googleCalendar', t.states.works);
  await seen(row(page, 'googleCalendar').getByText(t.google.signedInAs('jonas@example.com')));
});

test('a sign-in that is stopped at Google says so, and can be tried again', async (context) => {
  await google(context);
  await mirror.edit((tree) => setAt(tree, '/services/google/selectedCalendarIds', []));
  const page = await open('googleCalendar');
  mirror.atGoogle = { error: 'access_denied' };
  const popup = await signIn(page);
  await seen(row(page, 'googleCalendar').getByText(t.google.problems.cancelled));
  if (!popup.isClosed()) await popup.close();
  await seen(inGoogle(page, t.google.signIn));
  assert.equal(await inGoogle(page, t.google.signIn).isDisabled(), false);
});

test('while the mirror changes its version the window closes before anybody has gone through the pages of Google', async (context) => {
  await google(context);
  await mirror.edit((tree) => setAt(tree, '/services/google/selectedCalendarIds', []));
  const page = await open('googleCalendar');
  mkdirSync(join(mirror.dir, 'apps'), { recursive: true });
  writeFileSync(join(mirror.dir, 'apps/unfinished'), JSON.stringify({ phase: 'changing' }));
  const popup = await signIn(page);
  await seen(row(page, 'googleCalendar').getByText(en.shell.codes.updating));
  if (!popup.isClosed()) await popup.waitForEvent('close');
});

test('with a change that is not saved nobody can sign in, and the page says why in words about the sign-in', async (context) => {
  await google(context);
  const page = await open('googleCalendar');
  const id = field(page, '/services/google/clientId').locator('input');
  if (!await id.isVisible()) await row(page, 'googleCalendar').locator('summary').last().click();
  await id.fill('another-id');
  await seen(row(page, 'googleCalendar').getByText(t.saveBeforeSignIn));
  assert.equal(await inGoogle(page, t.google.signInAgain).isDisabled(), true);
  assert.equal(await row(page, 'googleCalendar').getByText(t.saveFirst).count(), 0);
});

test('a window that somebody closes ends the waiting', async (context) => {
  await google(context);
  const page = await open('googleCalendar');
  const popup = await signIn(page, t.google.signInAgain);
  await seen(inGoogle(page, t.google.waiting));
  await popup.close();
  await inGoogle(page, t.google.signInAgain).waitFor();
});

test('a browser that stops the window says how to allow it', async (context) => {
  await google(context);
  const page = await open('googleCalendar');
  await page.evaluate(() => { window.open = () => null; });
  await inGoogle(page, t.google.signInAgain).click();
  await seen(row(page, 'googleCalendar').getByText(t.google.problems.blocked));
  assert.equal(askedFor('POST', '/auth/google/init'), 0);
});

test('somebody who is signed in sees who, can test, and can sign out', async (context) => {
  await google(context, { stored: true });
  const page = await open('googleCalendar');
  await seen(row(page, 'googleCalendar').getByText(t.google.signedInAs('jonas@example.com')));
  await testOf(page, 'googleCalendar').click();
  await says(page, 'googleCalendar', t.states.works);
  assert.equal(await inGoogle(page, t.google.signInAgain).count(), 0);

  await inGoogle(page, t.google.signOut).click();
  await seen(sheet(page).getByText(t.google.signOutText));
  await sheet(page).getByRole('button', { name: t.google.signOut }).click();
  await sheet(page).waitFor({ state: 'hidden' });
  await said(page, t.google.isSignedOut);
  await row(page, 'googleCalendar').getByRole('button', { name: new RegExp(`^(${t.google.signIn}|${t.google.signInAgain})$`) }).waitFor();
  assert.deepEqual(await stored('/services/google/selectedCalendarIds'), ['familie-lindenweg@group.calendar.google.com', 'lena@example.com'], 'the choice stays');
});

test('Google refuses the account: the page asks to sign in again, and says why', async (context) => {
  const invented = await google(context, { stored: true });
  const page = await open('googleCalendar');
  await seen(testOf(page, 'googleCalendar'));
  invented.answer = () => [401, { error: 'invalid_grant' }];
  await testOf(page, 'googleCalendar').click();
  await seen(inGoogle(page, t.google.signInAgain));
  await says(page, 'googleCalendar', t.problems.signed_out);
  await seen(head(page, 'googleCalendar').getByText('jonas@example.com'));
  assert.equal(await row(page, 'googleCalendar').getByText(t.google.signedInAs('jonas@example.com')).count(), 0, 'nobody is signed in now');
});

test('what the mirror says about the way back: only on the mirror itself, when it is localhost', async () => {
  const page = await open('googleCalendar');
  // The family has the address with "localhost". This page was opened by a number, as from a phone.
  await seen(row(page, 'googleCalendar').getByText(t.google.onlyThere));
  await row(page, 'googleCalendar').locator('summary').click();
  assert.equal(await field(page, '/services/google/redirectUri').locator('input').inputValue(), 'http://localhost:3000/api/auth/google/callback');
});

test('what somebody has set on the device is told and has no field', async (context) => {
  process.env.GOOGLE_CLIENT_ID = 'geraet.apps.example.com';
  context.after(() => { delete process.env.GOOGLE_CLIENT_ID; });
  const page = await open('googleCalendar');
  await row(page, 'googleCalendar').locator('summary').click();
  await seen(row(page, 'googleCalendar').getByText(t.google.onDevice));
  assert.equal(await field(page, '/services/google/clientId').count(), 0);
  assert.equal(await field(page, '/services/google/redirectUri').count(), 1);
});

test('without a client ID the page says what is needed, and the fields stand open', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, '/services/google/clientId', ''), '/services/google/selectedCalendarIds', []));
  const page = await open('googleCalendar');
  await seen(row(page, 'googleCalendar').getByText(new RegExp(t.google.needsClient.slice(0, 40))));
  await seen(field(page, '/services/google/clientId').locator('input'));
  assert.equal(await inGoogle(page, t.google.signIn).count(), 0);
  assert.equal(await row(page, 'googleCalendar').getByRole('link', { name: t.google.toCalendars }).getAttribute('href'), '#/people');
});

// ---- Weather and AI ----

test('another weather service needs its key, and the old one says that it is not used', async () => {
  mirror.services['api.openweathermap.org'] = () => ({ main: { temp: 4 }, weather: [{ id: 800 }] });
  const page = await open('weather');
  await field(page, '/services/weather/provider').locator('select').selectOption('openweathermap');
  await seen(row(page, 'weather', 'OpenWeatherMap').getByText(t.weather.onlyNow));
  await page.getByRole('button', { name: `${secret.enter}: OpenWeatherMap` }).click();
  await typeKey(page, 'geheim-wetter');
  await seen(field(page, '/secrets/weather.openweathermap').getByText(secret.saved));
  await save(page);
  assert.equal(await stored('/services/weather/provider'), 'openweathermap');

  await field(page, '/services/weather/provider').locator('select').selectOption('open-meteo');
  await row(page, 'weather').locator('summary').click();
  await seen(row(page, 'weather').getByText(t.key.othersHelp));
  await seen(row(page, 'weather').getByText(secret.saved));
});

test('what the old AI service said is not said of the new one', async () => {
  mirror.services['api.anthropic.com'] = () => refusal(401);
  const page = await open('ai');
  await testOf(page, 'ai').click();
  await seen(row(page, 'ai').getByText(t.why.auth));
  await field(page, `${LLM}/provider`).locator('select').selectOption('openai');
  await seen(row(page, 'ai', 'OpenAI').getByText(t.saveFirst));
  assert.equal(await row(page, 'ai', 'OpenAI').getByText(t.why.auth).count(), 0);
});

test('another AI service gets its own model, and back again the one that was saved', async () => {
  const page = await open('ai');
  const provider = field(page, `${LLM}/provider`).locator('select');
  const model = (title) => row(page, 'ai', title).locator(`[data-setting="${LLM}/model"] select`);
  await seen(model());
  assert.equal(await model().inputValue(), 'claude-haiku-5-5');
  await provider.selectOption('openai');
  await seen(page.getByRole('button', { name: `${secret.enter}: OpenAI` }));
  assert.notEqual(await model('OpenAI').inputValue(), 'claude-haiku-5-5');
  await provider.selectOption('anthropic');
  assert.equal(await model().inputValue(), 'claude-haiku-5-5');
  await model().selectOption({ label: t.ai.otherModel });
  await row(page, 'ai').getByLabel(t.ai.modelName).fill('claude-von-morgen');
  await save(page);
  assert.deepEqual([await stored(`${LLM}/provider`), await stored(`${LLM}/model`)], ['anthropic', 'claude-von-morgen']);
  await page.reload();
  await seen(model());
  assert.equal(await model().inputValue(), 'claude-von-morgen');
});

test('a server at home needs an address and no key', async () => {
  mirror.services['ki.example'] = () => ({ choices: [{ message: { content: '{"ok":true}' } }] });
  const page = await open('ai');
  await field(page, `${LLM}/provider`).locator('select').selectOption('custom');
  await seen(row(page, 'ai', t.choices.provider.custom).getByText(t.ai.modelFirst));
  await row(page, 'ai', t.choices.provider.custom).locator(`[data-setting="${LLM}/model"] input`).fill('lokal');
  await save(page);
  await says(page, 'ai', t.notConnected, t.choices.provider.custom); // without its address there is nothing to test
  await testOf(page, 'ai', t.choices.provider.custom).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: `${t.connect}: ${t.key.ownServer}` }).click();
  await seen(sheet(page).getByRole('heading', { name: t.key.connect['ai.custom'] }));
  await sheet(page).getByLabel(secret.address, { exact: true }).fill('http://ki.example:11434/v1');
  await sheet(page).getByRole('button', { name: secret.testAndSave }).click();
  await seen(sheet(page).getByText(new RegExp(secret.didNotWork)));
  await sheet(page).getByRole('button', { name: secret.needsNone }).click();
  await seen(field(page, '/secrets/ai.custom').getByText('ki.example'));
  assert.deepEqual([await stored(`${LLM}/provider`), await stored(`${LLM}/model`)], ['custom', 'lokal']);
  await row(page, 'ai', t.choices.provider.custom).locator('summary').click();
  await seen(field(page, '/secrets/ai.anthropic').getByText(secret.saved));
});

test('OpenAI switches a model off: the page says it, and one press chooses the next', async () => {
  await putKey('ai.openai', { value: 'geheim-openai' });
  const notice = { model: 'gpt-6-luna', used: 'gpt-6-luna', state: 'retires', lastDay: '2027-02-01', replacement: 'gpt-6.1-sol' };
  await mirror.edit((tree) => setAt(setAt(tree, `${LLM}/provider`, 'openai'), `${LLM}/model`, notice.model));
  mirror.answers['GET /llm/notice'] = () => [200, notice];
  const page = await open('ai');
  await seen(row(page, 'ai', 'OpenAI').getByText(/OpenAI switches gpt-6-luna off on/));
  await page.getByRole('button', { name: t.ai.take(notice.replacement) }).click();
  assert.equal(await row(page, 'ai', 'OpenAI').getByText(/OpenAI switches/).count(), 0);
  await save(page);
  assert.equal(await stored(`${LLM}/model`), 'gpt-6.1-sol');
});

// ---- Two devices, and a silent mirror ----

test('another device saves at the same time: only what this page changed is in question', async () => {
  const page = await open('googleRoutes');
  await field(page, `${TRAVEL}/googleRoutesForAllModes`).getByRole('switch').click();
  await mirror.edit((tree) => setAt(tree, `${TRAVEL}/refreshMinutes`, 60));
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.deepEqual([await stored(`${TRAVEL}/refreshMinutes`), await stored(`${TRAVEL}/googleRoutesForAllModes`)], [60, true]);
});

test('two devices choose another interval: the question has words and no bare numbers', async () => {
  const page = await open('googleRoutes');
  await field(page, `${TRAVEL}/refreshMinutes`).locator('select').selectOption({ label: t.googleRoutes.minutes(10) });
  await mirror.edit((tree) => setAt(tree, `${TRAVEL}/refreshMinutes`, 60));
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(sheet(page).getByText('10 minutes', { exact: true }));
  await seen(sheet(page).getByText('1 hour', { exact: true }));
});

test('without an answer the rows stay and say nothing', async () => {
  const page = await open();
  await says(page, 'homeAssistant', t.states.works);
  await page.route('**/api/state', (route) => route.abort());
  await page.reload();
  await seen(head(page, 'googleRoutes'));
  assert.equal(await head(page, 'googleRoutes').getByText(t.states.not_asked).count(), 0);
  await head(page, 'googleRoutes').click();
  await seen(field(page, '/secrets/routes.google').getByText(secret.saved));
});

// ---- The rules for every page ----

for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de']]) {
  test(`the rules hold with everything open: ${size}, ${language}`, async (context) => {
    await google(context, { stored: true });
    await mirror.edit((tree) => setAt(tree, '/services/weather/provider', 'openweathermap'));
    mirror.services['ha.example'] = () => refusal(401);
    const words = TEXTS[language];
    const page = await open('', { size, language, reducedMotion: 'reduce' });
    await seen(page.getByText(words.connections.problems.auth));
    await checkTitle(page, 'connections', { title: words.connections.title, language });
    await checkRules(page, 'closed');
    await openAll(page);
    await checkRules(page, 'open');
    await checkCalm(page, 'open');
    await page.getByRole('button', { name: `${words.shell.secret.replace}: ${words.connections.names.homeAssistant}` }).click();
    await sheet(page).locator('input').last().fill('geheim');
    await sheet(page).getByRole('button', { name: words.shell.secret.testAndSave }).click();
    await seen(sheet(page).getByText(words.shell.secret.codes.auth));
    await checkRules(page, 'the sheet of a key');
    await sheet(page).locator('input').last().fill('');
    await sheet(page).getByRole('button', { name: words.shell.cancel }).click();
    await page.getByRole('button', { name: words.connections.google.signOut }).click();
    await seen(sheet(page).getByText(words.connections.google.signOutText));
    await checkRules(page, 'the sheet of the sign-out');
  });
}

test('on an iPad everything has its room, and a finger does everything', async () => {
  const page = await open('', { size: { width: 820, height: 1180 }, hasTouch: true, language: 'de' });
  const words = TEXTS.de.connections;
  await seen(head(page, 'googleRoutes'));
  await openAll(page);
  await checkRules(page, 'iPad');
  await page.getByRole('button', { name: `${words.test}: ${words.names.homeAssistant}` }).tap();
  await seen(row(page, 'homeAssistant').getByText(words.itWorks));
});

test('big letters have room at every width', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, `${LLM}/model`, 'ein-modell-mit-einem-sehr-langen-namen-2026-12-23-preview'), '/services/google/redirectUri', 'http://ein-spiegel-mit-einem-langen-namen.example:3000/api/auth/google/callback'));
  for (const [width, scale] of [[320, 100], [390, 100], [768, 100], [820, 100], [1024, 100], [1280, 100], [1440, 100], [390, 200], [768, 200], [820, 200], [1280, 200], [1440, 200]]) {
    const page = await open('', { size: { width, height: 900 }, language: 'de' });
    await seen(head(page, 'googleRoutes'));
    await openAll(page);
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    await checkWidth(page, `${width} px, ${scale} %`);
    await page.context().close();
  }
});

test('with the keyboard everything is reached and seen', async () => {
  for (const viewport of Object.values(SIZES)) {
    const page = await open('googleRoutes', { size: viewport });
    await field(page, `${TRAVEL}/googleRoutesForAllModes`).getByRole('switch').click(); // so that the bar lies over the page
    await checkFocus(page, `${viewport.width}`);
  }
});
