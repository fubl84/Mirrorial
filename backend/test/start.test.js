const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { TOKEN } = require('./helpers/server');

// The start of the real program, as the mirror does it after a power cut, with files that are not as they should be.

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

// No test reaches the internet: every request goes to a port where nobody listens.
const NO_NETWORK = Object.fromEntries(['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy'].map((name) => [name, 'http://127.0.0.1:1']));

const FILES = {
  config: 'config.json', household: 'data/household.json', sources: 'data/calendar-sources.json', secrets: 'data/secrets.json',
};

// The mirror of the invented family with one save, so that there are two states. Nothing runs yet.
const makeMirror = async (t) => {
  const mirror = await startFamilyMirror();
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; });
  const settings = await mirror.readSettings();
  t.after(mirror.close);
  return { dir: mirror.dir, settings, at: (name) => path.join(mirror.dir, FILES[name] ?? name) };
};

//   -> { log, code, ask, stop }, code is null while it runs
const run = async (t, dir) => {
  const port = await freePort();
  const child = spawn(process.execPath, ['index.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, ...NO_NETWORK, NO_PROXY: '', no_proxy: '', PORT: port, MIRRORIAL_DATA_DIR: path.join(dir, 'data'), MIRRORIAL_CONFIG_PATH: path.join(dir, 'config.json'), MIRRORIAL_APPS_DIR: path.join(dir, 'apps'), MIRRORIAL_ACCESS_TOKEN: TOKEN,
    },
  });
  let log = '';
  const ended = new Promise((resolve) => { child.on('exit', resolve); });
  t.after(() => child.kill());
  const isUp = new Promise((resolve) => {
    [child.stdout, child.stderr].forEach((stream) => stream.on('data', (chunk) => {
      log += chunk;
      if (log.includes('backend running')) resolve(null);
    }));
  });
  const code = await Promise.race([isUp, ended]);
  const ask = async (url, options) => (await fetch(`http://127.0.0.1:${port}${url}`, { ...options, headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' } })).json();
  return { log: () => log, code, ask, stop: () => { child.kill(); return ended; } };
};

const keptOf = (dir, name) => {
  const folder = path.dirname(path.join(dir, FILES[name]));
  const file = fs.readdirSync(folder).find((each) => each.startsWith(`${path.basename(FILES[name])}.damaged-`));
  return file && path.join(folder, file);
};

const DAMAGES = { config: (text) => text.slice(0, text.length / 2), household: () => '', sources: (text) => '\0'.repeat(text.length) };
for (const [name, damage] of Object.entries(DAMAGES)) {
  test(`a damaged file (${name}) does not keep the mirror dark: it becomes the last saved state again, and is kept`, async (t) => {
    const { dir, settings, at } = await makeMirror(t);
    const damaged = damage(fs.readFileSync(at(name), 'utf8'));
    fs.writeFileSync(at(name), damaged);
    const { code, log, ask, stop } = await run(t, dir);
    assert.equal(code, null, log());
    assert.deepEqual(await ask('/api/settings'), settings);
    assert.equal(fs.readFileSync(keptOf(dir, name), 'utf8'), damaged);
    assert.equal(fs.statSync(keptOf(dir, name)).mode & 0o777, 0o600);
    assert.match(log(), new RegExp(`${path.basename(FILES[name])} was damaged and is kept as`));
    assert.doesNotMatch(log(), /geheim/);
    const { gridLayouts } = JSON.parse(fs.readFileSync(at('config'), 'utf8'));
    assert.equal(gridLayouts.portrait.modules.find(({ type }) => type === 'home_assistant').config.token, 'geheim-home-assistant', 'the wall can still ask Home Assistant');
    await stop();
  });
}

test('what a cut-off save left behind is removed at the start, and nothing else', async (t) => {
  const { dir, at } = await makeMirror(t);
  const beside = (name, file) => path.join(path.dirname(at(name)), file);
  const own = [
    beside('config', '.config.json.settings.4000001.1798000000000.k3x9ab.tmp'), beside('sources', '.secrets.json.settings.4000001.1798000000000.k3x9ab.tmp'),
    beside('household', '.household.json.settings.4000001.1798000000000.a.tmp'), beside('household', 'history/.6.json.settings.4000001.1798000000000.k3x9ab.tmp'),
  ];
  // Of the version from before, of somebody else, and of a second backend that is just saving.
  const others = [
    beside('config', '.config.json.4000001.1798000000000.k3x9ab.tmp'), beside('household', 'cache/.travel.json.4000001.1798000000000.k3x9ab.tmp'),
    beside('household', 'cache/live.json.corrupt-1798000000000'), beside('household', 'settings.tmp'), beside('household', `.secrets.json.settings.${process.pid}.1798000000000.k3x9ab.tmp`),
  ];
  [...own, ...others].forEach((file) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"value":"geheim"');
  });
  const old = beside('household', `.household.json.settings.${process.pid}.1798000000000.k3x9ab.tmp`);
  fs.writeFileSync(old, '{');
  fs.utimesSync(old, new Date('2026-12-01'), new Date('2026-12-01'));
  const { code, log, stop } = await run(t, dir);
  assert.equal(code, null, log());
  assert.deepEqual([...own, old].filter((file) => fs.existsSync(file)), []);
  assert.deepEqual(others.filter((file) => !fs.existsSync(file)), []);
  await stop();
});

test('damaged keys cannot come back from anywhere: the mirror starts without them, and the file is kept', async (t) => {
  const { dir, settings, at } = await makeMirror(t);
  fs.writeFileSync(at('secrets'), fs.readFileSync(at('secrets'), 'utf8').replace('"value": "', '"value": '));
  const { code, log, ask, stop } = await run(t, dir);
  assert.equal(code, null, log());
  const { sections, secrets } = await ask('/api/settings');
  assert.deepEqual(sections, settings.sections);
  assert.deepEqual([...new Set(Object.values(secrets))], [false]);
  assert.match(fs.readFileSync(keptOf(dir, 'secrets'), 'utf8'), /geheim-google-routes/);
  assert.doesNotMatch(log(), /geheim/);
  await stop();
});

test('without an earlier state the backend stops with one sentence and touches nothing', async (t) => {
  const { dir, at } = await makeMirror(t);
  fs.rmSync(at('data/history'), { recursive: true });
  fs.writeFileSync(at('household'), '{');
  const { code, log } = await run(t, dir);
  assert.equal(code, 1);
  assert.match(log(), /The backend stops, because the settings cannot be read: household\.json is damaged and cannot be read, and there is no earlier state of it\./);
  assert.equal(fs.readFileSync(at('household'), 'utf8'), '{');
  assert.equal(keptOf(dir, 'household'), undefined);
});

test('files of an older version are not mixed with the states of this one', async (t) => {
  const { dir, at } = await makeMirror(t);
  const { config } = contract('before');
  fs.writeFileSync(at('config'), JSON.stringify(config));
  fs.writeFileSync(at('household'), '{');
  const { code, log } = await run(t, dir);
  assert.equal(code, 1);
  assert.match(log(), /household\.json is damaged/);
  assert.deepEqual(JSON.parse(fs.readFileSync(at('config'), 'utf8')), config);
});

test('the settings of a newer version are not written over by this one', async (t) => {
  const { dir, at } = await makeMirror(t);
  const text = JSON.stringify({ ...JSON.parse(fs.readFileSync(at('config'), 'utf8')), version: 3 });
  fs.writeFileSync(at('config'), text);
  const { code, log } = await run(t, dir);
  assert.equal(code, 1);
  assert.match(log(), /from a newer Mirrorial/);
  assert.equal(fs.readFileSync(at('config'), 'utf8'), text);
});

test('a save that the power cut off before it reached the settings leaves no state, and the page can send it again', async (t) => {
  const { dir, settings, at } = await makeMirror(t);
  const unfinished = JSON.parse(fs.readFileSync(at('data/history/2.json'), 'utf8'));
  unfinished.values.system.system.rotation = 180;
  fs.writeFileSync(at('data/history/3.json'), JSON.stringify({ ...unfinished, id: 3, changes: [{ path: '/system/rotation', name: '', module: '' }] }));
  const { code, log, ask, stop } = await run(t, dir);
  assert.equal(code, null, log());
  const idsOf = async () => (await ask('/api/history')).states.map(({ id }) => id);
  assert.deepEqual(await idsOf(), [2, 1]);
  const { revision, value } = settings.sections.system;
  const body = JSON.stringify({ system: { revision, value: { system: { ...value.system, rotation: 180 } } } });
  assert.equal((await ask('/api/settings', { method: 'PUT', body })).newest, 3);
  assert.deepEqual(await idsOf(), [3, 2, 1]);
  await stop();
});

test('after going back to the settings from before the update, what was saved since then is still in the list', async (t) => {
  const { dir, settings, at } = await makeMirror(t);
  const { config, household, sources } = contract('before');
  Object.entries({ config, household, sources }).forEach(([name, content]) => fs.writeFileSync(at(name), JSON.stringify(content)));
  fs.rmSync(at('secrets'));
  const { code, log, ask, stop } = await run(t, dir);
  assert.equal(code, null, log());
  assert.notDeepEqual((await ask('/api/settings')).sections.mirror, settings.sections.mirror);
  const { newest, states } = await ask('/api/history');
  assert.deepEqual([newest, states.map(({ id }) => id)], [2, [2, 1]]);
  await stop();
});
