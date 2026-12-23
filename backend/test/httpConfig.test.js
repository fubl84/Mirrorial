const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const { startServer } = require('./helpers/server');

// Config and secret handling through the real routes.

let server;
test.before(async () => { server = await startServer({ trustLocal: false }); });
test.after(async () => { await server.close(); });

const auth = () => ({ token: server.token });
const getConfig = async () => (await server.request('GET', '/api/config', auth())).json;
const saveConfig = (config) => server.request('POST', '/api/config', { ...auth(), body: config });

test('the first read creates a usable config', async () => {
  const config = await getConfig();
  assert.ok(config.system);
  assert.ok(config.services.llm);
});

test('an API key is stored in the secrets file, never in config.json, and never sent back', async () => {
  const config = await getConfig();
  config.services.llm = { ...config.services.llm, enabled: true, provider: 'openai', apiKey: 'sk-test-SECRET-123456' };
  const saved = await saveConfig(config);
  assert.equal(saved.status, 200);
  assert.doesNotMatch(saved.text, /SECRET-123456/, 'the save response must not echo the key');

  assert.doesNotMatch(server.readFile('config.json'), /SECRET-123456/, 'not in config.json');
  assert.match(fs.readFileSync(server.dataFile('secrets.json'), 'utf8'), /SECRET-123456/);
  assert.equal(fs.statSync(server.dataFile('secrets.json')).mode & 0o777, 0o600);

  const again = await server.request('GET', '/api/config', auth());
  assert.doesNotMatch(again.text, /SECRET-123456/);
  assert.equal(again.json.services.llm.apiKey, '');
  assert.equal(again.json.services.llm.apiKeyConfigured, true);
});

test('saving again without retyping the key keeps it', async () => {
  const config = await getConfig();
  config.services.llm.apiKey = '';
  config.services.llm.model = 'another-model';
  await saveConfig(config);
  assert.match(fs.readFileSync(server.dataFile('secrets.json'), 'utf8'), /SECRET-123456/);
  assert.equal((await getConfig()).services.llm.model, 'another-model');
});

test('the saved key is dropped when the endpoint it belongs to changes (it must not be sent to a new host)', async () => {
  const config = await getConfig();
  config.services.llm.provider = 'custom';
  config.services.llm.baseUrl = 'http://192.0.2.50:11434';
  config.services.llm.apiKey = '';
  await saveConfig(config);
  assert.doesNotMatch(fs.readFileSync(server.dataFile('secrets.json'), 'utf8'), /SECRET-123456/);
  assert.equal((await getConfig()).services.llm.apiKeyConfigured, false);
});

test('a Home Assistant token never leaves the backend, survives a save with an empty field, and is dropped for a new URL', async () => {
  const config = await getConfig();
  config.moduleSettings = { ...(config.moduleSettings || {}), home_assistant: { url: 'http://ha.example:8123', token: 'HA-TOKEN-SECRET-987654' } };
  assert.equal((await saveConfig(config)).status, 200);
  // The display reads config.json from disk, so the token is there ...
  assert.match(server.readFile('config.json'), /HA-TOKEN-SECRET-987654/);
  // ... but no API answer contains it.
  const read = await server.request('GET', '/api/config', auth());
  assert.doesNotMatch(read.text, /HA-TOKEN-SECRET-987654/);
  assert.equal(read.json.moduleSettings.home_assistant.tokenConfigured, true);

  // The remote UI sends the field empty on the next save: the stored token is kept.
  const unchanged = read.json;
  unchanged.moduleSettings.home_assistant.token = '';
  await saveConfig(unchanged);
  assert.match(server.readFile('config.json'), /HA-TOKEN-SECRET-987654/);

  // Pointing the integration at another host must not send the old token there.
  const moved = (await getConfig());
  moved.moduleSettings.home_assistant.url = 'http://evil.example.net:8123';
  moved.moduleSettings.home_assistant.token = '';
  await saveConfig(moved);
  assert.doesNotMatch(server.readFile('config.json'), /HA-TOKEN-SECRET-987654/);
});

test('an invalid URL is refused with 400, says why, and nothing is saved', async () => {
  const before = server.readFile('config.json');
  const config = await getConfig();
  config.services.llm.baseUrl = 'ftp://example.com';
  const res = await saveConfig(config);
  assert.equal(res.status, 400);
  assert.match(res.json.details, /http/i);
  assert.equal(server.readFile('config.json'), before, 'config.json is unchanged after a refused save');
});

test('no temp files are left next to config.json and the file is private', async () => {
  const config = await getConfig();
  await saveConfig(config);
  const leftovers = fs.readdirSync(server.dir).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);
  assert.equal(fs.statSync(`${server.dir}/config.json`).mode & 0o777, 0o600);
});

