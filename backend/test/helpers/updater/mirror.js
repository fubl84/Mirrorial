const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createUpdates } = require('../../../src/updates/http');
const { createJob } = require('../../../src/updates/job');
const {
  describePackage, makeKey, offerOf, signLatest, startUpdateServer,
} = require('../updateServer');

// An invented mirror with small versions, for the updater itself. It runs as a program of its own, and only systemctl, sudo and
// systemd-run are invented: they write down which version was started from the link `current`, and the backend of it answers here.
//
//   const mirror = await startMirror(t);                  -> 2.3.0 runs, from a checkout
//   mirror.offer({ version: '2.4.0', faults: ['picture'] })   -> what the update server has. See FAULTS
//   await mirror.press('update', '2.4.0')                 -> the button and the updater, until it has ended
//   await mirror.boot()                                   -> the power was gone and is back
//   await mirror.runUpdater({ trouble: 'full', at: 30 })  -> the updater alone. All three take a trouble from cut.js and when it comes
//   mirror.logs                                           -> what each run of the updater has said
//   await mirror.state()                                  -> what runs, which links there are, the settings, the job
//   mirror.setVariables('A=1 "B=2 3"')                    -> what systemd gives the backend beside its places, as systemctl shows it

// What can be wrong with a version:
//   answer    its backend has no card           stay          its backend ends again and again
//   picture   its display draws nothing         stayPicture   its display ends again and again
//   start     its backend does not start at all, so the trial finds it
const FAULTS = ['answer', 'stay', 'picture', 'stayPicture', 'start'];

// In a trial it runs as a real program. It writes into its settings, so a trial with the real ones would be seen.
const BACKEND = `const fs = require('fs');
if (fs.existsSync(__dirname + '/../faults/start')) process.exit(1);
setInterval(() => { if (!fs.existsSync(__filename)) process.exit(); }, 200); // the test is over
fs.appendFileSync(process.env.MIRRORIAL_CONFIG_PATH, ' ');
fs.writeFileSync(process.env.MIRRORIAL_DATA_DIR + '/from-the-trial', '');
require('http').createServer((request, response) => {
  if (request.headers.authorization !== 'Bearer ' + process.env.MIRRORIAL_ACCESS_TOKEN) return response.writeHead(401).end();
  return response.end(request.url === '/' ? '<script></script>' : JSON.stringify({ card: { lines: [] } }));
}).listen(process.env.PORT);
`;

const COMMANDS = {
  // The real one is slow on a computer with much to write.
  sync: '',
  sudo: 'shift; echo "$*" >> "$UNITS/../commands"; exec "$@"',
  'systemd-run': `settings=()
while [[ $1 == --* ]]; do case $1 in --setenv=*) settings+=("\${1#--setenv=}") ;; esac; shift; done
env "\${settings[@]}" setsid "$@" > "$UNITS/trial.log" 2>&1 < /dev/null &
echo $! > "$UNITS/trial"`,
  systemctl: `unit=$2; file=$UNITS/$unit
eval "export $(cat "$UNITS/../variables")"
if [[ $unit == mirror-update-trial ]]; then
  pid=$(cat "$UNITS/trial" 2> /dev/null)
  case $1 in
    show) if [[ $pid ]] && kill -0 "$pid" 2> /dev/null; then echo ActiveState=active; else echo ActiveState=inactive; fi; echo NRestarts=0 ;;
    stop) [[ $pid ]] || exit 5; kill "$pid" 2> /dev/null; rm -f "$UNITS/trial" ;;
  esac
  exit 0
fi
start() {
  if [[ -f $file ]]; then return; fi
  folder=$(readlink -f "$MIRRORIAL_APPS_DIR/current")
  echo "$folder" > "$file.new"; mv "$file.new" "$file"
  # The real one makes what is missing.
  if [[ $unit == mirror-backend && ! -e $MIRRORIAL_DATA_DIR ]]; then mkdir -p "$MIRRORIAL_DATA_DIR" 2> /dev/null && echo another-token > "$MIRRORIAL_DATA_DIR/access-token"; fi
  # A new version carries the settings over at its first start.
  if [[ $unit == mirror-backend && -f $folder/carries-over ]] && ! grep -q carried "$MIRRORIAL_CONFIG_PATH"; then
    sed -i --follow-symlinks 's/}$/,"carried":true}/' "$MIRRORIAL_CONFIG_PATH"
    mkdir -p "$MIRRORIAL_DATA_DIR"
    echo '{"version":3}' > "$MIRRORIAL_DATA_DIR/secrets.json"; rm -f "$MIRRORIAL_DATA_DIR/household.json"; echo new > "$MIRRORIAL_DATA_DIR/new-file"
  fi
  if [[ $unit == mirror-display && ! -f $folder/faults/picture ]]; then date +%s%N > "$UNITS/drawn"; fi
}
case $1 in
  show)
    if [[ $unit == mirror-backend ]]; then echo "Environment=$(cat "$UNITS/../variables")"; echo "EnvironmentFiles=$(cat "$UNITS/../variables-file" 2> /dev/null)"; fi
    if [[ ! -f $file ]]; then cat "$UNITS/../$unit-says" 2> /dev/null || printf 'ActiveState=inactive\nLoadState=loaded\nUnitFileState=enabled\nNRestarts=0\n'; exit; fi
    fault=stay; if [[ $unit == mirror-display ]]; then fault=stayPicture; fi
    if [[ -f $(cat "$file")/faults/$fault ]]; then echo x >> "$file.restarts"; fi
    echo ActiveState=active; echo "NRestarts=$(cat "$file.restarts" 2> /dev/null | wc -l)" ;;
  stop) rm -f "$file" "$file.restarts" ;;
  start) start ;;
  restart) rm -f "$file" "$file.restarts"; start ;;
esac
exit 0`,
};

