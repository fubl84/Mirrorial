// The way back: scripts/settings-from-before.sh puts the old files back, and the backend from before the new admin works with them.
// That backend comes out of git, so this needs a clone with its history.

const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { carryOver } = require('../src/settings/migrate');

const contract = structuredClone(require('./fixtures/contract/before.json'));
// Not the usual days, so it shows whether they are kept.
contract.config.festive = { christmas: { enabled: true, from: '12-06', to: '01-06', look: 'paper' }, birthday: { enabled: false } };

const PROJECT = path.join(__dirname, '../..');
const SCRIPT = path.join(PROJECT, 'scripts/settings-from-before.sh');
const OLD_BACKEND = 'a0e3004'; // the last version without the new admin: with Christmas and birthdays, on the mirror since 23 December 2026
const FILES = { 'config.json': 'config', 'household.json': 'household', 'calendar-sources.json': 'sources', 'secrets.json': 'secrets', 'cache/calendar-events.json': 'calendarCache' };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-back-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

let count = 0;
// A mirror that was carried over. `leaveOut` are files that it never had.
const createMirror = async ({ leaveOut = [] } = {}) => {
  count += 1;
  const dir = path.join(root, `mirror-${count}`);
  const data = path.join(dir, 'data');
  const at = (name) => (name === 'config.json' ? path.join(dir, name) : path.join(data, name));
  fs.mkdirSync(path.join(data, 'cache'), { recursive: true });
  // As the old backend writes them: the keys are for nobody else.
  Object.entries(FILES).filter(([name]) => !leaveOut.includes(name)).forEach(([name, part]) => fs.writeFileSync(at(name), JSON.stringify(contract[part], null, 2), { mode: name === 'cache/calendar-events.json' ? 0o644 : 0o600 }));
  const read = () => Object.fromEntries(Object.keys(FILES).map((name) => [name, fs.existsSync(at(name)) ? [fs.readFileSync(at(name), 'utf8'), fs.statSync(at(name)).mode & 0o777] : null]));
  const old = read();
  const start = () => carryOver({
    paths: { dataRoot: data, config: at('config.json'), household: at('household.json'), calendarSources: at('calendar-sources.json'), secrets: at('secrets.json'), calendarCache: at('cache/calendar-events.json') }, log: () => {},
  });
  await start();

  // Stands in for the services of the system and notes what it is told.
  const bin = path.join(dir, 'bin');
  const told = path.join(dir, 'told');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'systemctl'), `#!/bin/bash\n[[ $1 == cat ]] || echo "$@" >> "${told}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'sudo'), '#!/bin/bash\n"$@"\n', { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MIRRORIAL_CONFIG_PATH: at('config.json'), MIRRORIAL_DATA_DIR: data, PORT: '1' };
  return {
    dir, data, at, read, old, start, bin,
    goBack: (args = ['--yes'], input = '', more = {}) => spawnSync(SCRIPT, args, { encoding: 'utf8', env: { ...env, ...more }, input }),
    told: () => (fs.existsSync(told) ? fs.readFileSync(told, 'utf8').trim().split('\n') : []),
    folders: () => fs.readdirSync(data).filter((name) => name.includes('-admin')).sort(),
  };
};

test('the script says what is lost, asks, stops the backend and puts every file back as it was', async () => {
  const mirror = await createMirror({ leaveOut: ['secrets.json'] });
  const after = mirror.read();
  const asked = mirror.goBack([], 'no\n');
  assert.equal(asked.status, 1);
  assert.match(asked.stdout, /Everything that was changed since then is lost/);
  assert.deepEqual([mirror.read(), mirror.told(), mirror.folders()], [after, [], ['before-admin']]);

  const done = mirror.goBack([], 'yes\n');
  assert.deepEqual([done.status, done.stderr], [0, '']);
  // To the byte, with the same rights, and secrets.json was not there before.
  assert.deepEqual(mirror.read(), mirror.old);
  assert.deepEqual(mirror.told(), ['stop mirror-backend.service']);
  assert.match(mirror.folders().join(), /^before-admin-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/);
  assert.deepEqual(fs.readdirSync(mirror.data).filter((name) => name.endsWith('.before')), []);

  const again = mirror.goBack();
  assert.equal(again.status, 1);
  assert.match(again.stderr, /There are no settings from before/);
  assert.deepEqual(mirror.read(), mirror.old);
});

test('the script changes nothing while a backend still runs, or when it does not find the settings', async () => {
  const mirror = await createMirror();
  const after = mirror.read();
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const running = mirror.goBack(['--yes'], '', { PORT: `${server.address().port}` });
  server.close();
  assert.equal(running.status, 1);
  assert.match(running.stderr, /A backend still runs here on port \d+/);

  // config.json lies somewhere else, and nobody has said so.
  const elsewhere = path.join(mirror.dir, 'nowhere/config.json');
  const lost = mirror.goBack(['--yes'], '', { MIRRORIAL_CONFIG_PATH: elsewhere });
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /There is no .*nowhere\/config\.json/);
  assert.deepEqual([mirror.read(), mirror.folders()], [after, ['before-admin']]);
});

test('a way back that is cut off at any file can be ended, or the new version starts as after the update', async () => {
  for (let files = 1; files <= 5; files += 1) {
    const mirror = await createMirror();
    const after = mirror.read();
    // `mv` stops working after some files.
    const left = path.join(mirror.dir, 'left');
    fs.writeFileSync(left, `${files}`);
    fs.writeFileSync(path.join(mirror.bin, 'mv'), `#!/bin/bash\nleft=$(<"${left}")\n((left > 0)) || exit 1\necho $((left - 1)) > "${left}"\nexec /bin/mv "$@"\n`, { mode: 0o755 });
    assert.equal(mirror.goBack().status, 1, `${files} files`);
    assert.deepEqual(mirror.folders(), ['before-admin']);
    fs.rmSync(path.join(mirror.bin, 'mv'));
    if (files % 2) {
      await mirror.start();
      assert.deepEqual(mirror.read(), after, `${files} files`);
    }
    assert.equal(mirror.goBack().status, 0);
    assert.deepEqual(mirror.read(), mirror.old, `${files} files`);
  }
});

