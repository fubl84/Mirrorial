// The files of an old mirror at the first start after the update: what stands on the disk afterwards, also when the power fails in
// between or somebody went back by hand. What each setting becomes is in test/migrate.test.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { carryOver, check } = require('../src/settings/migrate');
const { cases } = require('./helpers/configCases');

const MIGRATE = path.join(__dirname, '../src/settings/migrate.js');
const contract = (name) => structuredClone(require(`./fixtures/contract/${name}.json`));
const FILES = { config: 'config.json', household: 'household.json', sources: 'calendar-sources.json', secrets: 'secrets.json', calendarCache: 'cache/calendar-events.json' };
const now = () => new Date('2026-12-24T09:30:00Z');

let folders = [];
test.afterEach(() => { folders.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })); folders = []; });

// A mirror with these files. config.json lies beside the program, as on a real one.
const createMirror = (files = contract('before')) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-carry-'));
  folders.push(root);
  const dataRoot = path.join(root, 'data');
  const paths = {
    dataRoot, config: path.join(root, 'config.json'), household: path.join(dataRoot, FILES.household), calendarSources: path.join(dataRoot, FILES.sources), secrets: path.join(dataRoot, FILES.secrets), calendarCache: path.join(dataRoot, FILES.calendarCache),
  };
  const at = { config: paths.config, household: paths.household, sources: paths.calendarSources, secrets: paths.secrets, calendarCache: paths.calendarCache };
  fs.mkdirSync(path.join(dataRoot, 'cache'), { recursive: true });
  const write = (name, content) => fs.writeFileSync(at[name], typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  Object.entries(files).forEach(([name, content]) => write(name, content));
  const textsIn = (table) => Object.fromEntries(Object.entries(table).map(([name, file]) => [name, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null]));
  return {
    paths,
    write,
    remove: (name) => fs.rmSync(at[name]),
    start: (options) => carryOver({ paths, now, log: () => {}, ...options }),
    texts: () => textsIn(at),
    contents: () => Object.fromEntries(Object.entries(textsIn(at)).map(([name, text]) => [name, text && JSON.parse(text)])),
    kept: (folder = 'before-admin') => textsIn(Object.fromEntries(Object.entries(FILES).map(([name, file]) => [name, path.join(dataRoot, folder, file)]))),
    folders: () => fs.readdirSync(dataRoot).filter((name) => /-admin/.test(name)).sort(),
  };
};

test('the first start carries everything over and keeps the files from before', async () => {
  const mirror = createMirror();
  const before = mirror.texts();
  const said = [];
  assert.equal(await mirror.start({ log: (line) => said.push(line) }), true);
  assert.deepEqual(mirror.contents(), contract('after'));
  assert.deepEqual(mirror.kept(), before);
  // The folder holds every key of the family.
  assert.equal(fs.statSync(path.join(mirror.paths.dataRoot, 'before-admin')).mode & 0o777, 0o700);
  Object.values(mirror.paths).filter((file) => fs.statSync(file).isFile()).forEach((file) => assert.equal(fs.statSync(file).mode & 0o777, 0o600, file));
  assert.equal(said.length, 1);
  assert.match(said[0], /settings-from-before\.sh/);

  const after = mirror.texts();
  assert.equal(await mirror.start(), false);
  assert.deepEqual([mirror.texts(), mirror.kept(), mirror.folders()], [after, before, ['before-admin']]);
});

test('every old config.json starts, also alone and also when it is odd', async () => {
  for (const [name, config] of Object.entries(cases)) {
    const mirror = createMirror({ config });
    assert.equal(await mirror.start(), true, name);
    const { config: carried, secrets, ...others } = mirror.contents();
    assert.deepEqual([carried.version, secrets.version, others], [2, 2, { household: null, sources: null, calendarCache: null }], name);
  }
});

// A power cut: from the given step on nothing reaches the disk any more, not even what wants to tidy up.
const cutOffAfter = async (steps, run) => {
  const real = { ...fs.promises };
  let left = steps;
  const guard = (name, isStep) => {
    fs.promises[name] = async (...args) => {
      if (left <= 0) throw new Error('no power');
      if (isStep) left -= 1;
      return real[name](...args);
    };
  };
  ['rename', 'rm', 'unlink', 'mkdir', 'open'].forEach((name) => guard(name, name === 'rename'));
  try {
    await run();
    return false;
  } catch (error) {
    assert.match(error.message, /no power/);
    return true;
  } finally {
    Object.assign(fs.promises, real);
  }
};

test('a power cut after any step loses nothing, and the next start ends what was begun', async () => {
  const before = createMirror().texts();
  let steps = 0;
  for (let isCut = true; isCut; steps += 1) {
    const mirror = createMirror();
    isCut = await cutOffAfter(steps, () => mirror.start());
    if (isCut) assert.equal(JSON.parse(mirror.texts().config).version, undefined, `step ${steps}`);
    // At any moment all old files are there, in the folder or in their places.
    assert.deepEqual(mirror.folders().includes('before-admin') ? mirror.kept() : mirror.texts(), before, `step ${steps}`);
    await mirror.start();
    assert.deepEqual([mirror.contents(), mirror.kept(), mirror.folders()], [contract('after'), before, ['before-admin']], `step ${steps}`);
  }
  assert.equal(steps, 12); // five files into the folder, its name, five new files, and once without a cut
});

