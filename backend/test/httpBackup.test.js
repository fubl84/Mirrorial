const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { TOKEN } = require('./helpers/server');
const { deviceKeyOf } = require('../src/security');

// The backup file: GET /api/backup, POST /api/backup/with-keys and POST /api/backup.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const FILES = ['config', 'household', 'calendar-sources', 'secrets'];
const allFiles = () => Object.fromEntries(FILES.map((name) => [name, mirror.inFile(name)]));
const download = async () => (await mirror.ask('GET', '/api/backup')).json;
const asDevice = { token: deviceKeyOf(TOKEN) };
const downloadWithKeys = (body = { code: TOKEN }) => mirror.request('POST', '/api/backup/with-keys', { ...asDevice, body });
const load = (body) => mirror.request('POST', '/api/backup', { ...asDevice, body });
const nameOf = ({ headers }) => /filename="([^"]+)"/.exec(headers['content-disposition'])?.[1];
const change = async () => {
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; });
  await mirror.save('people', ({ household }) => { household.members.pop(); });
};

test('the file has all settings, no key, no link and a name with the day', async () => {
  const answer = await mirror.ask('GET', '/api/backup');
  assert.equal(answer.status, 200);
  assert.match(nameOf(answer), /^mirrorial-\d{4}-\d\d-\d\d\.json$/);
  const { format, version, madeAt, sections, ...rest } = answer.json;
  assert.deepEqual([format, version, rest], ['mirrorial-backup', 2, {}]);
  assert.ok(Math.abs(Date.parse(madeAt) - Date.now()) < 5000);
  assert.deepEqual(Object.keys(sections).sort(), ['brief', 'calendars', 'connections', 'mirror', 'people', 'rules', 'system']);
  assert.doesNotMatch(answer.text, /geheim|test-token/);
});

test('the file comes back in: everything is as it was, and that is one state', async () => {
  const before = await mirror.readSettings();
  const file = await download();
  await change();
  const looked = await load({ file, check: true });
  assert.equal(looked.status, 200);
  assert.equal(looked.json.newest, 3);
  assert.deepEqual(looked.json.secrets, {});
  assert.deepEqual(looked.json.changes.map((each) => each.path), ['/theme/accentColor', '/household/members/member_4']);
  assert.notDeepEqual(await mirror.readSettings(), before, 'a look changes nothing');

  const loaded = await load({ file, newest: 3 });
  assert.equal(loaded.status, 200);
  assert.deepEqual(loaded.json, { sections: { mirror: before.sections.mirror, people: before.sections.people }, newest: 4, secrets: {} });
  assert.deepEqual(await mirror.readSettings(), before);
  assert.equal((await mirror.ask('POST', '/api/history/3/restore', { newest: 4 })).status, 200, 'and it can be undone');
  assert.equal((await mirror.readSettings()).sections.mirror.value.theme.accentColor, '#123456');
});

test('the state after loading says that a file made it, and when the file was made', async () => {
  const file = await download();
  await change();
  await load({ file: { ...file, madeAt: '2026-03-01T18:00:00.000Z' }, newest: 3 });
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#654321'; });
  await load({ file: { ...file, madeAt: 'neulich' }, newest: 5 });
  const causes = (await mirror.states()).states.map(({ cause }) => cause);
  assert.deepEqual(causes, [{ kind: 'backup', at: null }, null, { kind: 'backup', at: '2026-03-01T18:00:00.000Z' }, null, null, null]);
});

test('the file of another mirror does not send the wall to that mirror', async () => {
  const file = await download();
  const own = file.sections.system.system.backendUrl;
  file.sections.system.system.backendUrl = 'http://192.0.2.1:3000';
  file.sections.system.system.displayLocale = 'en';
  const looked = await load({ file, check: true });
  assert.deepEqual(looked.json.changes.map((each) => each.path), ['/system/displayLocale'], 'and it does not say that it would');
  assert.equal((await load({ file, newest: 1 })).status, 200);
  const { system } = (await mirror.readSettings()).sections.system.value;
  assert.deepEqual([system.backendUrl, system.displayLocale, mirror.inFile('config').system.backendUrl], [own, 'en', own]);
});

test('a file is not loaded over what somebody has saved since the look', async () => {
  const file = await download();
  await change();
  const before = allFiles();
  const late = await load({ file, newest: 1 });
  assert.deepEqual([late.status, late.json], [409, await mirror.states()]);
  assert.deepEqual(allFiles(), before);
});

