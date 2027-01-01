// One number for all parts, and an entry about it in both languages.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { readNews } = require('../../backend/src/updates/news');
const { SERVER } = require('../../backend/src/updates/trust');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['backend/package.json', 'backend/package-lock.json', 'remote_ui/package.json', 'remote_ui/package-lock.json', 'display_app/pubspec.yaml', 'README.md'];

const numbersIn = (root) => {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const [backend, backendLock, page, pageLock] = FILES.slice(0, 4).map((file) => JSON.parse(read(file)));
  return [
    backend.version, backendLock.version, backendLock.packages[''].version, page.version, pageLock.version, pageLock.packages[''].version,
    /^version: (.*)\+\d+$/m.exec(read('display_app/pubspec.yaml'))[1], /^Current version: `(.*)`$/m.exec(read('README.md'))[1],
    /^VERSION=(.*)$/m.exec(read('README.md'))[1],
  ];
};

test('all parts carry the same number', () => {
  const [first, ...others] = numbersIn(ROOT);
  assert.match(first, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(others, others.map(() => first));
});

test('the guide in the README takes the package from where the updates are', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(`--archive ${SERVER}$VERSION/mirrorial-$VERSION-arm64.tar.gz\n`));
});

test('what is new in it stands in both languages, and so does every version before', async () => {
  const news = await readNews(ROOT);
  assert.equal(news[0].version, numbersIn(ROOT)[0], 'the first entry is about this version');
  for (const { version, date, de, en } of news) {
    assert.ok(!Number.isNaN(Date.parse(date)), `${version} has a day`);
    assert.ok(en.length > 0 && de.length === en.length, `${version} says the same in both languages`);
    [...de, ...en].forEach(({ title, text }) => assert.ok(title && text && !/\*|`/.test(title + text), `${version}: ${title || text}`));
  }
  for (const name of ['CHANGELOG.md', 'CHANGELOG.de.md']) {
    const headings = fs.readFileSync(path.join(ROOT, name), 'utf8').match(/^## .*$/gm);
    assert.equal(headings.length, news.length, `every heading of ${name} can be read`);
  }
});

test('set_version.sh changes the number in every part and nothing else', (t) => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-version-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const file of [...FILES, 'scripts/release/set_version.sh']) {
    fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(copy, file));
  }
  const [before] = numbersIn(copy);
  const script = path.join(copy, 'scripts/release/set_version.sh');
  assert.equal(spawnSync(script, ['2.4'], { encoding: 'utf8' }).status, 1);
  assert.equal(numbersIn(copy)[0], before);
  execFileSync(script, ['12.34.56']);
  assert.deepEqual(new Set(numbersIn(copy)), new Set(['12.34.56']));
  for (const file of FILES) {
    const [old, now] = [ROOT, copy].map((root) => fs.readFileSync(path.join(root, file), 'utf8'));
    assert.equal(now.replaceAll('12.34.56', before), old, file);
  }
});