const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, { mode });
};
const makeVersion = (folder, { version, settings = 2, faults = [], isPackage = true, arch = process.arch }) => {
  write(path.join(folder, 'backend/package.json'), JSON.stringify({ version }));
  write(path.join(folder, 'backend/index.js'), BACKEND);
  write(path.join(folder, 'backend/updater.js'), '// a test runs the one of this project');
  write(path.join(folder, 'backend/src/settings/migrate.js'), `const VERSION = ${settings};\n`);
  write(path.join(folder, 'backend/node_modules/express/package.json'), '{}');
  write(path.join(folder, 'remote_ui/dist/index.html'), '<script></script>');
  write(path.join(folder, 'display_app/bundle/app.so'), version);
  faults.forEach((fault) => write(path.join(folder, 'faults', fault), ''));
  if (isPackage) {
    write(path.join(folder, 'version.json'), JSON.stringify({ version, commit: '0123456789ab', arch, settings }));
    write(path.join(folder, 'carries-over'), '');
  }
};

const treeOf = (folder) => Object.fromEntries(fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name)).sort()
  .map((file) => [path.relative(folder, file), `${(fs.statSync(file).mode & 0o777).toString(8)} ${fs.readFileSync(file, 'utf8')}`]));

const SHORT = { download: 60, trial: 20, answer: 5, picture: 0.4, quiet: 0.15, look: 0.02, tries: [0.01, 0.01] };