test('a file with keys needs the access code for this very request, being logged in is not enough', async () => {
  for (const code of ['', 'wrong', undefined, 7, `${TOKEN}x`]) {
    const { status, json } = await downloadWithKeys({ code });
    assert.deepEqual([status, json.code], [403, 'code_wrong'], `${code}`);
    assert.equal(json.secrets, undefined);
  }
});

test('after ten wrong codes an address gets no file with keys for a while, not even with the right one', async () => {
  for (let time = 1; time <= 10; time += 1) assert.equal((await downloadWithKeys({ code: 'wrong' })).status, 403);
  for (const code of ['wrong', TOKEN]) {
    const { status, json } = await downloadWithKeys({ code });
    assert.deepEqual([status, json.code], [429, 'too_many_tries']);
  }
  const file = { ...(await mirror.request('GET', '/api/backup', asDevice)).json, secrets: {} };
  assert.equal((await load({ file, code: TOKEN, check: true })).status, 429, 'the tries count for both ways');
  assert.equal((await mirror.request('GET', '/api/settings', asDevice)).status, 200, 'and for nothing else that a device does');
});

test('an empty field is no try, so nobody locks the house out by pressing the button', async () => {
  for (const code of ['', ' ', undefined, '', ' ', undefined]) assert.equal((await downloadWithKeys({ code })).status, 403);
  assert.equal((await downloadWithKeys()).status, 200);
});

test('nine wrong codes and then the right one: the count begins again', async () => {
  for (let round = 1; round <= 3; round += 1) {
    for (let time = 1; time <= 9; time += 1) await downloadWithKeys({ code: 'wrong' });
    assert.equal((await downloadWithKeys()).status, 200);
  }
});

test('the code is in no log line and in no address', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.join(' ')));
  const written = t.mock.method(process.stdout, 'write', process.stdout.write);
  await downloadWithKeys();
  await downloadWithKeys({ code: 'nearly-right' });
  await load({ file: { format: 'mirrorial-backup', version: 2, secrets: {} }, code: 'nearly-right' });
  const all = [...lines, ...written.mock.calls.map(({ arguments: [text] }) => `${text}`)].join('\n');
  assert.doesNotMatch(all, new RegExp(`${TOKEN}|nearly-right|geheim`));
});

test('the file with keys says so in its name, has each key with its address, and neither the access code nor the sign-in at Google', async () => {
  fs.mkdirSync(mirror.dataFile('accounts'), { recursive: true });
  fs.writeFileSync(mirror.dataFile('accounts/google-account.json'), JSON.stringify({ refreshToken: 'google-sign-in' }));
  const answer = await downloadWithKeys();
  assert.equal(answer.status, 200);
  assert.match(nameOf(answer), /^mirrorial-\d{4}-\d\d-\d\d-with-keys\.json$/);
  assert.match(answer.headers['cache-control'] ?? '', /no-store/);
  assert.deepEqual(answer.json.secrets, contract('after').secrets.secrets);
  assert.ok(!answer.text.includes(TOKEN));
  assert.ok(!answer.text.includes('google-sign-in'));
});

test('a file with keys on a new mirror: the look says which are new, and then every key is with its address', async () => {
  const { json: file } = await downloadWithKeys();
  await mirror.close();
  mirror = await startFamilyMirror((files) => ({ ...files, secrets: { version: 2, secrets: { 'ai.anthropic': { value: 'other', address: '', user: '' }, 'routes.google': files.secrets.secrets['routes.google'], 'weather.openweathermap': { value: 'kept', address: '', user: '' } } } }));
  assert.equal((await load({ file, check: true })).json.code, 'code_wrong');
  assert.equal((await load({ file, newest: 1 })).json.code, 'code_wrong');
  const looked = await load({ file, check: true, code: TOKEN });
  assert.equal(looked.status, 200);
  assert.deepEqual(looked.json.changes, []);
  const { 'ai.anthropic': ai, 'routes.google': routes, homeAssistant } = looked.json.secrets;
  assert.deepEqual([ai, routes, homeAssistant, looked.json.secrets['weather.openweathermap']], ['replaced', 'same', 'new', undefined]);
  assert.doesNotMatch(looked.text, /geheim/);

  const loaded = await load({ file, newest: 1, code: TOKEN });
  assert.equal(loaded.status, 200);
  assert.doesNotMatch(loaded.text, /geheim/);
  assert.deepEqual(loaded.json.secrets.homeAssistant, { host: 'http://ha.example:8123', user: '' });
  assert.equal(loaded.json.secrets['routes.google'], undefined, 'only what is new is in the answer');
  assert.deepEqual(mirror.inFile('secrets').secrets, { ...file.secrets, 'weather.openweathermap': { value: 'kept', address: '', user: '' } });
  assert.equal(mirror.inFile('config').gridLayouts.portrait.modules.find(({ type }) => type === 'home_assistant').config.token, 'geheim-home-assistant');
  assert.deepEqual((await mirror.states()).states[0].secrets, ['ai.anthropic']);
});

