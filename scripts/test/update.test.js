// scripts/update.sh on an invented mirror: a folder with the scripts, a commit, and commands that only write down that they were
// called. Run it with: node --test scripts/test/
const assert = require('node:assert/strict');
const { execFileSync, spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');

const SCRIPTS = path.join(__dirname, '..');
const ARCH = { arm64: 'arm64', x64: 'x64' }[process.arch];

// Each writes its name and arguments into the file CALLS. What else it does is set by the environment.
const COMMANDS = {
  sudo: '"$@"',
  systemctl: `case $1 in
  cat) if [[ -n \${NO_SERVICES:-} ]]; then exit 1; fi; cat "$HOME/unit" ;;
  show) echo "\${UPDATER_IS:-inactive}" ;;
esac`,
  journalctl: 'echo "a line of the log"',
  sleep: '',
  sync: '',
  flutter: '',
  npm: 'if [[ -n ${NO_NETWORK:-} ]]; then exit 1; fi\nmkdir -p node_modules/new-one && touch node_modules/new-one/index.js && echo "$PWD" > node_modules/.package-lock.json',
  // The last argument is the address. A download copies the file that its path names.
  curl: 'address=${*: -1}\nif [[ $address == http://127.0.0.1:* ]]; then [[ -z ${BACKEND_IS_SILENT:-} ]]; exit; fi\nwhile [[ $1 != --output ]]; do shift; done\ncp "/${address#https://example.org/}" "$2"',
};

let home;
let project;
let commit;

const inProject = (...parts) => path.join(project, ...parts);
const inApps = (...parts) => path.join(home, '.local/share/mirrorial', ...parts);
const linkOf = (name) => (fs.existsSync(inApps(name)) ? fs.realpathSync(inApps(name)) : null);
const lead = (names, folder) => names.forEach((name) => {
  if (linkOf(name)) fs.unlinkSync(inApps(name));
  fs.symlinkSync(folder, inApps(name));
});
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
const read = (...parts) => fs.readFileSync(inProject(...parts), 'utf8').trim();
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { encoding: 'utf8' }).trim();
const calls = () => fs.readFileSync(path.join(home, 'calls'), 'utf8').split('\n').filter((line) => line && !line.startsWith('sudo') && !/^systemctl (cat|show)|^sleep|^sync/.test(line));

const makeArchive = ({ of = commit, arch = ARCH, without = null } = {}) => {
  const tree = fs.mkdtempSync(path.join(home, 'tree-'));
  for (const [part, file] of [['remote_ui/dist', 'index.html'], ['display_app/bundle', 'app.so']]) {
    write(path.join(tree, part, 'version.json'), JSON.stringify({ commit: of, arch }));
    if (file !== without) write(path.join(tree, part, file), `new ${file}`);
  }
  const file = path.join(home, `mirrorial-${of}-${arch}.tar.gz`);
  execFileSync('tar', ['-C', tree, '-czf', file, 'remote_ui', 'display_app']);
  return file;
};
const archiveInItsPlace = () => {
  fs.mkdirSync(inProject('dist'), { recursive: true });
  fs.copyFileSync(makeArchive(), inProject('dist', `mirrorial-${commit}-${ARCH}.tar.gz`));
};

const command = (args = [], env = {}) => [inProject('scripts/update.sh'), args, {
  encoding: 'utf8',
  env: { HOME: home, PATH: `${path.join(home, 'bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`, CALLS: path.join(home, 'calls'), ...env },
}];
const update = (...how) => {
  fs.writeFileSync(path.join(home, 'calls'), '');
  const { status, stdout, stderr } = spawnSync(...command(...how));
  return { status, said: stdout + stderr };
};
const askForNewPackages = () => {
  const later = new Date(Date.now() + 5000);
  fs.utimesSync(inProject('backend/package-lock.json'), later, later);
};