//   isDisplayOn  whether the mirror has a display
//   areLinks     its settings lie on a stick, and links lead to them
const startMirror = async (t, { isDisplayOn = true, areLinks = false } = {}) => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mu-')));
  const running = new Set();
  t.after(async () => {
    // A test that has failed can leave one behind, which would make the folder again.
    for (const child of running) { process.kill(-child.pid, 'SIGKILL'); await once(child, 'close'); }
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  });
  const at = (...names) => path.join(home, ...names);
  const paths = {
    config: at('project/config.json'), dataRoot: at('settings/mirrorial'), apps: at('apps'), versions: at('apps/versions'), download: at('apps/download'), updateJob: at('apps/job.json'), updateWanted: at('apps/wanted.json'), updateUnfinished: at('apps/unfinished'), updateTrial: at('apps/trial'), settingsBefore: at('apps/settings-before'), updateQuestion: at('question.json'),
  };
  for (const [name, does] of Object.entries(COMMANDS)) write(at('bin', name), `#!/bin/bash\n${does}\n`, 0o755);
  fs.mkdirSync(at('units'));
  makeVersion(at('project'), { version: '2.3.0', isPackage: false });
  write(paths.config, '{"version":2,"system":{}}', 0o600);
  write(path.join(paths.dataRoot, 'secrets.json'), '{"version":2,"secrets":{"ai":"geheim"}}', 0o600);
  write(path.join(paths.dataRoot, 'household.json'), '{"home":{}}', 0o600);
  write(path.join(paths.dataRoot, 'access-token'), 'the-access-token-of-the-mirror\n', 0o600);
  write(path.join(paths.dataRoot, 'history/1.json'), '{}', 0o600);
  fs.chmodSync(paths.dataRoot, 0o750);
  if (areLinks) {
    fs.mkdirSync(at('stick'));
    for (const [place, onStick] of [[paths.config, at('stick/config.json')], [paths.dataRoot, at('stick/mirrorial')]]) {
      fs.renameSync(place, onStick);
      fs.symlinkSync(path.relative(path.dirname(place), onStick), place);
    }
  }
  fs.mkdirSync(paths.apps);
  ['current', 'updater'].forEach((name) => fs.symlinkSync(at('project'), path.join(paths.apps, name)));

  // The backend that runs, whichever it is.
  const unit = (name) => { try { return fs.readFileSync(at('units', name), 'utf8').trim(); } catch (error) { return null; } };
  const readToken = () => /MIRRORIAL_ACCESS_TOKEN=(\S+)/.exec(fs.readFileSync(at('variables'), 'utf8'))?.[1] ?? (fs.existsSync(path.join(paths.dataRoot, 'access-token')) && fs.readFileSync(path.join(paths.dataRoot, 'access-token'), 'utf8').trim());
  const backend = http.createServer((request, response) => {
    const folder = unit('mirror-backend');
    if (!folder) return request.socket.destroy();
    if (request.headers.authorization !== `Bearer ${readToken()}`) return response.writeHead(401).end();
    if (fs.existsSync(path.join(folder, 'faults/answer'))) return response.writeHead(500).end('{}');
    return response.end(JSON.stringify(request.url === '/api/display/status' ? { updatedAt: unit('drawn') } : { card: { lines: [] } }));
  });
  await new Promise((resolve) => { backend.listen(0, '127.0.0.1', resolve); });
  t.after(() => { backend.closeAllConnections(); backend.close(); });
  const places = `PORT=${backend.address().port} MIRRORIAL_CONFIG_PATH=${paths.config} MIRRORIAL_DATA_DIR=${paths.dataRoot}`;
  const setVariables = (more = '') => write(at('variables'), `${places} ${more}`);
  setVariables();

  const server = await startUpdateServer(t);
  const key = makeKey();
  // The unit of the updater says something else than the one of the backend. That must not count.
  const env = {
    ...process.env, PATH: `${at('bin')}:/usr/bin:/bin`, HOME: home, UNITS: at('units'), MIRRORIAL_APPS_DIR: paths.apps, MIRRORIAL_CONFIG_PATH: at('wrong/config.json'), MIRRORIAL_DATA_DIR: at('wrong/data'), MIRRORIAL_ACCESS_TOKEN: 'the-wrong-token', PORT: '1',
  };
  const systemctl = (...args) => execFileSync('systemctl', args, { env });
  const startServices = () => ['mirror-backend', ...(isDisplayOn ? ['mirror-display'] : [])].forEach((name) => systemctl('start', name));
  startServices();

  const offer = ({ version, settings = 2, faults, parts = {}, arch = process.arch, ...odd }) => {
    const top = at('build', `mirrorial-${version}`);
    fs.rmSync(at('build'), { recursive: true, force: true });
    makeVersion(top, { version, settings, faults, arch, ...odd });
    const file = at('build', 'package.tar.gz');
    execFileSync('tar', ['-C', at('build'), '-czf', file, `mirrorial-${version}`]);
    const content = fs.readFileSync(file);
    server.files[`${version}/mirrorial-${version}-${process.arch}.tar.gz`] = content;
    server.files['latest.json'] = signLatest(offerOf({ version, settings, packages: { [process.arch]: describePackage(content) }, ...parts }), key.pem);
  };

  // As the unit: it runs when one of the two files is there, and again after a crash.
  //   trouble, at  see cut.js
  //   -> { isCut, steps, log }
  const runUpdater = async ({ trouble = 'cut', at: troubleAt = 0, seconds = {} } = {}) => {
    fs.rmSync(at('commands'), { force: true });
    const child = spawn(process.execPath, ['--require', path.join(__dirname, 'cut.js'), path.join(__dirname, 'run.js')], {
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...env, TROUBLE: trouble, TROUBLE_AT: `${troubleAt}`, STEPS_INTO: at('steps'), TEST_UPDATER: JSON.stringify({ server: server.url, keys: [key.name], seconds: { ...SHORT, ...seconds } }),
      },
    });
    running.add(child);
    child.on('close', () => running.delete(child));
    let log = '';
    [child.stdout, child.stderr].forEach((stream) => stream.on('data', (chunk) => { log += chunk; }));
    const [code, signal] = await once(child, 'close');
    logs.push(log);
    if (!signal && code !== 0 && !troubleAt) throw new Error(`The updater ended with ${code}:\n${log}`);
    return { isCut: signal === 'SIGKILL', steps: signal ? [] : JSON.parse(fs.readFileSync(at('steps'), 'utf8')), log };
  };
  const logs = [];
  const isWaiting = () => [paths.updateWanted, paths.updateUnfinished].some((file) => fs.existsSync(file));

  const versionIn = (folder) => folder && fs.readFileSync(path.join(folder, 'display_app/bundle/app.so'), 'utf8');
  const behind = (name) => { try { return fs.realpathSync(path.join(paths.apps, name)); } catch (error) { return null; } };

  // Leaves behind what the backend writes. test/httpUpdates.test.js looks at the backend itself.
  const press = async (kind, version, options) => {
    await createJob(paths.updateJob).ask({ kind, from: versionIn(behind('current')), to: version });
    write(paths.updateWanted, JSON.stringify({ kind, version }));
    return runUpdater(options);
  };
  const boot = async (options) => {
    const trial = Number(unit('trial'));
    try { if (trial) process.kill(trial, 'SIGKILL'); } catch (error) { /* it has ended */ }
    fs.rmSync(at('units'), { recursive: true });
    fs.mkdirSync(at('units'));
    // The number of the start is another one then. Here it is the same computer, so the file gets the other number.
    const job = fs.existsSync(paths.updateJob) && JSON.parse(fs.readFileSync(paths.updateJob, 'utf8'));
    if (job) write(paths.updateJob, JSON.stringify({ ...job, by: { ...job.by, boot: 'the one before' } }));
    startServices();
    return isWaiting() ? runUpdater(options) : { isCut: false, steps: [], log: '' };
  };

  const settingsOf = () => ({ areLinks: [paths.config, paths.dataRoot].map((place) => fs.lstatSync(place).isSymbolicLink()), config: fs.readFileSync(paths.config, 'utf8'), data: treeOf(paths.dataRoot), mode: fs.statSync(paths.dataRoot).mode & 0o777 });
  const state = async () => {
    const [current, updater, before] = ['current', 'updater', 'before'].map(behind);
    // As the backend that runs says it.
    const updates = createUpdates({
      paths, server: server.url, keys: [key.name], running: versionIn(current), folder: current, startedAs: path.join(paths.apps, 'current/backend/index.js'), isAllowed: async () => true, seeVariables: async () => ({}),
    });
    const { job, version, before: offered } = await updates.read();
    return {
      runs: { backend: versionIn(unit('mirror-backend')), display: versionIn(unit('mirror-display')) },
      links: { current: versionIn(current), updater: versionIn(updater), before: versionIn(before) },
      isLive: unit('mirror-backend') === current && (!isDisplayOn || unit('mirror-display') === current),
      version,
      offered,
      job,
      settings: settingsOf(),
      apps: fs.readdirSync(paths.apps).sort(),
      versions: fs.existsSync(paths.versions) ? fs.readdirSync(paths.versions).sort() : [],
      beside: [path.dirname(paths.config), path.dirname(paths.dataRoot), ...(areLinks ? [at('stick')] : [])].flatMap((folder) => fs.readdirSync(folder)).filter((name) => /^\.?(config\.json|mirrorial)./.test(name)),
      trial: unit('trial'),
    };
  };
  return {
    at, boot, commands: () => (fs.existsSync(at('commands')) ? fs.readFileSync(at('commands'), 'utf8').trim().split('\n') : []), env, key, offer, paths, isWaiting, logs, press, runUpdater, server, setVariables, settingsOf, state, systemctl, unit,
  };
};

module.exports = { FAULTS, makeVersion, startMirror };
