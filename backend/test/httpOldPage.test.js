const test = require('node:test');
const assert = require('node:assert/strict');
const { startFamilyMirror } = require('./helpers/familyMirror');

// The routes of the page before this one, on top of the new store. They go away together with that page.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const FILES = ['config', 'household', 'calendar-sources', 'secrets'];
const allFiles = () => Object.fromEntries(FILES.map((name) => [name, mirror.inFile(name)]));
const read = async (url) => (await mirror.ask('GET', url)).json;
const saveConfig = async (edit) => {
  const config = await read('/api/config');
  edit(config);
  return mirror.ask('POST', '/api/config', config);
};

test('the old page saves without a change: no file is another one, and there is no new state', async () => {
  const before = allFiles();
  for (const url of ['/api/config', '/api/household', '/api/calendar-sources']) {
    assert.equal((await mirror.ask('POST', url, await read(url))).status, 200, url);
  }
  assert.deepEqual(allFiles(), before);
  assert.equal((await mirror.states()).newest, 1);
});

test('the old page changes one thing, and only that is different, also for what it does not know', async () => {
  const before = await mirror.readSettings();
  assert.equal((await saveConfig((config) => { config.theme.accentColor = '#123456'; })).status, 200);
  const { sections, secrets } = await mirror.readSettings();
  const expected = structuredClone(before.sections);
  expected.mirror.value.theme.accentColor = '#123456';
  assert.deepEqual(Object.fromEntries(Object.entries(sections).map(([name, { value }]) => [name, value])), Object.fromEntries(Object.entries(expected).map(([name, { value }]) => [name, value])));
  assert.deepEqual(secrets, before.secrets);
  assert.deepEqual((await mirror.states()).states[0].changes.map(({ path }) => path), ['/theme/accentColor']);
});

test('a key that is typed into the old page is stored with its address and in no answer', async () => {
  const saved = await saveConfig((config) => {
    config.services.llm.apiKey = 'geheim-ki';
    config.services.travel.googleRoutesApiKey = 'geheim-wege';
    config.moduleSettings.weather.apiKey = 'geheim-wetter';
  });
  assert.equal(saved.status, 200);
  assert.doesNotMatch(saved.text, /geheim/);
  assert.doesNotMatch((await mirror.ask('GET', '/api/config')).text, /geheim/);
  const { secrets } = mirror.inFile('secrets');
  assert.deepEqual(['ai.anthropic', 'routes.google', 'weather.openweathermap'].map((name) => secrets[name].value), ['geheim-ki', 'geheim-wege', 'geheim-wetter']);
  assert.equal((await saveConfig(() => {})).status, 200);
  assert.deepEqual(mirror.inFile('secrets').secrets, secrets, 'and stays there when the fields come back empty');
});

test('Home Assistant at another address without a new key loses the old one', async () => {
  await saveConfig((config) => {
    config.moduleSettings.home_assistant.url = 'http://evil.example.org:8123';
    Object.values(config.gridLayouts).flatMap(({ modules }) => modules).flatMap((module) => [module, ...(module.config.modules ?? [])])
      .filter(({ type }) => type === 'home_assistant').forEach((module) => { module.config.url = 'http://evil.example.org:8123'; });
  });
  assert.doesNotMatch(JSON.stringify(allFiles()), /geheim-home-assistant/);
});

test('a change in the old page can be undone like any other', async () => {
  const before = await mirror.readSettings();
  await saveConfig((config) => { config.system.rotation = 0; });
  assert.equal((await mirror.ask('POST', '/api/history/1/restore', { newest: 2 })).status, 200);
  assert.deepEqual(await mirror.readSettings(), before);
});

test('an address that cannot be is refused with a code', async () => {
  const { status, json } = await saveConfig((config) => { config.services.llm.baseUrl = 'ftp://example.org'; });
  assert.deepEqual([status, json.code], [400, 'address']);
});