const RESTARTS = ['systemctl restart mirror-backend.service', 'curl --fail --silent --max-time 5 --output /dev/null http://127.0.0.1:3000/', 'systemctl restart mirror-display.service'];
const isNew = () => [read('remote_ui/dist/index.html'), read('display_app/bundle/app.so')].join() === 'new index.html,new app.so';
const isOld = () => [read('remote_ui/dist/index.html'), read('display_app/bundle/app.so')].join() === 'old index.html,old app.so';

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-update-')));
  project = path.join(home, 'my mirror');
  for (const [name, does] of Object.entries(COMMANDS)) {
    write(path.join(home, 'bin', name), `#!/bin/bash\necho "${name} $*" >> "$CALLS"\n${does}\n`);
    fs.chmodSync(path.join(home, 'bin', name), 0o755);
  }
  for (const name of ['update.sh', 'install_archive.sh', 'lib/links.sh']) {
    write(inProject('scripts', name), fs.readFileSync(path.join(SCRIPTS, name)));
    fs.chmodSync(inProject('scripts', name), 0o755);
  }
  write(inProject('backend/src/updates/folders.js'), fs.readFileSync(path.join(SCRIPTS, '../backend/src/updates/folders.js')));
  write(inProject('backend/src/settings/migrate.js'), 'const VERSION = 2;\nconsole.log("asked", process.argv[2]); process.exitCode = process.env.BAD_SETTINGS ? 1 : 0;');
  write(inProject('scripts/register_services.sh'), 'echo "register $*" >> "$CALLS"'); // services.test.js looks at the real one
  write(inProject('backend/index.js'), '');
  write(inProject('backend/package.json'), '{}');
  write(inProject('backend/package-lock.json'), '{}');
  write(inProject('.gitignore'), 'dist/\nnode_modules/\nbundle/\n');
  execFileSync('git', ['init', '--quiet', project]);
  git('add', '.');
  git('commit', '--quiet', '-m', 'A version');
  commit = git('rev-parse', '--short=12', 'HEAD');

  write(path.join(home, 'unit'), `ExecStart="node" "${inApps('current/backend/index.js')}"`);
  fs.mkdirSync(inApps(), { recursive: true });
  lead(['current', 'updater'], project);
  write(inProject('backend/node_modules/.package-lock.json'), 'old packages');
  fs.utimesSync(inProject('backend/package-lock.json'), 1, 1);
  write(inProject('remote_ui/dist/index.html'), 'old index.html');
  write(inProject('remote_ui/dist/old.js'), '');
  write(inProject('display_app/bundle/app.so'), 'old app.so');
  write(inProject('display_app/bundle/version.json'), '{"app_name":"mirrorial_display","version":"1.0.0"}'); // Flutter's own
});

afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

test('without arguments it takes the archive in dist/, and builds nothing', () => {
  archiveInItsPlace();
  const { status, said } = update();
  assert.equal(status, 0, said);
  assert.match(said, /asked --check/);
  assert.ok(isNew());
  assert.ok(!fs.existsSync(inProject('remote_ui/dist/old.js')), 'nothing of the old page is left');
  assert.deepEqual(calls(), RESTARTS, 'the display comes after a backend that answers, and neither npm nor flutter was called');
  assert.deepEqual(fs.readdirSync(inProject('dist')), [`mirrorial-${commit}-${ARCH}.tar.gz`]);
});

test('a second time, also without the archive, it only restarts', () => {
  archiveInItsPlace();
  update();
  fs.rmSync(inProject('dist'), { recursive: true });
  const { status, said } = update();
  assert.equal(status, 0, said);
  assert.ok(isNew());
  assert.deepEqual(calls(), RESTARTS);
});

test('settings that cannot be carried over stop it before anything changes', () => {
  archiveInItsPlace();
  askForNewPackages();
  const { status, said } = update([], { BAD_SETTINGS: '1' });
  assert.equal(status, 1);
  assert.match(said, /Nothing was changed/);
  assert.ok(isOld());
  assert.equal(read('backend/node_modules/.package-lock.json'), 'old packages');
  assert.ok(!calls().some((call) => call.includes('restart')));
});

test('without an archive it says how to get one, and nothing changes', () => {
  const { status, said } = update();
  assert.equal(status, 1);
  assert.match(said, new RegExp(`scripts/build_archive.sh ${ARCH} and copy it to .*/dist/mirrorial-${commit}-${ARCH}.tar.gz`));
  assert.ok(isOld());
  assert.deepEqual(calls(), []);
});

const other = ARCH === 'x64' ? 'arm64' : 'x64';
for (const [what, make, sentence] of [
  ['of another commit', () => makeArchive({ of: '0123456789ab' }), /remote_ui\/dist is of 0123456789ab/],
  ['for another computer', () => makeArchive({ arch: other }), new RegExp(`is of [0-9a-f]+ ${other}, the code here is of`)],
  ['without the display', () => makeArchive({ without: 'app.so' }), /not whole/],
  ['that is cut off', () => { const file = makeArchive(); fs.truncateSync(file, fs.statSync(file).size - 20); return file; }, /broken or not whole/],
  ['that is not there', () => path.join(home, 'nothing.tar.gz'), /There is no file/],
  ['at an address that does not answer', () => 'https://example.org/nothing.tar.gz', /could not be downloaded/],
]) {
  test(`an archive ${what} is refused, and nothing changes`, () => {
    const { status, said } = update([make()]);
    assert.equal(status, 1, said);
    assert.match(said, sentence);
    assert.match(said, /stay as they are/);
    assert.ok(isOld());
    assert.ok(!calls().some((call) => call.includes('restart')));
  });
}