test('a broken file changes nothing, and the answer says what is wrong with it', async () => {
  const file = await download();
  const { json: withKeys } = await downloadWithKeys();
  const before = allFiles();
  const edited = (edit, from = file) => {
    const copy = structuredClone(from);
    edit(copy);
    return copy;
  };
  const cases = [
    ['a text', 'not_a_backup', 'nothing'],
    ['nothing', 'not_a_backup', undefined],
    ['another file', 'not_a_backup', contract('after').config],
    ['a later version', 'newer_version', edited((copy) => { copy.version = 3; })],
    ['no sections', 'damaged', edited((copy) => { delete copy.sections; })],
    ['one section is missing', 'damaged', edited((copy) => { delete copy.sections.people; })],
    ['the family is a text', 'damaged', edited((copy) => { copy.sections.people.household.members = 'Jonas'; })],
    ['a person without an id', 'damaged', edited((copy) => { copy.sections.people.household.members[0].id = ''; })],
    ['a place without its part', 'damaged', edited((copy) => { delete copy.sections.mirror.modules.clock_1; })],
    ['a key without its address', 'damaged', edited((copy) => { delete copy.secrets.homeAssistant.address; }, withKeys)],
    ['a key for an address in the mirror', 'damaged', edited((copy) => { copy.secrets.homeAssistant.address = 'http://169.254.169.254'; }, withKeys)],
    ['a key with an unknown name', 'damaged', edited((copy) => { copy.secrets.nothing = { value: 'x', address: '', user: '' }; }, withKeys)],
    ['the keys are a list', 'damaged', edited((copy) => { copy.secrets = []; })],
  ];
  for (const [title, code, broken] of cases) {
    const { status, json } = await load({ file: broken, newest: 1, code: TOKEN });
    assert.deepEqual([status, json.code], [422, code], title);
    assert.equal(typeof json.details, 'string', title);
  }
  assert.equal((await load({ file: cases.at(-1)[2], check: true, code: TOKEN })).json.code, 'damaged', 'the look says so too');
  const cut = await mirror.ask('POST', '/api/backup', JSON.stringify({ file, newest: 1 }).slice(0, -200));
  assert.deepEqual([cut.status, cut.json.code], [400, 'unreadable']);
  assert.deepEqual(allFiles(), before);
  assert.equal((await mirror.states()).newest, 1);
});

test('an odd value in the file stops nothing, and what the file does not know yet gets the usual value', async () => {
  const file = await download();
  file.sections.mirror.theme.fontSizeBase = 99;
  delete file.sections.mirror.festive;
  delete file.sections.people.household.members[0].commute;
  assert.equal((await load({ file, newest: 1 })).status, 200);
  const { sections } = await mirror.readSettings();
  assert.equal(sections.mirror.value.theme.fontSizeBase, 99);
  assert.equal(sections.mirror.value.festive.birthday.enabled, true);
  assert.equal(sections.people.value.household.members[0].commute.mode, 'auto');
});

test('a value that a save refuses today does not make a whole file useless', async () => {
  const file = await download();
  const { people, calendars } = file.sections;
  people.household.members[0].places.work.label = '';
  people.household.members[0].tags = [''];
  calendars.sources[0].ownerEmails = ['jonas@example.org', 'jonas@example.org'];
  const { newest } = await mirror.states();
  assert.equal((await load({ file, newest })).status, 200);
  const { sections } = await mirror.readSettings();
  const [member] = sections.people.value.household.members;
  assert.deepEqual([member.places.work.label, member.tags, sections.calendars.value.sources[0].ownerEmails], ['Work', [], ['jonas@example.org']]);
  assert.equal((await mirror.ask('PUT', '/api/settings', { people: sections.people, calendars: sections.calendars })).status, 200, 'and the page can save what came of it');
});

test('a file without keys keeps the keys that are stored', async () => {
  const file = await download();
  const { secrets } = mirror.inFile('secrets');
  await change();
  await load({ file, newest: 3 });
  assert.deepEqual(mirror.inFile('secrets').secrets, secrets);
});
