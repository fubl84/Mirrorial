const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { drop, keep, prepareBack, rehearse } = require('../src/updates/settingsCopy');

// The copies of the settings and how they come back, wherever a family keeps them.

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const start = (t) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-copy-')));
  t.after(() => { execFileSync('chmod', ['-R', 'u+rwx', home]); fs.rmSync(home, { recursive: true }); });
  const at = (...names) => path.join(home, ...names);
  const paths = { config: at('project/config.json'), dataRoot: at('settings/mirrorial'), settingsBefore: at('apps/settings-before') };
  write(paths.config, 'config of before');
  write(path.join(paths.dataRoot, 'secrets.json'), 'keys of before');
  write(path.join(paths.dataRoot, 'history/1.json'), 'one');
  fs.mkdirSync(at('apps'));
  return { at, paths };
};
const read = ({ config, dataRoot }) => ({
  config: fs.existsSync(config) ? fs.readFileSync(config, 'utf8') : null,
  data: Object.fromEntries(fs.readdirSync(dataRoot, { recursive: true }).filter((name) => fs.statSync(path.join(dataRoot, name)).isFile()).sort().map((name) => [name, fs.readFileSync(path.join(dataRoot, name), 'utf8')])),
});
const carryOver = ({ config, dataRoot }) => {
  write(config, 'config of the new version');
  write(path.join(dataRoot, 'secrets.json'), 'keys of the new version');
  write(path.join(dataRoot, 'new-file'), 'new');
};
const namesIn = (...folders) => folders.flatMap((folder) => fs.readdirSync(folder)).sort();

test('settings that are links come back to the place the links lead to, and the links stay', async (t) => {
  const { at, paths } = start(t);
  fs.mkdirSync(at('stick'));
  // One leads to another link, one is relative.
  fs.renameSync(paths.config, at('stick/mirror.json'));
  fs.symlinkSync(at('stick/mirror.json'), at('project/again.json'));
  fs.symlinkSync('again.json', paths.config);
  fs.renameSync(paths.dataRoot, at('stick/data'));
  fs.symlinkSync('../stick/data', paths.dataRoot);
  const before = read(paths);

  await keep(paths);
  assert.deepEqual([fs.lstatSync(at('apps/settings-before/data')).isDirectory(), fs.lstatSync(at('apps/settings-before/config.json')).isFile()], [true, true], 'the copies are real ones');
  await rehearse(paths);
  assert.deepEqual(read(paths), before, 'the rehearsal changes nothing');
  carryOver(paths);
  const put = await prepareBack(paths);
  assert.equal(read(paths).config, 'config of the new version', 'nothing is replaced yet');
  await put();
  assert.deepEqual(read(paths), before);

  // The power went between the two renames, so the link leads to nothing.
  carryOver(paths);
  fs.rmSync(at('stick/data.update-old'), { recursive: true });
  fs.renameSync(at('stick/data'), at('stick/data.update-old'));
  await (await prepareBack(paths))();
  assert.deepEqual(read(paths), before);

  await drop(paths);
  assert.deepEqual([fs.readlinkSync(paths.config), fs.readlinkSync(paths.dataRoot)], ['again.json', '../stick/data']);
  assert.deepEqual(namesIn(at('stick'), at('project'), at('settings'), at('apps')), ['again.json', 'config.json', 'data', 'mirror.json', 'mirrorial']);
});

test('folders of the family with similar names are not touched', async (t) => {
  const { at, paths } = start(t);
  const theirs = ['settings/mirrorial.old', 'settings/mirrorial.new', 'settings/mirrorial.update-older', 'project/config.json.new', 'apps/settings-before-the-move'];
  theirs.forEach((name) => write(at(name, 'x'), 'mine'));
  await keep(paths);
  await rehearse(paths);
  await (await prepareBack(paths))();
  await drop(paths);
  assert.deepEqual(theirs.map((name) => fs.readFileSync(at(name, 'x'), 'utf8')), theirs.map(() => 'mine'));
});

