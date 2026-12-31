// The archive of the relay: made, signed, checked and offered on GitHub. npm only writes a page, and gh only writes down what it is told.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { KEYS } = require('../../backend/src/updates/trust');

const ROOT = path.join(__dirname, '..', '..');

let home;
let project;
let env;
const inProject = (...parts) => path.join(project, ...parts);
const archive = () => inProject('dist/mirrorial-relay.tar.gz');
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};
const run = (script, args = [], more = {}) => {
  const { status, stdout, stderr } = spawnSync(inProject('scripts/release', script), args, { encoding: 'utf8', env: { ...env, ...more } });
  return { status, said: stdout + stderr };
};
const good = (...args) => {
  const { status, said } = run(...args);
  assert.equal(status, 0, said);
  return said;
};
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { encoding: 'utf8' }).trim();
const commit = () => { git('add', '.'); git('commit', '--quiet', '-m', 'A version'); };
const hash = () => createHash('sha256').update(fs.readFileSync(archive())).digest('hex');

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-relay-release-')));
  project = path.join(home, 'my project');
  for (const part of ['relay', 'scripts/release', 'backend/src/updates', 'backend/src/runtime', 'LICENSE']) {
    fs.cpSync(path.join(ROOT, part), inProject(part), { recursive: true, filter: (from) => !/\/(dist|node_modules)$/.test(from) });
  }
  write(inProject('backend/package.json'), '{"version":"2.7.0"}');
  write(inProject('remote_ui/package.json'), '{}');
  write(inProject('.gitignore'), 'dist/\n');
  write(inProject('CHANGELOG.md'), '# What is new\n\n## 2.7.0 (10 January 2027)\n\n**A server.** It is yours.\n\n## 2.6.0 (31 December 2026)\n\n**Pollen.** Everywhere.\n');
  write(path.join(home, 'bin/npm'), '#!/bin/bash\necho "$*, key: $MIRRORIAL_SIGNING_KEY" >> "$HOME/npm"\nif [[ $* == "run build:phone" ]]; then mkdir -p ../relay/dist; echo "<title>page</title>" > ../relay/dist/index.html; fi\n', 0o755);
  write(path.join(home, 'bin/gh'), '#!/bin/bash\nprintf "%s\\n" "$@" > "$HOME/gh"\n', 0o755);
  env = { HOME: home, PATH: `${path.join(home, 'bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`, MIRRORIAL_SIGNING_KEY: path.join(home, 'key.pem') };
  const key = /'([^']+)'/.exec(good('make_key.js', [env.MIRRORIAL_SIGNING_KEY]))[1];
  for (const file of ['backend/src/updates/trust.js', 'relay/setup.sh']) write(inProject(file), fs.readFileSync(inProject(file), 'utf8').replace(KEYS[0], key), 0o755);
  execFileSync('git', ['init', '--quiet', project]);
  commit();
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

test('the same commit gives the same archive, with the page and without tests', () => {
  assert.match(good('build_relay.sh'), /2\.7\.0 [0-9a-f]{12}/);
  const first = hash();
  fs.utimesSync(inProject('relay/server.js'), 1, 1);
  good('build_relay.sh');
  assert.equal(hash(), first);
  const names = execFileSync('tar', ['-tzf', archive()], { encoding: 'utf8' }).split('\n');
  for (const name of ['setup.sh', 'dist/index.html', 'own/compose.yml', 'version', 'LICENSE']) assert.ok(names.includes(`mirrorial-relay/${name}`), name);
  assert.deepEqual(names.filter((name) => /test|node_modules/.test(name)), []);
});

test('no package of others hears where the key is, or runs a script while it is installed', () => {
  good('build_relay.sh');
  write(inProject('backend/src/settings/migrate.js'), 'module.exports = { VERSION: 2 };');
  for (const file of ['scripts/x', 'configs/x', 'CHANGELOG.de.md', 'backend/test/x', 'backend/scripts/x', 'scripts/test/x']) write(inProject(file), '');
  write(path.join(home, 'bin/npm'), '#!/bin/bash\necho "$*, key: $MIRRORIAL_SIGNING_KEY" >> "$HOME/npm"\nmkdir node_modules\n', 0o755);
  commit();
  const head = git('rev-parse', '--short=12', 'HEAD');
  const built = path.join(home, 'built');
  write(path.join(built, 'remote_ui/dist/version.json'), JSON.stringify({ commit: head }));
  execFileSync('tar', ['-C', built, '-czf', inProject(`dist/mirrorial-${head}-arm64.tar.gz`), 'remote_ui']);
  good('build_package.sh');
  assert.deepEqual(fs.readFileSync(path.join(home, 'npm'), 'utf8').split('\n').filter(Boolean), [
    'ci --ignore-scripts --no-audit --no-fund, key: ', 'run build:phone, key: ', 'ci --omit=dev --ignore-scripts --no-audit --no-fund, key: ',
  ]);
});

test('it is not made of what is in no commit, and not without the key', () => {
  write(inProject('relay/new.js'), '');
  assert.match(run('build_relay.sh').said, /changes without a commit/);
  fs.rmSync(inProject('relay/new.js'));
  assert.match(run('build_relay.sh', [], { MIRRORIAL_SIGNING_KEY: '' }).said, /MIRRORIAL_SIGNING_KEY/);
  assert.equal(fs.existsSync(archive()), false);
});

test('the check finds a wrong key, a changed byte, and a setup.sh that would not take the next version', () => {
  good('build_relay.sh');
  const check = () => run('relay_archive.js', ['check', archive()]);
  assert.equal(check().status, 0);
  fs.appendFileSync(archive(), 'x');
  assert.match(check().said, /not signed/);

  write(inProject('relay/setup.sh'), fs.readFileSync(inProject('relay/setup.sh'), 'utf8').replace(/^KEYS=.*$/m, `KEYS=(${KEYS[0]})`));
  commit();
  const { status, said } = run('build_relay.sh');
  assert.equal(status, 1);
  assert.match(said, /KEYS in relay\/setup\.sh/);
});

test('a release on GitHub needs the tag and the archive of it, and is made only with --really', () => {
  assert.match(run('github.sh').said, /is missing/);
  good('build_relay.sh');
  assert.match(run('github.sh').said, /tag v2\.7\.0 is not there or of another commit/);
  git('tag', 'v2.7.0');
  assert.match(good('github.sh'), /Nothing was done.*gh release create v2\.7\.0/s);
  assert.equal(fs.existsSync(path.join(home, 'gh')), false);
  assert.match(run('github.sh', ['--realy']).said, /only --really/);
  good('github.sh', ['--really']);
  const told = fs.readFileSync(path.join(home, 'gh'), 'utf8').trim().split('\n');
  assert.deepEqual(told.slice(0, 5), ['release', 'create', 'v2.7.0', archive(), `${archive()}.sig`]);
  assert.ok(told.includes('--verify-tag') && told.includes('--latest'));
  assert.equal(fs.readFileSync(inProject('dist/release-notes.md'), 'utf8').trim(), '**A server.** It is yours.');
  git('commit', '--quiet', '--allow-empty', '-m', 'Later');
  git('tag', '--force', 'v2.7.0');
  assert.match(run('github.sh').said, /tag v2\.7\.0 is not there or of another commit/);
});
