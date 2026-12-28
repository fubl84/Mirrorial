const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { readState } = require('../src/updates/stateFile');
const { makeKey, signLatest } = require('./helpers/updateServer');
const { startMirror } = require('./helpers/updater/mirror');

// The updater from the button to the end, without a cut. updaterCuts.test.js pulls the plug.

const PROJECT = '2.3.0';

//   -> as it was before the button, except for the job
const assertUnchanged = async (mirror, before, code) => {
  const { job, ...now } = await mirror.state();
  const { job: _, ...was } = before;
  assert.deepEqual([job.phase, job.code], ['failed', code]);
  const { apps, ...rest } = now;
  const { apps: had, ...others } = was;
  assert.deepEqual(rest, others);
  assert.deepEqual(apps.filter((name) => !['download', 'job.json', 'versions'].includes(name)), had.filter((name) => !['download', 'job.json', 'versions'].includes(name)));
};

test('a new version comes, and the one before stays to go back to', async (t) => {
  const mirror = await startMirror(t);
  const project = fs.readdirSync(mirror.at('project'), { recursive: true }).sort();
  mirror.offer({ version: '2.4.0' });
  await mirror.press('update', '2.4.0');
  const now = await mirror.state();
  assert.deepEqual(now.runs, { backend: '2.4.0', display: '2.4.0' });
  assert.deepEqual(now.links, { current: '2.4.0', updater: '2.4.0', before: PROJECT });
  assert.deepEqual([now.job.kind, now.job.from, now.job.to, now.job.phase, now.job.code, now.job.share], ['update', PROJECT, '2.4.0', 'done', null, null]);
  assert.ok(Date.parse(now.job.endedAt) >= Date.parse(now.job.startedAt));
  assert.deepEqual(now.apps, ['before', 'current', 'job.json', 'updater', 'versions']);
  assert.match(now.settings.config, /carried/, 'the new version has carried its settings over');
  assert.deepEqual(fs.readdirSync(mirror.at('project'), { recursive: true }).sort(), project, 'the checkout is not touched');

  // The next one. Only the last two stay, and the checkout is not one of versions/.
  mirror.offer({ version: '2.5.0' });
  await mirror.press('update', '2.5.0');
  mirror.offer({ version: '2.6.0' });
  await mirror.press('update', '2.6.0');
  const later = await mirror.state();
  assert.deepEqual(later.links, { current: '2.6.0', updater: '2.6.0', before: '2.5.0' });
  assert.deepEqual(later.versions, ['2.5.0', '2.6.0']);
  assert.ok(fs.existsSync(mirror.at('project/backend/index.js')));
});

test('the trial has no network, no way to more rights and only a copy of the settings', async (t) => {
  const mirror = await startMirror(t);
  const before = mirror.settingsOf();
  fs.writeFileSync(mirror.at('bin/systemd-run'), `${fs.readFileSync(mirror.at('bin/systemd-run'), 'utf8').replace('#!/bin/bash\n', '#!/bin/bash\nprintf "%s\\n" "$@" > "$UNITS/../trial-arguments"\nstat -c %a "$MIRRORIAL_APPS_DIR/trial" > "$UNITS/../trial-mode"\n')}`);
  mirror.offer({ version: '2.4.0', faults: ['picture'] }); // so that the settings of before come back
  await mirror.press('update', '2.4.0');
  const said = fs.readFileSync(mirror.at('trial-arguments'), 'utf8').split('\n');
  for (const limit of ['PrivateNetwork=yes', 'NoNewPrivileges=yes', 'Nice=10', 'OOMScoreAdjust=1000']) assert.ok(said.includes(`--property=${limit}`), limit);
  assert.ok(said.some((argument) => argument.startsWith('--uid=') && argument !== '--uid=root'));
  const setting = (name) => said.find((argument) => argument.startsWith(`--setenv=${name}=`)).split('=')[2];
  for (const name of ['PORT', 'MIRRORIAL_CONFIG_PATH', 'MIRRORIAL_DATA_DIR', 'MIRRORIAL_APPS_DIR']) assert.ok(setting(name).startsWith(mirror.paths.updateTrial), `${name} of the trial is a copy`);
  assert.ok(!said.join('\n').includes('the-access-token-of-the-mirror'), 'the token of the mirror is in no list of programs');
  assert.equal(fs.readFileSync(mirror.at('trial-mode'), 'utf8').trim(), '700');
  assert.ok(!fs.existsSync(mirror.paths.updateTrial));
  assert.deepEqual(mirror.settingsOf(), before, 'the trial wrote only into its copy');
});