test('a household, a secrets file and a config with broken parts still load, and saving repairs them', async () => {
  fs.writeFileSync(server.dataFile('household.json'), JSON.stringify({ home: null, members: [null, { name: 'Lena', tags: 'Physio' }], calendarRoles: 'none' }));
  fs.writeFileSync(server.dataFile('secrets.json'), JSON.stringify({ llm: null }));
  fs.writeFileSync(`${server.dir}/config.json`, JSON.stringify({ services: { context: null, llm: 'off' }, theme: null }));

  const household = (await server.request('GET', '/api/household', auth())).json;
  assert.deepEqual(household.members.map(({ name }) => name), ['Lena']);
  assert.equal(household.home.label, 'Home');
  const saved = await saveConfig(await getConfig());
  assert.equal(saved.status, 200);
  assert.equal(saved.json.config.services.llm.apiKeyConfigured, false);
  assert.deepEqual(JSON.parse(server.readFile('config.json')).services.context.eventHintRules, []);

  fs.writeFileSync(server.dataFile('secrets.json'), 'null');
  assert.equal((await getConfig()).services.llm.apiKeyConfigured, false);
});

test('whose calendar is whose, the addresses of a member and the usual way to travel survive a save', async () => {
  const household = {
    members: [{ id: 'm1', name: 'Jonas', emails: ['jonas@example.org'], calendarIds: ['jonas'] }],
    calendarRoles: { jonas: { role: 'person', info: null, work: true } },
    travelMode: 'bike',
  };
  assert.equal((await server.request('POST', '/api/household', { ...auth(), body: household })).status, 200);
  const { members, calendarRoles, travelMode } = (await server.request('GET', '/api/household', auth())).json;
  assert.deepEqual({ emails: members[0].emails, calendarRoles, travelMode }, { emails: household.members[0].emails, calendarRoles: { jonas: { ...household.calendarRoles.jonas, mayLeave: false } }, travelMode: 'bike' });
});

test('a settings page from before the update does not wipe what it does not know, and what it empties is empty', async () => {
  const save = async (household) => (await server.request('POST', '/api/household', { ...auth(), body: household })).json.household;
  const known = await save({
    members: [{ id: 'm1', name: 'Jonas', emails: ['jonas@example.org'], tags: ['Volleyball'] }, { id: 'm2', name: 'Lena', emails: ['lena@example.org'] }],
    calendarRoles: { jonas: { role: 'person', info: null, work: true } },
    travelMode: 'bike',
  });
  const saved = await save({ home: known.home, members: [{ id: 'm2', name: 'Lena', tags: [] }, { id: 'm1', name: 'Jonas B.', tags: [] }, { name: 'Mia' }], savedPlaces: [] });
  assert.deepEqual(saved.calendarRoles, known.calendarRoles);
  assert.equal(saved.travelMode, 'bike');
  assert.deepEqual(saved.members.map(({ name, emails, tags }) => [name, emails, tags]), [['Lena', ['lena@example.org'], []], ['Jonas B.', ['jonas@example.org'], []], ['Mia', [], []]]);

  const emptied = await save({ ...saved, members: [{ ...saved.members[0], emails: [] }], calendarRoles: {}, travelMode: '' });
  assert.deepEqual([emptied.members.map(({ name, emails }) => [name, emails]), emptied.calendarRoles, emptied.travelMode], [[['Lena', []]], {}, '']);
});

test('a settings page from before the update does not take the names and colours from the tiles, a newer one can', async () => {
  const save = async (entityCards) => {
    const config = await getConfig();
    config.moduleSettings.home_assistant.entityCards = entityCards;
    return (await saveConfig(config)).json.config.moduleSettings.home_assistant.entityCards;
  };
  const hall = { entityId: 'light.hall', icon: 'auto', displayType: 'small', name: 'Hall', color: '#3b82f6' };
  const bath = { entityId: 'sensor.bath', icon: 'auto', displayType: 'medium', name: '', color: '' };
  assert.deepEqual(await save([hall, bath]), [hall, bath]);

  const old = ({ entityId, icon }) => ({ entityId, icon, displayType: 'large' });
  assert.deepEqual(await save([old(bath), old(hall), 'light.attic']), [
    { ...bath, displayType: 'large' }, { ...hall, displayType: 'large' }, { entityId: 'light.attic', icon: 'auto', displayType: 'medium', name: '', color: '' },
  ]);
  assert.deepEqual(await save([{ ...hall, name: '' }]), [{ ...hall, name: '' }]);
  assert.deepEqual(await save([{ ...hall, name: '', color: '' }]), [{ ...hall, name: '', color: '' }]);
});