const hasOldBackend = spawnSync('git', ['cat-file', '-e', `${OLD_BACKEND}^{commit}`], { cwd: PROJECT }).status === 0;

test('the backend from before starts with the files that are back, shows its card and keeps every key', { skip: hasOldBackend ? false : `needs the commit ${OLD_BACKEND}` }, async () => {
  const mirror = await createMirror();
  assert.equal(mirror.goBack().status, 0);

  const old = path.join(root, 'old');
  fs.mkdirSync(old);
  const code = execFileSync('git', ['archive', OLD_BACKEND, 'backend', 'configs'], { cwd: PROJECT, maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', old], { input: code });
  fs.symlinkSync(path.join(PROJECT, 'backend/node_modules'), path.join(old, 'backend/node_modules'));

  // Its own test server gives it a folder without a network. The files of the mirror go there before anything reads them.
  fs.writeFileSync(path.join(old, 'try.js'), `
    const fs = require('node:fs');
    const { mock } = require('node:test');
    const { startServer } = require('./backend/test/helpers/server');
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T06:00:00Z') }); // the morning of the contract
    (async () => {
      const server = await startServer({ trustLocal: false });
      fs.copyFileSync(${JSON.stringify(mirror.at('config.json'))}, server.dir + '/config.json');
      fs.cpSync(${JSON.stringify(mirror.data)}, server.dir + '/data', { recursive: true });
      await server.restart();
      const ask = async (method, path, body) => (await server.request(method, path, { token: server.token, body })).json;
      const config = await ask('GET', '/api/config');
      const seen = {
        ...(await ask('GET', '/api/display/context')),
        entries: (await ask('GET', '/api/display/calendar/events')).events.length,
        household: await ask('GET', '/api/household'),
        sources: (await ask('GET', '/api/calendar-sources')).sources.map(({ url }) => url),
        // The first save is where the old backend loses the keys when it finds the files of the new one.
        saved: (await ask('POST', '/api/config', config)).success,
        secrets: JSON.parse(server.readFile('data/secrets.json')),
        festive: JSON.parse(server.readFile('config.json')).festive,
      };
      fs.writeFileSync('seen.json', JSON.stringify(seen));
      await server.close();
      process.exit(0);
    })().catch((error) => { console.error(error); process.exit(1); });
  `);
  const run = spawnSync(process.execPath, ['try.js'], { cwd: old, encoding: 'utf8', timeout: 60000 });
  assert.equal(run.status, 0, run.stderr);
  const seen = JSON.parse(fs.readFileSync(path.join(old, 'seen.json'), 'utf8'));
  assert.ok(seen.card.lines.length > 0, JSON.stringify(seen.card));
  const birthdays = contract.household.members.filter(({ birthdate, shareInBrief }) => birthdate && shareInBrief);
  assert.equal(seen.birthdays.length, birthdays.length);
  assert.equal(seen.entries, contract.calendarCache.events.length);
  const ownersIn = ({ members }) => members.map(({ name, calendarIds }) => [name, calendarIds]);
  assert.deepEqual(ownersIn(seen.household), ownersIn(contract.household));
  assert.deepEqual(seen.sources, contract.sources.sources.map(({ url }) => url));
  assert.equal(seen.saved, true);
  assert.deepEqual(seen.secrets, contract.secrets);
  assert.deepEqual(seen.festive, contract.config.festive);
});
