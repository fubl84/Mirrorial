// Making a key, signing a release and publishing it, with small invented packages. rsync and curl only copy inside a folder.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { nameOfKey, readLatest } = require('../../backend/src/updates/latest');

const ROOT = path.join(__dirname, '..', '..');

let home;
let project;
let commit;
let env;

const inProject = (...parts) => path.join(project, ...parts);
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};
const run = (script, args = [], more = {}) => {
  const { status, stdout, stderr } = spawnSync(inProject('scripts/release', script), args, { encoding: 'utf8', env: { ...env, ...more } });
  return { status, said: stdout + stderr };
};
const makePackage = ({ version = '2.4.0', arch = 'arm64', says = {} } = {}) => {
  const top = path.join(fs.mkdtempSync(path.join(home, 'tree-')), `mirrorial-${version}`);
  write(path.join(top, 'version.json'), JSON.stringify({ version, commit, arch, settings: 2, ...says }));
  const file = inProject('dist', `mirrorial-${version}-${arch}.tar.gz`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execFileSync('tar', ['-C', path.dirname(top), '-czf', file, path.basename(top)]);
  return file;
};
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { encoding: 'utf8' }).trim();
const makeKey = () => {
  const { status, said } = run('make_key.js', [path.join(home, 'key.pem')]);
  assert.equal(status, 0, said);
  return /'([^']+)'/.exec(said)[1];
};
const trust = (...keys) => write(inProject('backend/src/updates/trust.js'), `module.exports = { SERVER: 'https://updates.example/', KEYS: ${JSON.stringify(keys)} };`);
const makeRelease = () => {
  const key = makeKey();
  trust(key);
  makePackage();
  makePackage({ arch: 'x64' });
  git('tag', 'v2.4.0');
  const { status, said } = run('sign.js');
  assert.equal(status, 0, said);
  return key;
};
const onServer = (name) => path.join(home, 'web', name);

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-release-')));
  project = path.join(home, 'my project');
  for (const file of ['backend/src/updates/latest.js', 'backend/src/updates/errors.js', 'backend/src/updates/news.js', 'backend/src/runtime/jsonStore.js', 'backend/src/runtime/atomicWrite.js',
    ...fs.readdirSync(path.join(ROOT, 'scripts/release')).map((name) => `scripts/release/${name}`)]) {
    fs.mkdirSync(path.dirname(inProject(file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), inProject(file));
  }
  write(inProject('backend/package.json'), '{"version":"2.4.0"}');
  write(inProject('CHANGELOG.md'), '# What is new\n\n## 2.4.0 (10 January 2027)\n\n**Snow.** It snows.\n\n## 2.3.0 (30 December 2026)\n\n**Updates.** They come.\n');
  write(inProject('CHANGELOG.de.md'), '# Was ist neu\n\n## 2.4.0 (10 January 2027)\n\n**Schnee.** Es schneit.\n\n## 2.3.0 (30 December 2026)\n\n**Updates.** Es gibt sie.\n');
  trust();
  execFileSync('git', ['init', '--quiet', project]);
  git('add', '.');
  git('commit', '--quiet', '-m', 'A version');
  commit = git('rev-parse', '--short=12', 'HEAD');
  // The server is the folder web. curl gives what lies in it, and rsync writes down what came, one name a line.
  write(path.join(home, 'bin/rsync'), `#!/bin/bash
target=\${*: -1}
mkdir -p "\${target#web@example:}"
for each in "$@"; do
  if [[ -e $each ]]; then cp -r "$each" "\${target#web@example:}"; find "$each" -type f -printf '%f\\n' | sort >> "$HOME/uploads"; fi
done
`, 0o755);
  write(path.join(home, 'bin/curl'), `#!/bin/bash
while [[ $1 != --output ]]; do shift; done
mkdir -p "$(dirname "$2")"
cp "$HOME/web/\${3#https://updates.example/}" "$2"
`, 0o755);
  env = {
    HOME: home, PATH: `${path.join(home, 'bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`, MIRRORIAL_SIGNING_KEY: path.join(home, 'key.pem'), MIRRORIAL_UPDATES_TARGET: `web@example:${path.join(home, 'web')}`,
  };
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

test('the key is for nobody else, only its public part is shown, and it is made once', () => {
  const file = path.join(home, 'key.pem');
  const { status, said } = run('make_key.js', [file]);
  assert.equal(status, 0, said);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const secret = fs.readFileSync(file, 'utf8');
  assert.match(secret, /PRIVATE KEY/);
  assert.ok(!said.includes(secret.split('\n')[1]));
  const again = run('make_key.js', [file]);
  assert.deepEqual([again.status, fs.readFileSync(file, 'utf8')], [1, secret]);
  assert.match(again.said, /There is a file already/);
});

test('a key is not made inside the project, from where it could get to GitHub', () => {
  const { status, said } = run('make_key.js', [inProject('key.pem')]);
  assert.equal(status, 1);
  assert.match(said, /Not inside the project/);
  assert.ok(!fs.existsSync(inProject('key.pem')));
});

test('no package is built without a key in the commit, because a mirror with it would never take another update', () => {
  const buildsIt = () => run('build_package.sh', ['arm64']).said.includes('the build has begun');
  write(inProject('scripts/build_archive.sh'), '#!/bin/bash\necho "the build has begun"\nexit 1\n', 0o755);
  const { status, said } = run('build_package.sh', ['arm64']);
  assert.equal(status, 1);
  assert.match(said, /KEYS in backend\/src\/updates\/trust\.js is empty.*make_key\.js.*commit/);
  assert.equal(buildsIt(), false);
  trust(makeKey());
  assert.equal(buildsIt(), false, 'the package is made of the commit');
  git('commit', '--quiet', '--all', '-m', 'A key');
  assert.equal(buildsIt(), true);
});

test('what is signed can be read with the public key, and says what a mirror has to know', () => {
  const key = makeRelease();
  const latest = readLatest(fs.readFileSync(inProject('dist/latest.json'), 'utf8'), [key]);
  assert.deepEqual([latest.version, latest.settings, Object.keys(latest.packages)], ['2.4.0', 2, ['arm64', 'x64']]);
  assert.equal(latest.packages.arm64.size, fs.statSync(inProject('dist/mirrorial-2.4.0-arm64.tar.gz')).size);
  assert.deepEqual(latest.news, [
    { version: '2.4.0', date: '2027-01-10', de: [{ title: 'Schnee', text: 'Es schneit.' }], en: [{ title: 'Snow', text: 'It snows.' }] },
    { version: '2.3.0', date: '2026-12-30', de: [{ title: 'Updates', text: 'Es gibt sie.' }], en: [{ title: 'Updates', text: 'They come.' }] },
  ]);
  const { signatures } = JSON.parse(fs.readFileSync(inProject('dist/latest.json'), 'utf8'));
  assert.deepEqual(signatures.map((each) => each.key), [nameOfKey(key)]);
});

test('the packages are uploaded first and latest.json last, and all of it is read back', () => {
  makeRelease();
  const { status, said } = run('publish.sh');
  assert.equal(status, 0, said);
  assert.deepEqual(fs.readFileSync(path.join(home, 'uploads'), 'utf8').trim().split('\n'), ['mirrorial-2.4.0-arm64.tar.gz', 'mirrorial-2.4.0-x64.tar.gz', 'latest.json']);
  assert.ok(fs.existsSync(onServer('2.4.0/mirrorial-2.4.0-arm64.tar.gz')) && fs.existsSync(onServer('latest.json')));
  assert.match(said, /2\.4\.0 is out/);
});

test('--dry-run looks at everything and uploads nothing', () => {
  makeRelease();
  const { status, said } = run('publish.sh', ['--dry-run']);
  assert.equal(status, 0, said);
  assert.match(said, /would run: rsync/);
  assert.ok(!fs.existsSync(onServer('')));
});

for (const [what, spoil, sentence] of [
  ['a package that was changed after it was signed', () => fs.appendFileSync(inProject('dist/mirrorial-2.4.0-x64.tar.gz'), 'x'), /x64.tar.gz is not the one that was signed/],
  ['a package that is gone', () => fs.rmSync(inProject('dist/mirrorial-2.4.0-arm64.tar.gz')), /arm64.tar.gz is missing/],
  ['a key that the project does not know', () => trust(generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64')), /no signature of a known key/],
  ['a project without a key', () => trust(), /has no public key/],
  ['another version in the code', () => write(inProject('backend/package.json'), '{"version":"2.5.0"}'), /offers 2.4.0 and not 2.5.0/],
  ['a commit without its tag', () => git('tag', '-d', 'v2.4.0'), /the tag v2.4.0 is not there/],
  ['a package that says that it is something else', () => { makePackage({ says: { arch: 'x64' } }); run('sign.js'); }, /arm64.tar.gz says that it is something else/],
]) {
  test(`nothing is uploaded: ${what}`, () => {
    makeRelease();
    spoil();
    const { status, said } = run('publish.sh');
    assert.equal(status, 1, said);
    assert.match(said, sentence);
    assert.ok(!fs.existsSync(onServer('')));
  });
}

test('a server that still gives the old file is noticed', () => {
  makeRelease();
  fs.appendFileSync(path.join(home, 'bin/curl'), 'if [[ $2 == */latest.json ]]; then echo "{}" > "$2"; fi\n');
  const { status, said } = run('publish.sh');
  assert.equal(status, 1);
  assert.match(said, /still gives another latest.json/);
});
