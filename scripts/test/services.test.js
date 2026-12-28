// scripts/register_services.sh, with a PATH in which there is no real sudo or systemctl: only the invented ones and the few tools of
// ALLOWED. The files of the services are written into a folder of the test.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');

const SCRIPTS = path.join(__dirname, '..');
const ALLOWED = ['bash', 'basename', 'cat', 'cut', 'dirname', 'env', 'id', 'ln', 'mkdir', 'mv', 'readlink', 'sed', 'tee', 'whoami'];
const INVENTED = {
  sudo: '"$@"',
  systemctl: 'if [[ $1 == show ]]; then echo "${ENVIRONMENT_FILES:-}"; else echo "systemctl $*" >> "$HOME/calls"; fi',
  sync: '',
  getent: 'echo "$2:x:1000:1000::$HOME:/bin/bash"',
};

let home;
let project;
const inApps = (...parts) => path.join(home, '.local/share/mirrorial', ...parts);
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};
const calls = () => fs.readFileSync(path.join(home, 'calls'), 'utf8').trim().split('\n');
const unit = (name) => fs.readFileSync(path.join(home, 'units', `mirror-${name}.service`), 'utf8');
const register = (args = [], folder = project, env = {}) => {
  write(path.join(home, 'calls'), '');
  const { status, stdout, stderr } = spawnSync('/bin/bash', [path.join(folder, 'scripts/register_services.sh'), ...args], {
    encoding: 'utf8', env: { HOME: home, PATH: path.join(home, 'bin'), UNITS_OVERRIDE: path.join(home, 'units'), ...env },
  });
  return { status, said: stdout + stderr };
};
const makeProject = (folder) => {
  for (const name of ['register_services.sh', 'lib/links.sh']) write(path.join(folder, 'scripts', name), fs.readFileSync(path.join(SCRIPTS, name)), 0o755);
  write(path.join(folder, 'backend/index.js'), '');
};
const lead = (names, folder) => names.forEach((name) => { fs.unlinkSync(inApps(name)); fs.symlinkSync(folder, inApps(name)); });
const places = () => ['current', 'updater'].map((name) => fs.realpathSync(inApps(name)));

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-services-')));
  project = path.join(home, 'my mirror');
  makeProject(project);
  fs.mkdirSync(path.join(home, 'units'));
  fs.mkdirSync(path.join(home, 'bin'));
  for (const name of ALLOWED) fs.symlinkSync(execFileSync('/bin/bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim(), path.join(home, 'bin', name));
  fs.symlinkSync(process.execPath, path.join(home, 'bin/node'));
  for (const [name, does] of Object.entries(INVENTED)) write(path.join(home, 'bin', name), `#!/bin/bash\n${does}\n`, 0o755);
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

test('a new mirror starts this folder through the link, with its settings beside it', () => {
  const { status, said } = register();
  assert.equal(status, 0, said);
  assert.deepEqual(places(), [project, project]);
  assert.ok(unit('backend').includes(`"${inApps('current/backend/index.js')}"\n`));
  assert.ok(unit('display').includes(`--release "${inApps('current/display_app/bundle')}"\n`));
  assert.ok(unit('display').includes(`WorkingDirectory=${project}\n`));
  assert.ok(unit('update').includes(`"${inApps('updater/backend/updater.js')}"\n`));
  for (const name of ['backend', 'update']) {
    assert.ok(unit(name).includes(`Environment="MIRRORIAL_CONFIG_PATH=${path.join(project, 'config.json')}"\n`), name);
    assert.ok(unit(name).includes(`Environment="MIRRORIAL_APPS_DIR=${inApps()}"\n`), name);
  }
  assert.match(unit('update'), /ConditionPathExists=\|.*\/wanted.json\nConditionPathExists=\|.*\/unfinished\n/);
  assert.deepEqual(calls(), ['systemctl daemon-reload', ...['backend', 'display', 'update'].map((name) => `systemctl enable mirror-${name}.service`), 'systemctl restart mirror-backend.service', 'systemctl restart mirror-display.service']);
});

test('a mirror that has taken an update stays with it when this runs again', () => {
  register();
  const units = ['backend', 'display', 'update'].map(unit);
  const version = inApps('versions/2.4.0');
  write(path.join(version, 'backend/index.js'), '');
  lead(['current', 'updater'], version);
  const { status, said } = register(['--no-restart']);
  assert.equal(status, 0, said);
  assert.deepEqual(places(), [version, version]);
  assert.deepEqual(['backend', 'display', 'update'].map(unit), units);
  assert.ok(!calls().some((call) => call.includes('restart')));
});

test('a link that leads nowhere any more is set to this folder', () => {
  register();
  lead(['current', 'updater'], inApps('versions/2.4.0'));
  register();
  assert.deepEqual(places(), [project, project]);
});

test('it does not take the folder of an update, because the next one deletes it', () => {
  const version = inApps('versions/2.4.0');
  makeProject(version);
  fs.symlinkSync(version, inApps('current'));
  for (const folder of [version, inApps('current')]) {
    const { status, said } = register([], folder);
    assert.equal(status, 1);
    assert.match(said, /version from an update/);
    assert.deepEqual(fs.readdirSync(path.join(home, 'units')), []);
  }
});

// ---- what a person has changed in the files of the services ----

const UNITS = ['backend', 'display', 'update'];
const readUnits = () => fs.readdirSync(path.join(home, 'units'), { recursive: true }).filter((name) => name.endsWith('.service')).sort().map((name) => fs.readFileSync(path.join(home, 'units', name), 'utf8'));
const setUnit = (name, text) => write(path.join(home, 'units', `mirror-${name}.service`), text);
const changeUnit = (name, from, to) => { assert.ok(unit(name).includes(from), from); setUnit(name, unit(name).replace(from, to)); };
// As the versions 2.0 to 2.2 wrote them.
const setOldUnits = (folder) => {
  const own = `Restart=always\nUser=${os.userInfo().username}`;
  const install = '[Install]\nWantedBy=multi-user.target\n';
  setUnit('backend', `[Unit]\nDescription=Mirrorial Backend Service\nAfter=network.target\n\n[Service]\nExecStart=/usr/bin/node ${folder}/backend/index.js\nWorkingDirectory=${folder}/backend\n${own}\nEnvironment=HOME=${home}\nEnvironment=NODE_ENV=production\nEnvironment=PORT=3000\n\n${install}`);
  setUnit('display', `[Unit]\nDescription=Mirrorial Flutter Display\nAfter=mirror-backend.service\n\n[Service]\nExecStart=/opt/flutter-pi/flutter-pi --release ${folder}/display_app/bundle\n${own}\nWorkingDirectory=${folder}\nEnvironment=HOME=${home}\nEnvironment=DISPLAY=:0\n\n${install}`);
};

test('what this script has written itself it writes again, also for another folder and another Node.js', () => {
  setOldUnits('/home/pi/Mirrorial');
  assert.equal(register(['--check']).status, 0);
  const { status, said } = register();
  assert.equal(status, 0, said);
  const now = readUnits();
  assert.equal(now.length, 3);

  UNITS.filter((name) => name !== 'display').forEach((name) => setUnit(name, `${unit(name).replace(/^ExecStart="[^"]*"/m, 'ExecStart="/opt/node-22/bin/node"').replaceAll(project, '/home/pi/another place')}\n# A remark\n`));
  assert.equal(register().status, 0);
  assert.deepEqual(readUnits(), now);
});

test('lines of a person stay: it names them without their values, says where they belong, and goes on when they are there', () => {
  register();
  changeUnit('backend', 'Environment=PORT=3000\n', 'Environment=PORT=8080\nEnvironment="MIRRORIAL_ACCESS_TOKEN=geheim"  \nEnvironment=GOOGLE_CLIENT_SECRET=streng \\\n  geheim==\n');
  changeUnit('display', ' --release ', ' --rotation 90 --release ');
  changeUnit('update', 'Nice=10', 'Nice=5');
  const changed = readUnits();
  const calledBefore = ['--check', '--no-restart'].map((how) => {
    const { status, said } = register([how]);
    assert.equal(status, 1);
    const inFile = (name) => path.join(home, 'units', `mirror-${name}.service`);
    assert.deepEqual(said.split('\n').filter((line) => /, line |systemctl edit/.test(line)).map((line) => line.trim()), [
      `${inFile('backend')}, line 12: Environment=PORT=…`,
      `${inFile('backend')}, line 13: Environment="MIRRORIAL_ACCESS_TOKEN=…`,
      `${inFile('backend')}, line 14: Environment=GOOGLE_CLIENT_SECRET=…`,
      `${inFile('backend')}, line 15: …`,
      'sudo systemctl edit mirror-backend',
      `${inFile('display')}, line 6: ExecStart=…`,
      'sudo systemctl edit mirror-display',
      `${inFile('update')}, line 14: Nice=…`,
      'sudo systemctl edit mirror-update',
    ]);
    assert.ok(!/geheim|streng|8080/.test(said), said);
    return fs.readFileSync(path.join(home, 'calls'), 'utf8');
  });
  assert.deepEqual([calledBefore, readUnits()], [['', ''], changed]);

  // What `systemctl edit` writes.
  const lines = (name, ...numbers) => numbers.map((number) => unit(name).split('\n')[number - 1]).join('\n');
  write(path.join(home, 'units/mirror-backend.service.d/override.conf'), `[Service]\n${lines('backend', 12, 13, 14, 15)}\n`);
  write(path.join(home, 'units/mirror-display.service.d/override.conf'), `[Service]\nExecStart=\n${lines('display', 6)}\n`);
  assert.match(register().said, /systemctl edit mirror-update/);
  write(path.join(home, 'units/mirror-update.service.d/override.conf'), '[Service]\nNice=5\n');
  const { status, said } = register();
  assert.equal(status, 0, said);
  assert.ok(!/geheim/.test(readUnits().join()));
  assert.match(fs.readFileSync(path.join(home, 'units/mirror-backend.service.d/override.conf'), 'utf8'), /geheim/);
});

test('a mirror keeps whole files of its services when this stops in the middle', () => {
  setOldUnits(project);
  const before = readUnits();
  fs.unlinkSync(path.join(home, 'bin/tee'));
  write(path.join(home, 'bin/tee'), '#!/bin/bash\nif [[ $1 == *mirror-update* ]]; then echo half > "$1"; exit 1; fi\ncat > "$1"\n', 0o755);
  assert.equal(register().status, 1);
  assert.deepEqual(readUnits(), before);
  assert.deepEqual(calls(), ['']);
});

test('it says when the page will offer no updates, because the updater cannot see the variables', () => {
  assert.ok(!register().said.includes('EnvironmentFile'));
  assert.match(register([], project, { ENVIRONMENT_FILES: '/etc/default/mirror (ignore_errors=no)' }).said, /no updates.*\n.*systemctl edit mirror-backend/);
});