test('after somebody went back by hand the files of then are carried over, and the first ones stay', async () => {
  const mirror = createMirror();
  const first = mirror.texts();
  await mirror.start();
  // All files back, and then a new name in the old admin.
  Object.entries(first).forEach(([name, text]) => mirror.write(name, text));
  const household = contract('before').household;
  household.members[0].nickname = 'Jojo';
  mirror.write('household', household);
  const second = mirror.texts();

  assert.equal(await mirror.start(), true);
  assert.equal(mirror.contents().household.members[0].nickname, 'Jojo');
  assert.deepEqual(mirror.folders(), ['before-admin', 'before-admin-2026-12-24T09-30-00']);
  assert.deepEqual([mirror.kept(), mirror.kept('before-admin-2026-12-24T09-30-00')], [second, first]);
});

test('a way back that was cut off starts from the files of before, not from a mixture', async () => {
  const mirror = createMirror();
  const before = mirror.texts();
  await mirror.start();
  // Something was entered after the update. Then only config.json came back.
  const { secrets } = mirror.contents();
  secrets.secrets['ai.google'] = { value: 'geheim-neu', address: '', user: '' };
  mirror.write('secrets', secrets);
  mirror.write('config', before.config);

  await mirror.start();
  assert.deepEqual([mirror.contents(), mirror.kept()], [contract('after'), before]);
  assert.match(mirror.kept('after-admin-2026-12-24T09-30-00').secrets, /geheim-neu/);
});

test('a file that cannot be read stops the start with one sentence that shows nothing of it', async () => {
  for (const [name, file] of Object.entries(FILES)) {
    const mirror = createMirror();
    mirror.write(name, '{"token": "geheim-kaputt"');
    const before = mirror.texts();
    if (name === 'calendarCache') {
      // Only a copy of the calendars. They are read again soon.
      assert.equal(await mirror.start(), true);
      assert.deepEqual([mirror.texts().calendarCache, mirror.kept().calendarCache], [before.calendarCache, before.calendarCache]);
    } else {
      await assert.rejects(mirror.start(), (error) => {
        assert.equal(error.message, `The settings could not be carried over and are as before: ${file} is damaged and cannot be read.`);
        return true;
      });
      assert.deepEqual([mirror.texts(), mirror.folders()], [before, []]);
    }
  }
  const odd = createMirror({ ...contract('before'), calendarCache: { calendars: [null, { sourceId: 'calendar_source_1' }], events: [{ sourceId: 7 }, 'x'], sources: 5 } });
  assert.equal(await odd.start(), true);
  await assert.rejects(createMirror({ config: { version: 3 } }).start(), /from a newer Mirrorial \(version 3\)/);
});

test('a file that only says null is an empty one, as before the update', async () => {
  for (const name of ['config', 'household', 'sources', 'secrets']) {
    const [mirror, empty] = ['null', '{}'].map((text) => createMirror({ ...contract('before'), [name]: text }));
    assert.deepEqual([await mirror.start(), await empty.start()], [true, true], name);
    assert.deepEqual(mirror.contents(), empty.contents(), name);
    assert.equal(mirror.kept()[name], 'null', name);
  }
});

test('a file that somebody edited by hand is read as today, and kept to the byte', async () => {
  const mirror = createMirror();
  // The mark that some editors write first, and a name that is no UTF-8.
  const text = JSON.stringify({ ...contract('before').household, home: { label: 'Zuhause', address: 'Grüner Weg 1' } });
  const edited = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'latin1')]);
  fs.writeFileSync(mirror.paths.household, edited);
  assert.equal(await mirror.start(), true);
  assert.match(mirror.contents().household.home.address, /^Gr.ner Weg 1$/);
  assert.deepEqual(fs.readFileSync(path.join(mirror.paths.dataRoot, 'before-admin/household.json')), edited);
});

// `change` may do something else before a file gets its name.
const withRename = async (change, run) => {
  const real = fs.promises.rename;
  fs.promises.rename = async (from, to) => {
    await change(from, to);
    return real(from, to);
  };
  try {
    return await run();
  } finally {
    fs.promises.rename = real;
  }
};