test('what somebody has set for the backend with `systemctl edit` counts for the updater too, and no log has it', async (t) => {
  const mirror = await startMirror(t);
  mirror.setVariables('MIRRORIAL_ACCESS_TOKEN=the-token-of-the-family MIRRORIAL_TRUST_LOCAL=false');
  fs.writeFileSync(mirror.at('bin/systemd-run'), fs.readFileSync(mirror.at('bin/systemd-run'), 'utf8').replace('#!/bin/bash\n', '#!/bin/bash\nprintf "%s\\n" "$@" > "$UNITS/../trial-arguments"\n'));
  mirror.offer({ version: '2.4.0' });
  const { log } = await mirror.press('update', '2.4.0');
  const { runs, job } = await mirror.state();
  assert.deepEqual([runs, job.phase], [{ backend: '2.4.0', display: '2.4.0' }, 'done']);
  const said = fs.readFileSync(mirror.at('trial-arguments'), 'utf8');
  assert.match(said, /^--setenv=MIRRORIAL_TRUST_LOCAL=false$/m);
  assert.ok(!`${said}${log}`.includes('the-token-of-the-family'));
});

test('a mirror whose variables stand in a file, where the updater cannot see them, stays as it is', async (t) => {
  const mirror = await startMirror(t);
  const before = await mirror.state();
  fs.writeFileSync(mirror.at('variables-file'), '/etc/default/mirror (ignore_errors=no)');
  mirror.offer({ version: '2.4.0' });
  await mirror.press('update', '2.4.0');
  await assertUnchanged(mirror, before, 'not_set_up');
  assert.equal(mirror.server.requests.length, 0);
});

test('as soon as a job is over the button can be pressed again, because nothing is left to do', async (t) => {
  const mirror = await startMirror(t);
  mirror.offer({ version: '2.4.0', faults: ['start'] });
  assert.equal((await mirror.press('update', '2.4.0')).steps.at(-1), 'rename job.json', 'it stays as it is');
  mirror.offer({ version: '2.4.0', faults: ['picture'] });
  assert.deepEqual((await mirror.press('update', '2.4.0')).steps.slice(-2), ['rename job.json', 'rm unfinished'], 'it goes back');
  mirror.offer({ version: '2.4.0' });
  assert.deepEqual((await mirror.press('update', '2.4.0')).steps.slice(-2), ['rename job.json', 'rm unfinished'], 'it has the new version');
});

test('settings that could not come back stop the change before the version changes', async (t) => {
  const mirror = await startMirror(t);
  const before = await mirror.state();
  fs.chmodSync(path.dirname(mirror.paths.dataRoot), 0o500);
  mirror.offer({ version: '2.4.0', faults: ['picture'] });
  const { steps } = await mirror.press('update', '2.4.0');
  fs.chmodSync(path.dirname(mirror.paths.dataRoot), 0o700);
  await assertUnchanged(mirror, before, 'failed');
  assert.ok(!steps.includes('rename current'));
  assert.deepEqual(mirror.commands().filter((command) => /(stop|start|restart) mirror-(backend|display)$/.test(command)), ['systemctl stop mirror-backend', 'systemctl start mirror-backend', 'systemctl start mirror-display']);
});

for (const [fault, code, seconds] of [
  ['start', 'trial_failed'],
  ['answer', 'backend_failed', { answer: 0.6 }],
  ['stay', 'backend_failed'],
  ['picture', 'display_failed'],
  ['stayPicture', 'display_failed'],
]) {
  test(`a version with a fault does not stay: ${fault}`, async (t) => {
    const mirror = await startMirror(t);
    const before = await mirror.state();
    mirror.offer({ version: '2.4.0', faults: [fault] });
    await mirror.press('update', '2.4.0', { seconds });
    await assertUnchanged(mirror, before, code);
  });
}

test('a mirror whose display is switched off does not wait for a picture, and it stays off', async (t) => {
  const mirror = await startMirror(t, { isDisplayOn: false });
  mirror.offer({ version: '2.4.0', faults: ['picture'] });
  await mirror.press('update', '2.4.0');
  const { runs, job } = await mirror.state();
  assert.deepEqual([runs, job.phase], [{ backend: '2.4.0', display: null }, 'done']);
});

