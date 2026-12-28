const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { version: OLD } = require('../package.json');
const { TOKEN } = require('./helpers/server');
const { makeKey, startUpdateServer } = require('./helpers/updateServer');

// One whole update, with what a mirror really has: a package from scripts/release/, its signature from sign.js, the real backends of
// both versions and the real updater. Invented are only systemctl, systemd-run, sudo, npm, and the display, which needs a Raspberry Pi:
// it says that it has drawn. The next version is this one with a higher number.

const ROOT = path.join(__dirname, '..', '..');
const NEW = '9000.0.0'; // higher than any real one

const freePort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});
const eventually = async (what, check, seconds = 60) => {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const found = await check();
    if (found) return found;
    await new Promise((resolve) => { setTimeout(resolve, 50); });
  }
  throw new Error(`Not within ${seconds} seconds: ${what}`);
};
const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};

test('a mirror finds a new version, installs it, and goes back when somebody does not like it', { timeout: 300000 }, async (t) => {
  // sockets have short names, so the folder has one too
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mw-')));
  const at = (...names) => path.join(home, ...names);
  const inApps = (...names) => at('.local/share/mirrorial', ...names);
  const pids = () => fs.readdirSync(at('units')).filter((name) => name.endsWith('.pid')).map((name) => Number(fs.readFileSync(at('units', name), 'utf8')));
  t.after(async () => {
    // Only what the invented systemctl has started. Each is the first of a group of its own.
    pids().filter((pid) => pid > 1).forEach((pid) => { try { process.kill(-pid, 'SIGKILL'); } catch (error) { /* it has ended */ } });
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  });
  const server = await startUpdateServer(t);
  const key = makeKey();
  const port = await freePort();

  // ---- the commands ----
  write(at('bin/npm'), '#!/bin/bash\n[[ $1 == ci ]] && cp -a "$PACKAGES" node_modules\n', 0o755);
  write(at('bin/sudo'), '#!/bin/bash\nif [[ $1 == -n ]]; then shift; fi\nexec "$@"\n', 0o755);
  write(at('bin/display.js'), `// It looks for its configuration and draws, as display_app does.
setTimeout(() => fetch('http://127.0.0.1:' + process.env.PORT + '/api/display/status', {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ${TOKEN}' }, body: '{"width":1080,"height":1920}',
}), 50);
setInterval(() => {}, 1000);
`);
  write(at('bin/systemd-run'), `#!/bin/bash
settings=()
while [[ $1 == --* ]]; do case $1 in --setenv=*) settings+=("\${1#--setenv=}") ;; esac; shift; done
env "\${settings[@]}" setsid "$@" > "$HOME/units/mirror-update-trial.log" 2>&1 < /dev/null &
echo $! > "$HOME/units/mirror-update-trial.pid"
`, 0o755);
  write(at('bin/systemctl'), `#!/bin/bash
command=$1; unit=\${*: -1}
if [[ $command == show ]]; then unit=$2; fi
pid=$HOME/units/$unit.pid
runs() { [[ -f $pid ]] && kill -0 "$(cat "$pid")" 2> /dev/null; }
stop() { if runs; then kill "$(cat "$pid")"; while runs; do sleep 0.02; done; fi; rm -f "$pid"; }
start() {
  if runs; then return; fi
  eval "export $(cat "$HOME/variables")"
  case $unit in
    mirror-backend) set -- "$NODE" "$MIRRORIAL_APPS_DIR/current/backend/index.js" ;;
    mirror-display) set -- "$NODE" "$HOME/bin/display.js" "$MIRRORIAL_APPS_DIR/current/display_app/bundle" ;;
    # It has only what its own unit says, and that is not about this mirror.
    mirror-update) unset MIRRORIAL_CONFIG_PATH MIRRORIAL_DATA_DIR MIRRORIAL_ACCESS_TOKEN; export PORT=1; set -- "$NODE" "$MIRRORIAL_APPS_DIR/updater/backend/updater.js" ;;
  esac
  setsid "$@" >> "$HOME/units/$unit.log" 2>&1 < /dev/null &
  echo $! > "$pid"
}
case $command in
  show)
    if [[ $unit == mirror-backend ]]; then echo "Environment=$(cat "$HOME/variables")"; fi
    if runs; then echo ActiveState=active; else echo ActiveState=inactive; fi; echo NRestarts=0 ;;
  start) start ;;
  stop) stop ;;
  restart) stop; start ;;
esac
`, 0o755);
  fs.mkdirSync(at('units'));
  write(at('variables'), `PORT=${port} MIRRORIAL_CONFIG_PATH=${at('mirror/config.json')} MIRRORIAL_DATA_DIR=${at('.config/mirrorial')} MIRRORIAL_ACCESS_TOKEN=${TOKEN}`); // as systemctl shows them

  // ---- the computer of the developer: this folder as it is now, as one commit ----
  const source = at('source');
  const names = execFileSync('git', ['-C', ROOT, 'ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).trim().split('\n')
    .filter((name) => fs.existsSync(path.join(ROOT, name)) && !/^(display_app|remote_ui)\/.*\/|^backend\/test\//.test(name));
  names.forEach((name) => { fs.mkdirSync(path.dirname(path.join(source, name)), { recursive: true }); fs.copyFileSync(path.join(ROOT, name), path.join(source, name)); });
  // The tests have a server and a key of their own, and no minute of time.
  write(path.join(source, 'backend/src/updates/trust.js'), `module.exports = { SERVER: '${server.url}', KEYS: ['${key.name}'] };\n`);
  const waits = path.join(source, 'backend/src/updates/waits.js');
  const quiet = process.env.MIRRORIAL_TEST_QUIET ?? '1';
  fs.writeFileSync(waits, fs.readFileSync(waits, 'utf8').replace(/quiet: \d+/, `quiet: ${quiet}`));
  const env = {
    PATH: `${at('bin')}:${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, NODE: process.execPath, PACKAGES: path.join(ROOT, 'backend/node_modules'), TZ: process.env.TZ ?? '', MIRRORIAL_APPS_DIR: inApps(), MIRRORIAL_SIGNING_KEY: at('key.pem'), HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1', NO_PROXY: '127.0.0.1',
  };
  const inSource = (command, ...args) => execFileSync(command, args, { cwd: source, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const git = (...args) => inSource('git', '-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args);
  write(at('key.pem'), key.pem, 0o600);

  // ---- the mirror: a clone with the version of now ----
  const makeParts = (folder, label, commit) => {
    write(path.join(folder, 'remote_ui/dist/index.html'), `<!doctype html><title>${label}</title><script src="/assets/a.js"></script>`);
    write(path.join(folder, 'remote_ui/dist/version.json'), JSON.stringify({ commit, arch: process.arch }));
    write(path.join(folder, 'display_app/bundle/app.so'), label);
    write(path.join(folder, 'display_app/bundle/version.json'), JSON.stringify({ commit, arch: process.arch }));
  };
  fs.cpSync(source, at('mirror'), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'backend/node_modules'), at('mirror/backend/node_modules'));
  makeParts(at('mirror'), 'old', null);
  fs.mkdirSync(inApps(), { recursive: true });
  ['current', 'updater'].forEach((name) => fs.symlinkSync(at('mirror'), inApps(name)));

  // ---- the next version is made, signed and put on the server ----
  inSource('bash', 'scripts/release/set_version.sh', NEW);
  for (const [name, text] of [['CHANGELOG.md', '**Snow.** It snows.'], ['CHANGELOG.de.md', '**Schnee.** Es schneit.']]) {
    const file = path.join(source, name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^(# .*)$/m, `$1\n\n## ${NEW} (1 January 2030)\n\n${text}`));
  }
  git('init', '--quiet');
  git('add', '.');
  git('commit', '--quiet', '-m', 'The next version');
  const commit = git('rev-parse', '--short=12', 'HEAD').trim();
  makeParts(at('tree'), 'new', commit);
  fs.mkdirSync(path.join(source, 'dist'));
  execFileSync('tar', ['-C', at('tree'), '-czf', path.join(source, `dist/mirrorial-${commit}-${process.arch}.tar.gz`), 'remote_ui', 'display_app']);
  inSource('bash', 'scripts/release/build_package.sh', process.arch);
  inSource(process.execPath, 'scripts/release/sign.js');
  const packageName = `mirrorial-${NEW}-${process.arch}.tar.gz`;
  assert.match(inSource(process.execPath, 'scripts/release/check.js', 'dist', NEW), new RegExp(`${NEW} ${commit} ${packageName}`));
  const inPackage = execFileSync('tar', ['-tzf', path.join(source, 'dist', packageName)], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(inPackage.every((name) => name.startsWith(`mirrorial-${NEW}/`)));
  for (const name of ['CHANGELOG.de.md', 'LICENSE', 'version.json', 'backend/updater.js', 'backend/node_modules/express/package.json', 'configs/config.json.example', 'scripts/update.sh']) assert.ok(inPackage.includes(`mirrorial-${NEW}/${name}`), name);
  assert.deepEqual(inPackage.filter((name) => /^[^/]+\/(backend\/test|scripts\/test|scripts\/release|\.git)/.test(name)), []);
  server.files['latest.json'] = fs.readFileSync(path.join(source, 'dist/latest.json'));
  server.files[`${NEW}/${packageName}`] = fs.readFileSync(path.join(source, 'dist', packageName));

  // ---- the mirror runs ----
  const systemctl = async (...args) => {
    const child = spawn(at('bin/systemctl'), args, { env, stdio: 'ignore' });
    assert.equal((await once(child, 'exit'))[0], 0);
  };
  const ask = async (route, { method = 'GET', body } = {}) => {
    const answer = await fetch(`http://127.0.0.1:${port}${route}`, { method, body: body && JSON.stringify(body), headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', connection: 'close' } }).catch(() => null);
    return answer && { status: answer.status, text: await answer.text() };
  };
  const read = async (route, options) => { const answer = await ask(route, options); return answer && JSON.parse(answer.text); };
  const log = (name) => fs.readFileSync(at('units', `${name}.log`), 'utf8');
  await systemctl('start', 'mirror-backend');
  await eventually('the first backend answers', () => ask('/api/updates')).catch((error) => { throw new Error(`${error.message}\n${log('mirror-backend')}`); });
  await systemctl('start', 'mirror-display');

  const color = async () => (await read('/api/settings')).sections.mirror.value.theme.accentColor;
  const save = async (accentColor) => {
    const { sections: { mirror: { revision, value } } } = await read('/api/settings');
    return ask('/api/settings', { method: 'PUT', body: { mirror: { revision, value: { ...value, theme: { ...value.theme, accentColor } } } } });
  };
  assert.equal((await save('#123456')).status, 200);

  const offered = await read('/api/updates/ask', { method: 'POST' });
  assert.deepEqual([offered.version, offered.offer?.version, offered.hindrance, offered.before], [OLD, NEW, null, null]);
  assert.deepEqual(offered.offer.news[0], { version: NEW, date: '2030-01-01', de: [{ title: 'Schnee', text: 'Es schneit.' }], en: [{ title: 'Snow', text: 'It snows.' }] });

  // The page asks every two seconds. While the backend is away there is no answer.
  const change = async (route, body) => {
    const started = await ask(route, { method: 'POST', body });
    assert.equal(started.status, 202, started.text);
    const phases = new Set([JSON.parse(started.text).job.phase]);
    let saved = null;
    const last = await eventually('the job is over', async () => {
      const { job } = await read('/api/updates') ?? {};
      if (job) phases.add(job.phase);
      if (job?.phase === 'watching') saved ??= await save('#654321');
      return ['done', 'failed'].includes(job?.phase) && !fs.existsSync(inApps('unfinished')) && read('/api/updates');
    }, 200).catch((error) => { throw new Error(`${error.message}\n${log('mirror-update')}\n${log('mirror-backend')}`); });
    return { last, phases, saved };
  };
  const { last: now, phases, saved } = await change('/api/updates/install', { version: NEW });
  assert.equal(now.job.phase, 'done', log('mirror-update'));
  assert.ok(phases.has('waiting') && phases.has('watching'), [...phases].join());
  assert.deepEqual([now.version, now.offer, now.before, now.news[0].de[0].title], [NEW, null, { version: OLD }, 'Schnee']);
  // The new version runs already, and the settings of before could still come back.
  assert.deepEqual([saved.status, JSON.parse(saved.text).code], [503, 'updating']);
  assert.equal(await color(), '#123456');
  assert.equal((await save('#abcdef')).status, 200);
  // It is the page of the new version, also at an address inside of it.
  assert.match((await ask('/system/updates')).text, /<title>new</);
  const { versions } = await read('/api/state');
  assert.deepEqual([versions.backend, versions.admin, versions.display], [commit, commit, commit]);
  assert.deepEqual([fs.realpathSync(inApps('current')), fs.realpathSync(inApps('updater')), fs.realpathSync(inApps('before'))], [inApps('versions', NEW), inApps('versions', NEW), at('mirror')]);
  assert.deepEqual(fs.readdirSync(inApps()).sort(), ['before', 'current', 'job.json', 'updater', 'versions']);

  const { last: again } = await change('/api/updates/back');
  assert.deepEqual([again.job.kind, again.job.phase, again.version, again.before, again.offer?.version], ['back', 'done', OLD, null, NEW], log('mirror-update'));
  assert.equal(await color(), '#abcdef', 'the settings of now go along');
  assert.deepEqual(fs.readdirSync(inApps('versions')), []);
});