test('a mirror without a config.json, or with an empty data folder, gets them back like that', async (t) => {
  const { paths } = start(t);
  fs.rmSync(paths.config);
  fs.rmSync(paths.dataRoot, { recursive: true });
  fs.mkdirSync(paths.dataRoot);
  await keep(paths);
  await rehearse(paths);
  assert.deepEqual(read(paths), { config: null, data: {} });
  carryOver(paths);
  await (await prepareBack(paths))();
  assert.deepEqual(read(paths), { config: null, data: {} });
});

test('without the kept settings the ones of now stay, and the way back can end', async (t) => {
  const { paths } = start(t);
  await keep(paths);
  carryOver(paths);
  const now = read(paths);
  fs.rmSync(paths.settingsBefore, { recursive: true });
  await (await prepareBack(paths))();
  assert.deepEqual(read(paths), now);
});

test('a copy that cannot be deleted is out of the way, and what is new gets its place', async (t) => {
  const { at, paths } = start(t);
  fs.chmodSync(path.join(paths.dataRoot, 'history'), 0o500); // nobody can delete a file in there, also not in a copy
  const before = read(paths);
  for (let count = 0; count < 2; count += 1) {
    await keep(paths);
    await rehearse(paths);
    carryOver(paths);
    await (await prepareBack(paths))();
    await drop(paths);
    assert.deepEqual(read(paths), before);
  }
  execFileSync('chmod', ['-R', 'u+rwx', at()]);
  await drop(paths);
  assert.deepEqual(namesIn(at('settings'), at('project'), at('apps')), ['config.json', 'mirrorial'], 'they go as soon as they can');
});

for (const [what, prevent] of [
  ['nobody can write beside config.json', ({ at }) => fs.chmodSync(at('project'), 0o500)],
  ['nobody can write beside the data folder', ({ at }) => fs.chmodSync(at('settings'), 0o500)],
]) {
  test(`the rehearsal finds that the settings could not come back: ${what}`, { skip: process.getuid() === 0 && 'root can write everywhere' }, async (t) => {
    const mirror = start(t);
    await keep(mirror.paths);
    prevent(mirror);
    const before = read(mirror.paths);
    await assert.rejects(rehearse(mirror.paths));
    await assert.rejects(prepareBack(mirror.paths), 'and the way back says so before anything is stopped');
    assert.deepEqual(read(mirror.paths), before);
  });
}

// Only a computer that lets everybody mount something in a room of their own can try this.
const inOwnRoom = (script, env) => spawnSync('unshare', ['--user', '--map-root-user', '--mount', 'bash', '-ec', script], { env: { ...process.env, ...env }, encoding: 'utf8' });
const hasRoom = inOwnRoom('mount -t tmpfs none /mnt').status === 0;

for (const [what, place] of [['the data folder is a stick of its own', 'dataRoot'], ['config.json is mounted from somewhere else', 'config']]) {
  test(`the rehearsal finds that the settings could not come back: ${what}`, { skip: !hasRoom && 'nothing can be mounted here' }, (t) => {
    const { paths } = start(t);
    const before = read(paths);
    const { status, stdout, stderr } = inOwnRoom('mount --bind "$PLACE" "$PLACE"; exec "$NODE" -e "$SCRIPT"', {
      PLACE: paths[place], NODE: process.execPath, PATHS: JSON.stringify(paths), COPY: require.resolve('../src/updates/settingsCopy'),
      SCRIPT: 'const copy = require(process.env.COPY); const paths = JSON.parse(process.env.PATHS); copy.keep(paths).then(() => copy.rehearse(paths)).then(() => console.log("can go back"), (error) => console.log(error.code)).then(() => copy.drop(paths));',
    });
    assert.deepEqual([status, stdout.trim()], [0, 'EBUSY'], stderr);
    assert.deepEqual(read(paths), before);
    assert.deepEqual(namesIn(path.dirname(paths.config), path.dirname(paths.dataRoot), path.dirname(paths.settingsBefore)), ['config.json', 'mirrorial']);
  });
}