for (const [what, says, isWanted] of [
  ['has crashed too often', ['failed', 'loaded', 'enabled'], true],
  ['is just between two crashes', ['activating', 'loaded', 'enabled'], true],
  ['was stopped by hand', ['inactive', 'loaded', 'enabled'], false],
  ['has crashed before somebody switched it off', ['failed', 'loaded', 'disabled'], false],
  ['is not registered', ['inactive', 'not-found', ''], false],
]) {
  test(`a display that ${what} ${isWanted ? 'gets the new version, which has to draw' : 'stays as it is'}`, async (t) => {
    const mirror = await startMirror(t, { isDisplayOn: false });
    const [state, file, atStart] = says;
    fs.writeFileSync(mirror.at('mirror-display-says'), `ActiveState=${state}\nLoadState=${file}\nUnitFileState=${atStart}\nNRestarts=7\n`);
    mirror.offer({ version: '2.4.0', faults: ['picture'] });
    await mirror.press('update', '2.4.0');
    assert.deepEqual([(await mirror.state()).job.code, mirror.commands().includes('systemctl restart mirror-display')], isWanted ? ['display_failed', true] : [null, false]);

    if (!isWanted) return;
    fs.rmSync(mirror.at('units/mirror-display'));
    mirror.offer({ version: '2.4.0' });
    await mirror.press('update', '2.4.0');
    assert.deepEqual((await mirror.state()).runs, { backend: '2.4.0', display: '2.4.0' });
  });
}

for (const [what, prepare, code] of [
  ['a signature of somebody else', (mirror) => { const file = JSON.parse(mirror.server.files['latest.json']); mirror.server.files['latest.json'] = signLatest(JSON.parse(file.signed), makeKey().pem); }, 'not_signed'],
  ['another version than the one that somebody has agreed to', (mirror) => mirror.offer({ version: '2.5.0' }), 'no_offer'],
  ['an older version', (mirror) => mirror.offer({ version: '2.2.0' }), 'no_offer', '2.2.0'],
  ['the same version', (mirror) => mirror.offer({ version: '2.3.0' }), 'no_offer', '2.3.0'],
  ['a package for another computer', (mirror) => mirror.offer({ version: '2.4.0', parts: { packages: {} } }), 'no_offer'],
  ['a package that needs a newer Mirrorial', (mirror) => mirror.offer({ version: '2.4.0', parts: { needs: { version: '2.3.1', node: 20 } } }), 'no_offer'],
  ['a package that needs a newer Node.js', (mirror) => mirror.offer({ version: '2.4.0', parts: { needs: { version: '2.0.0', node: 999 } } }), 'no_offer'],
  ['more than the card has room for', (mirror) => mirror.offer({ version: '2.4.0', parts: { packages: { [process.arch]: { size: 2 ** 50, sha256: 'a'.repeat(64) } } } }), 'no_room'],
  ['a package that was changed on the server', (mirror) => { const name = `2.4.0/mirrorial-2.4.0-${process.arch}.tar.gz`; const content = Buffer.from(mirror.server.files[name]); content[content.length >> 1] ^= 1; mirror.server.files[name] = content; }, 'damaged'],
  ['a package that says that it has other settings', (mirror) => mirror.offer({ version: '2.4.0', parts: { settings: 3 } }), 'damaged'],
  ['a package for another computer under the name of this one', (mirror) => mirror.offer({ version: '2.4.0', arch: 'z80' }), 'damaged'],
  ['the page of a hotel in the place of the server', (mirror) => { mirror.server.files['latest.json'] = '<html>Welcome</html>'; }, 'network'],
  ['no server', (mirror) => { mirror.server.answer = (request) => request.socket.destroy(); }, 'network'],
  ['a card that is full while it unpacks', (mirror) => fs.writeFileSync(mirror.at('bin/tar'), '#!/bin/bash\necho "tar: write error: No space left on device" >&2; exit 2\n', { mode: 0o755 }), 'no_room'],
  ['a card that is full while it copies the settings', (mirror) => fs.writeFileSync(mirror.at('bin/cp'), '#!/bin/bash\necho "cp: error writing: No space left on device" >&2; exit 1\n', { mode: 0o755 }), 'no_room'],
  ['no right to start a trial', (mirror) => fs.writeFileSync(mirror.at('bin/sudo'), '#!/bin/bash\necho "sudo: a password is required" >&2; exit 1\n', { mode: 0o755 }), 'failed'],
]) {
  test(`the mirror stays as it is with ${what}`, async (t) => {
    const mirror = await startMirror(t);
    const before = await mirror.state();
    mirror.offer({ version: '2.4.0' });
    prepare(mirror);
    await mirror.press('update', /older/.test(what) ? '2.2.0' : /same/.test(what) ? '2.3.0' : '2.4.0');
    await assertUnchanged(mirror, before, code);
    assert.deepEqual((await mirror.state()).versions, []);
  });
}