test('an archive from an address, and the .zip that GitHub puts around it', { skip: spawnSync('zip', ['-v']).error && 'zip is missing' }, () => {
  const file = makeArchive();
  const zip = path.join(home, 'artifact.zip');
  execFileSync('zip', ['-jq', zip, file]);
  const { status, said } = update([`https://example.org${zip}`]);
  assert.equal(status, 0, said);
  assert.ok(isNew());
});

test('the package of an update, which has both parts in a folder of its own', () => {
  const whole = path.join(home, 'whole/mirrorial-2.7.0');
  fs.mkdirSync(whole, { recursive: true });
  execFileSync('tar', ['-xzf', makeArchive(), '-C', whole]);
  write(path.join(whole, 'backend/index.js'), 'not wanted here');
  const file = path.join(home, 'package.tar.gz');
  execFileSync('tar', ['-C', path.dirname(whole), '-czf', file, 'mirrorial-2.7.0']);
  const { status, said } = update([`https://example.org${file}`]);
  assert.equal(status, 0, said);
  assert.ok(isNew());
  assert.equal(read('backend/index.js'), '');
});

test('new packages of the backend are fetched beside the old ones, and the settings are checked with them', () => {
  archiveInItsPlace();
  askForNewPackages();
  fs.appendFileSync(inProject('backend/src/settings/migrate.js'), "require('new-one');");

  const failed = update([], { NO_NETWORK: '1' });
  assert.equal(failed.status, 1);
  assert.equal(read('backend/node_modules/.package-lock.json'), 'old packages');
  assert.ok(isOld());

  const { status, said } = update();
  assert.equal(status, 0, said);
  assert.deepEqual(calls(), ['npm ci --omit=dev --no-audit --no-fund', ...RESTARTS]);
  assert.equal(read('backend/node_modules/.package-lock.json'), inProject('dist/new-packages'));
});

// To delete a folder takes seconds on the card of a mirror. Whenever the power goes in that time, the mirror has to start again.
test('a mirror that loses its power while it deletes something has every part whole, and the next try finishes it', () => {
  // The rm with the number CUT empties its folders and ends everything.
  write(path.join(home, 'bin/rm'), `#!/bin/bash
echo x >> "$HOME/deleted"
if [[ $(wc -l < "$HOME/deleted") == "\${CUT:-}" ]]; then
  find "\${@: -1}" -type f -delete 2> /dev/null
  kill -9 -- -$(ps -o pgid= $$ | tr -d ' ')
fi
exec /bin/rm "$@"
`);
  fs.chmodSync(path.join(home, 'bin/rm'), 0o755);
  const packages = () => read('backend/node_modules/.package-lock.json');
  let wasCut = true;
  for (let cut = 1; wasCut; cut += 1) {
    archiveInItsPlace();
    askForNewPackages();
    write(inProject('backend/node_modules/.package-lock.json'), 'old packages');
    fs.utimesSync(inProject('backend/node_modules/.package-lock.json'), 1, 1);
    fs.rmSync(path.join(home, 'deleted'), { force: true });
    const [script, args, options] = command([], { CUT: cut });
    wasCut = spawnSync('setsid', ['--wait', script, ...args], options).status !== 0;
    assert.ok(cut > 3 || wasCut, 'something is deleted, or this test proves nothing');
    assert.match(read('remote_ui/dist/index.html'), /^(old|new) index.html$/, `cut ${cut}`);
    assert.match(read('display_app/bundle/app.so'), /^(old|new) app.so$/, `cut ${cut}`);
    assert.ok(packages(), `cut ${cut}`);
    const { status, said } = update();
    assert.equal(status, 0, said);
    assert.ok(isNew());
    assert.equal(packages(), inProject('dist/new-packages'));
    assert.deepEqual(fs.readdirSync(inProject('dist')), [`mirrorial-${commit}-${ARCH}.tar.gz`]);
  }
});

test('a second update does not start while one is running', async () => {
  archiveInItsPlace();
  askForNewPackages();
  write(path.join(home, 'bin/npm'), '#!/bin/bash\necho started\nread -r\nexit 1\n'); // hangs until somebody presses Enter
  const first = spawn(...command());
  await once(first.stdout, 'data');
  const { status, said } = update();
  first.stdin.end('\n');
  await once(first, 'close');
  assert.equal(status, 1);
  assert.match(said, /running already/);
  assert.ok(isOld());
});

