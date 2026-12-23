const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');

const { normalizeFestive } = require('../src/config/festive');
const { startServer } = require('./helpers/server');

const USUAL = { christmas: { enabled: true, from: '12-23', to: '12-27', look: 'village' }, birthday: { enabled: true } };

let server;
test.before(async () => { server = await startServer(); });
test.after(async () => { await server.close(); });

const getConfig = async () => (await server.request('GET', '/api/config')).json;
const saveConfig = async (config) => (await server.request('POST', '/api/config', { body: config })).json.config;
const inFile = () => JSON.parse(server.readFile('config.json')).festive;

test('without settings, and with broken ones, both modes are on and Christmas is from 23 to 27 December', () => {
  for (const raw of [undefined, null, 'yes', [], {}, { christmas: null, birthday: 7 }, { christmas: { from: '12-23' } }]) {
    assert.deepEqual(normalizeFestive(raw), USUAL, JSON.stringify(raw));
  }
});

test('days that are none make the range the usual one, all other days stay', () => {
  const range = (from, to) => {
    const { christmas } = normalizeFestive({ christmas: { from, to } });
    return [christmas.from, christmas.to];
  };
  for (const [from, to] of [['12-23', '02-30'], ['13-01', '12-27'], ['00-10', '01-06'], ['12-1', '12-27'], ['23.12.', '27.12.'], [1223, 1227], ['12-06\n', '12-27']]) {
    assert.deepEqual(range(from, to), ['12-23', '12-27'], `${from} to ${to}`);
  }
  for (const days of [['12-01', '12-31'], ['12-06', '01-06'], ['12-24', '12-24'], ['02-20', '02-29']]) {
    assert.deepEqual(range(...days), days);
  }
});

test('a look that does not exist is the usual one', () => {
  const lookOf = (look) => normalizeFestive({ christmas: { look } }).christmas.look;
  assert.deepEqual(['village', 'paper', 'glass', null, 7].map(lookOf), ['village', 'paper', 'village', 'village', 'village']);
});

test('a config from before the update has the festive days, and what the family changes is kept', async () => {
  fs.writeFileSync(`${server.dir}/config.json`, JSON.stringify({ system: { displayLocale: 'de' } }));
  const config = await getConfig();
  assert.deepEqual(config.festive, USUAL);

  const wanted = { christmas: { enabled: true, from: '12-06', to: '01-06', look: 'paper' }, birthday: { enabled: false } };
  assert.deepEqual((await saveConfig({ ...config, festive: wanted })).festive, wanted);
  assert.deepEqual(inFile(), wanted);
  await server.restart();
  assert.deepEqual((await getConfig()).festive, wanted);
});

test('a settings page from before the update does not reset the festive days', async () => {
  const { festive, ...old } = await getConfig();
  await saveConfig(old);
  assert.deepEqual(inFile(), festive);
});

test('"Show it now" stands in the file that the display watches, for two minutes, and changes nothing else', async () => {
  const before = JSON.parse(server.readFile('config.json'));
  const asked = Date.now();
  const answer = await server.request('POST', '/api/festive/try-out', { body: { mode: 'christmas_eve', look: 'village' } });
  assert.equal(answer.status, 200);
  const until = Date.parse(answer.json.until);
  assert.ok(until >= asked + 120000 && until <= Date.now() + 120000);

  const { festive, ...rest } = JSON.parse(server.readFile('config.json'));
  const { festive: festiveBefore, ...restBefore } = before;
  assert.deepEqual(festive, { ...festiveBefore, tryOut: { mode: 'christmas_eve', look: 'village', until: answer.json.until } });
  assert.deepEqual(rest, restBefore);
});

test('"Show it now" without a look shows the one of the settings', async () => {
  await server.request('POST', '/api/festive/try-out', { body: { mode: 'christmas' } });
  assert.equal(inFile().christmas.look, 'paper');
  assert.equal(inFile().tryOut.look, 'paper');
});

test('a save of the settings during a try-out does not end it', async () => {
  const { tryOut } = inFile();
  const config = await getConfig();
  await saveConfig({ ...config, theme: { ...config.theme, accentColor: '#B58EC7' } });
  assert.deepEqual(inFile().tryOut, tryOut);
});

test('the days before a birthday and a birthday can be tried out, and they have no look', async () => {
  for (const mode of ['birthday_before', 'birthday']) {
    const answer = await server.request('POST', '/api/festive/try-out', { body: { mode } });
    assert.equal(answer.status, 200);
    assert.deepEqual(inFile().tryOut, { mode, until: answer.json.until });
  }
});

test('only what the mirror can show can be tried out', async () => {
  const before = server.readFile('config.json');
  for (const body of [{}, { mode: 'easter' }, { mode: ['christmas'] }, { mode: 'christmas', look: 'glass' }]) {
    assert.equal((await server.request('POST', '/api/festive/try-out', { body })).status, 400);
  }
  assert.equal(server.readFile('config.json'), before);
  assert.equal(normalizeFestive({ tryOut: { mode: 'christmas', until: 'soon' } }).tryOut, undefined);
});