test('settings that cannot be kept stop the change before the version changes', async (t) => {
  const mirror = await startMirror(t);
  const before = await mirror.state();
  mirror.offer({ version: '2.4.0' });
  // The copy for the trial works, the one to go back to does not.
  fs.writeFileSync(mirror.at('bin/cp'), '#!/bin/bash\nif [[ $* == *settings-before* ]]; then echo "No space left on device" >&2; exit 1; fi\nexec /usr/bin/cp "$@"\n', { mode: 0o755 });
  await mirror.press('update', '2.4.0');
  await assertUnchanged(mirror, before, 'no_room');
});

test('somebody who does not like the new version goes back, with the settings of now', async (t) => {
  const mirror = await startMirror(t);
  mirror.offer({ version: '2.4.0' });
  await mirror.press('update', '2.4.0');
  assert.deepEqual((await mirror.state()).offered, { version: PROJECT });
  fs.writeFileSync(path.join(mirror.paths.dataRoot, 'household.json'), '{"home":"changed since then"}');
  const settings = mirror.settingsOf();
  await mirror.press('back', PROJECT);
  const now = await mirror.state();
  assert.deepEqual([now.runs.backend, now.links, now.job.phase, now.job.kind], [PROJECT, { current: PROJECT, updater: PROJECT, before: null }, 'done', 'back']);
  assert.deepEqual(now.settings, settings);
  assert.deepEqual([now.offered, now.versions], [null, []]);
  // And it can come again.
  await mirror.press('update', '2.4.0');
  assert.equal((await mirror.state()).runs.backend, '2.4.0');
});

test('there is no way back to a version that cannot read the settings of now', async (t) => {
  const mirror = await startMirror(t);
  mirror.offer({ version: '2.4.0', settings: 3 });
  await mirror.press('update', '2.4.0');
  const before = await mirror.state();
  assert.deepEqual([before.runs.backend, before.offered], ['2.4.0', null]);
  await mirror.press('back', PROJECT);
  await assertUnchanged(mirror, before, 'no_offer');
});

// The page tells people to pull the plug when the mirror is silent for ten minutes, and that it then starts with a version that works.
for (const phase of ['changing', 'watching']) {
  test(`somebody pulls the plug of a mirror that hangs with the new version, and one time is enough: ${phase}`, async (t) => {
    const mirror = await startMirror(t);
    const before = await mirror.state();
    mirror.offer({ version: '2.4.0', faults: phase === 'changing' ? ['answer'] : [] });
    const running = mirror.press('update', '2.4.0', { seconds: { answer: 30, quiet: 30 } });
    const isHanging = async () => (await readState(mirror.paths.updateJob))?.phase === phase && fs.realpathSync(path.join(mirror.paths.apps, 'current')).endsWith('2.4.0');
    while (!await isHanging()) await new Promise((resolve) => { setTimeout(resolve, 10); });
    process.kill(-(await readState(mirror.paths.updateJob)).by.pid, 'SIGKILL');
    assert.ok((await running).isCut);

    await mirror.boot();
    await assertUnchanged(mirror, before, 'cut_off');
    // The display runs already at that time and can be what hangs the mirror, so it goes first.
    assert.deepEqual(mirror.commands().filter((command) => !command.includes('reset-failed')).slice(0, 3), ['systemctl stop mirror-update-trial', 'systemctl stop mirror-display', 'systemctl stop mirror-backend']);
  });
}

test('a wish from before a power cut is not carried out at the next start', async (t) => {
  const mirror = await startMirror(t);
  const before = await mirror.state();
  mirror.offer({ version: '2.4.0' });
  assert.ok((await mirror.press('update', '2.4.0', { at: 1 })).isCut);
  assert.ok(fs.existsSync(mirror.paths.updateWanted));
  mirror.server.requests.length = 0;
  await mirror.boot();
  await assertUnchanged(mirror, before, 'cut_off');
  assert.equal(mirror.server.requests.length, 0);
});

test('what cannot be read in wanted.json or unfinished does nothing', async (t) => {
  const mirror = await startMirror(t);
  const before = await mirror.state();
  for (const name of ['updateWanted', 'updateUnfinished']) {
    for (const content of ['', '{', 'null', '[]', '{"kind":"something","phase":"something"}']) {
      fs.writeFileSync(mirror.paths[name], content);
      await mirror.runUpdater();
      assert.deepEqual(await mirror.state(), before, `${name}: ${content}`);
    }
  }
});