test('a backend that does not answer leaves the display alone and shows the log', () => {
  archiveInItsPlace();
  const { status, said } = update([], { BACKEND_IS_SILENT: '1' });
  assert.equal(status, 1);
  assert.match(said, /does not answer[^]*a line of the log/);
  assert.ok(!calls().includes('systemctl restart mirror-display.service'));
});

test('on a computer without the services it says so', () => {
  archiveInItsPlace();
  const { status, said } = update([], { NO_SERVICES: '1' });
  assert.equal(status, 0, said);
  assert.match(said, /mirror-backend.service is not registered here/);
  assert.deepEqual(calls(), []);
});

// ---- together with the updates from the settings page ----

const takeVersion = (version, { settings = 2 } = {}) => {
  const folder = inApps('versions', version);
  write(path.join(folder, 'backend/index.js'), '');
  write(path.join(folder, 'backend/package.json'), JSON.stringify({ version }));
  write(path.join(folder, 'version.json'), JSON.stringify({ version, settings }));
  lead(['current', 'updater'], folder);
  lead(['before'], project);
  return folder;
};

test('a mirror from before the links gets its services anew, before the restart', () => {
  archiveInItsPlace();
  write(path.join(home, 'unit'), `ExecStart=node ${project}/backend/index.js`);
  ['current', 'updater'].forEach((name) => fs.unlinkSync(inApps(name)));
  const { status, said } = update();
  assert.equal(status, 0, said);
  assert.deepEqual(calls(), ['register --check', 'register --no-restart', ...RESTARTS]);
  assert.deepEqual([linkOf('current'), linkOf('updater')], [project, project]);
});

test('services that somebody has changed by hand stop it before anything changes', () => {
  archiveInItsPlace();
  askForNewPackages();
  write(path.join(home, 'unit'), `ExecStart=node ${project}/backend/index.js`);
  write(inProject('scripts/register_services.sh'), 'echo "register $*" >> "$CALLS"; [[ $1 != --check ]]');
  const { status } = update();
  assert.equal(status, 1);
  assert.deepEqual(calls(), ['register --check']);
  assert.ok(isOld());
  assert.equal(read('backend/node_modules/.package-lock.json'), 'old packages');
});

test('a mirror with a version from the settings page changes to this folder', () => {
  archiveInItsPlace();
  const version = takeVersion('2.4.0');
  const { status, said } = update();
  assert.equal(status, 0, said);
  assert.deepEqual([linkOf('current'), linkOf('updater'), linkOf('before')], [project, project, null]);
  assert.ok(fs.existsSync(version));
});

test('when this folder does not run there, the version from the settings page comes back', () => {
  archiveInItsPlace();
  const version = takeVersion('2.4.0');
  const { status, said } = update([], { BACKEND_IS_SILENT: '1' });
  assert.equal(status, 1);
  assert.match(said, /Back to the version in/);
  assert.deepEqual([linkOf('current'), linkOf('updater'), linkOf('before')], [version, version, project]);
  assert.deepEqual(calls().filter((call) => call.includes('restart')), ['systemctl restart mirror-backend.service', 'systemctl restart mirror-backend.service']);
});

test('a version that keeps the settings in another form does not come back, and it says what to do', () => {
  archiveInItsPlace();
  takeVersion('2.4.0', { settings: 1 });
  const { status, said } = update([], { BACKEND_IS_SILENT: '1' });
  assert.equal(status, 1);
  assert.match(said, /does not go back[^]*form 1, and here they\n.*form 2 by now\. Repair what the log says/);
  assert.equal(linkOf('current'), project);
  assert.deepEqual(calls().filter((call) => call.includes('restart')), ['systemctl restart mirror-backend.service']);
});

test('a button that is pressed on the page while this works comes first', () => {
  archiveInItsPlace();
  const version = takeVersion('2.4.0');
  askForNewPackages();
  fs.appendFileSync(path.join(home, 'bin/npm'), '\necho "{}" > "$HOME/.local/share/mirrorial/wanted.json"\n');
  const { status, said } = update();
  assert.equal(status, 1);
  assert.match(said, /from the settings page is not finished.*Then run this again/);
  assert.equal(linkOf('current'), version);
  assert.ok(!calls().some((call) => call.includes('restart')));
});

for (const [what, begin, env] of [
  ['is wanted', () => write(inApps('wanted.json'), '{}')],
  ['was cut off', () => write(inApps('unfinished'), '{}')],
  ['is running', () => {}, { UPDATER_IS: 'activating' }],
]) {
  test(`it does not start while an update from the settings page ${what}`, () => {
    archiveInItsPlace();
    begin();
    const { status, said } = update([], env);
    assert.equal(status, 1);
    assert.match(said, /from the settings page is not finished/);
    assert.ok(isOld());
  });
}
