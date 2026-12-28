// scripts/register_services.sh, with a PATH in which there is no real sudo, systemctl or tee: only the invented ones and the few tools
// of ALLOWED. The files of the services are written into a folder of the test.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');

const SCRIPTS = path.join(__dirname, '..');
const ALLOWED = ['bash', 'basename', 'cat', 'cut', 'dirname', 'env', 'id', 'ln', 'mkdir', 'mv', 'readlink', 'whoami'];
const INVENTED = {
  sudo: '"$@"',
  systemctl: 'echo "systemctl $*" >> "$HOME/calls"',
  tee: 'cat > "$HOME/units/$(basename "$1")"',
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
const register = (args = [], folder = project) => {
  write(path.join(home, 'calls'), '');
  const { status, stdout, stderr } = spawnSync('/bin/bash', [path.join(folder, 'scripts/register_services.sh'), ...args], {
    encoding: 'utf8', env: { HOME: home, PATH: path.join(home, 'bin') },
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