test('two starts at once take nothing away from each other', async () => {
  const mirror = createMirror();
  const before = mirror.texts();
  // The second one begins when the first has copied three files. When it has begun to copy, the first goes on to its end.
  let second;
  let goOn;
  const hasBegun = new Promise((resolve) => { goOn = resolve; });
  const real = fs.promises.open;
  let copies = 0;
  fs.promises.open = async (file, flags, mode) => {
    if (flags === 'w' && file.includes('-admin.part')) {
      copies += 1;
      if (copies === 4) {
        second = mirror.start().catch((error) => error.message);
        await hasBegun;
      } else if (copies === 5) {
        goOn();
        await first;
      }
    }
    return real(file, flags, mode);
  };
  const first = mirror.start().catch((error) => error.message);
  try {
    assert.equal(await first, true);
    assert.match(await second, /could not be carried over/); // it is started again, and then there is nothing left to do
  } finally {
    fs.promises.open = real;
  }
  assert.deepEqual([mirror.contents(), mirror.kept(), mirror.folders()], [contract('after'), before, ['before-admin']]);
  assert.equal(await mirror.start(), false);
});

test('a disk that takes nothing more keeps no half copy of the keys, and the message says where the old files are', async () => {
  const mirror = createMirror();
  const before = mirror.texts();
  const refuse = (isRefused) => (from, to) => { if (isRefused(to)) throw new Error('disk full'); };
  await withRename(refuse((to) => to.includes('.part') && to.endsWith('config.json')), () => assert.rejects(mirror.start(), /are as before: disk full/));
  assert.deepEqual([mirror.texts(), mirror.folders()], [before, []]);

  // From the third new file on nothing can be written, so the first two cannot be put back either.
  let isFull = false;
  await withRename(refuse((to) => { isFull ||= to === mirror.paths.secrets; return isFull; }), () => (
    assert.rejects(mirror.start(), /are as before only in .*before-admin: disk full/)
  ));
  assert.deepEqual(mirror.kept(), before);
  assert.equal(await mirror.start(), true);
  assert.deepEqual([mirror.contents(), mirror.kept()], [contract('after'), before]);
});

test('when the disk refuses a file, all of them are as before', async () => {
  const { secrets, ...others } = contract('before'); // the keys only come out of config.json here
  const mirror = createMirror({ ...others, secrets });
  mirror.remove('secrets');
  const before = mirror.texts();
  await withRename((from, to) => { if (to === mirror.paths.config) throw new Error('disk full'); }, () => assert.rejects(mirror.start(), /are as before: disk full/));
  assert.deepEqual(mirror.texts(), before);
  assert.equal(await mirror.start(), true);
  assert.equal(mirror.contents().secrets.secrets.homeAssistant.value, 'geheim-home-assistant');
});

test('--check says beforehand whether it will work, and changes nothing', async () => {
  const ask = (mirror) => spawnSync(process.execPath, [MIGRATE, '--check'], { encoding: 'utf8', env: { ...process.env, MIRRORIAL_CONFIG_PATH: mirror.paths.config, MIRRORIAL_DATA_DIR: mirror.paths.dataRoot } });
  const mirror = createMirror();
  const before = mirror.texts();
  const good = ask(mirror);
  assert.deepEqual([good.status, good.stdout, good.stderr], [0, 'The settings can be carried over.\n', '']);
  assert.deepEqual([mirror.texts(), mirror.folders()], [before, []]);

  mirror.write('secrets', '{"llm": {"apiKey": "geheim-kaputt"');
  const bad = ask(mirror);
  assert.deepEqual([bad.status, bad.stdout, bad.stderr], [1, '', 'The settings cannot be carried over: secrets.json is damaged and cannot be read.\n']);

  mirror.write('secrets', before.secrets);
  await mirror.start();
  assert.equal(await check({ paths: mirror.paths }), 'The settings are already carried over.');
  mirror.remove('config');
  assert.equal(await check({ paths: mirror.paths }), 'There are no settings yet.');
});

test('the list of lost settings can be made for a copy of real files, without a value in it', () => {
  const mirror = createMirror();
  const list = () => {
    fs.copyFileSync(mirror.paths.config, path.join(mirror.paths.dataRoot, 'config.json'));
    const { status, stdout } = spawnSync(process.execPath, [path.join(__dirname, 'helpers/lostSettings.js'), mirror.paths.dataRoot], { encoding: 'utf8' });
    return [status, stdout];
  };
  assert.deepEqual(list(), [0, 'Every setting is in the new files.\n']);
  const { config, household, secrets } = contract('before');
  household.calendarRoles['gone:https://example.org/geheim-link.ics'] = { role: 'ignore', info: null, work: true };
  mirror.write('household', household);
  config.services.llm.timeoutSeconds = 7;
  config.moduleSettings.calendar.calendarColors['gone:https://example.org/geheim-link.ics'] = '#123456';
  secrets.calendarSources.gone = { password: 'geheim-weg' };
  mirror.write('config', config);
  mirror.write('secrets', secrets);
  assert.deepEqual(list(), [1, `Not in the new files:
config.moduleSettings.own.calendar.calendarColors.gone:<link>
config.services.llm.timeoutSeconds
household.calendarRoles.gone:<link>.role
household.calendarRoles.gone:<link>.work
secrets.calendarSources.gone.password
`]);
});
