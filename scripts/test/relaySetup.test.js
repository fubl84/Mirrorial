// relay/setup.sh with fake commands: what it says and what it leaves behind on a server. Its folders lie in a place of the test, and
// docker, curl and the like only pretend. The archives and their signatures are real.
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { generateKeyPairSync, sign } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  afterEach, before, beforeEach, test,
} = require('node:test');
const { KEYS } = require('../../backend/src/updates/trust');
const { signArchive } = require('../release/relay_archive');

const ROOT = path.join(__dirname, '..', '..');
const SETUP = fs.readFileSync(path.join(ROOT, 'relay/setup.sh'), 'utf8');
const NAME = 'notes.example.org';

const makeKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { public: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
const KEY = makeKey();

// What each of them does is steered by files in the folder `world`, and what they are asked for stands in world/calls.
const FAKES = {
  id: 'cat "$WORLD/uid"',
  uname: 'cat "$WORLD/machine"',
  df: 'echo head; cat "$WORLD/free"',
  sleep: 'exec /usr/bin/sleep 0.05',
  getent: 'if [[ $1 == ahostsv4 ]]; then cat "$WORLD/a"; else cat "$WORLD/aaaa" "$WORLD/a"; fi',
  ip: 'if [[ $1 == -4 ]]; then echo "2: eth0 inet $(cat "$WORLD/address")/24 scope global eth0"; fi',
  ss: 'last=${!#}; cat "$WORLD/port${last#*:}" 2>/dev/null; true',
  systemctl: 'echo "systemctl $*" >> "$WORLD/calls"',
  // It leaves out the owner, for which it would need the rights of root.
  install: 'args=(); while (($#)); do case $1 in -o|-g) shift;; *) args+=("$1");; esac; shift; done; exec /usr/bin/install "${args[@]}"',
  'apt-get': 'echo "apt-get $*" >> "$WORLD/calls"; if [[ $* == *" install "* ]]; then touch "$WORLD/docker" "$WORLD/compose"; fi',
  'apt-cache': 'echo "  Candidate: $(cat "$WORLD/offered-$2" 2>/dev/null || echo "(none)")"',
  docker: `
[[ -e $WORLD/docker ]] || { echo "docker: command not found" >&2; exit 127; }
case "$1 $2" in
  "version "*) echo 26.1.5;;
  "compose version") [[ -e $WORLD/compose ]];;
  "compose "*)
    while [[ $1 != --env-file ]]; do shift; done
    folder=$(dirname "$2"); shift 6
    echo "compose $(cat "$folder/relay/version") $*" >> "$WORLD/calls"
    case $1 in
      up) echo "$folder" > "$WORLD/runs"
        if [[ -e $WORLD/gives-certificate ]]; then mkdir -p "$folder/../../certificates/caddy/certificates"; fi
        if [[ -e $folder/relay/spoils ]]; then echo spoiled > "$folder/../../data/relay.sqlite"; fi
        if [[ -e $WORLD/power-fails ]]; then rm "$WORLD/power-fails"; kill -9 $PPID; fi;;
      down) rm "$WORLD/runs";;
      logs) echo "something about the $4";;
    esac;;
  "ps "*) true;;
  "image inspect") while [[ $3 != --format ]]; do echo "$3@sha256:$(cat "$WORLD/images")"; shift; done;;
  "image rm") echo "image rm $3" >> "$WORLD/calls";;
  "cp "*) tar -cf - -C "$WORLD" "\${3##*/}" 2>/dev/null;;
  "inspect "*) [[ $4 == *Args* ]] && cat "$WORLD/args";;
esac`,
  curl: `
while (($#)); do case $1 in --output) to=$2; shift;; --data) data=yes;; http*) url=$1;; esac; shift; done
if [[ $url == https://github.com/* ]]; then echo "curl $url" >> "$WORLD/calls"; cp "$WORLD/release/\${url##*/}" "$to" 2>/dev/null || { echo "curl: (22) 404" >&2; exit 22; }; exit; fi
[[ -e $WORLD/runs ]] || { echo "curl: (7) refused"; exit 7; }
folder=$(cat "$WORLD/runs")
if [[ -e $WORLD/no-certificate && $url == https* ]]; then echo "curl: (35) alert"; exit 35; fi
case $url in
  http:*) echo "https://${NAME}/";;
  */1/hello) if [[ -e $WORLD/busy ]]; then echo '{"error":"too_many"}'; exit; fi; [[ -e $WORLD/silent || -e $WORLD/silent-$(cat "$folder/relay/version") || -e $folder/relay/broken ]] || echo '{"question":"x"}';;
  */1/phones) echo '{"error":"refused"}';;
  *) cp "$folder/relay/dist/index.html" "$to"; printf 200;;
esac`,
};

let home;
let script;
const world = (name) => path.join(home, 'world', name);
const set = (name, text = '') => fs.writeFileSync(world(name), text);
const place = (...parts) => path.join(home, 'opt/mirrorial-notes-server', ...parts);
const calls = () => (fs.existsSync(world('calls')) ? fs.readFileSync(world('calls'), 'utf8') : '');
const settings = () => Object.fromEntries(fs.readFileSync(place('now/settings'), 'utf8').split('\n').filter((line) => /^[A-Z]/.test(line)).map((line) => line.split(/=(.*)/s)));
const isUntouched = () => assert.deepEqual([fs.existsSync(place()), fs.existsSync(path.join(home, 'bin/mirrorial-notes')), calls()], [false, false, '']);

const run = (args, { env = {}, input = script } = {}) => {
  const { status, stdout: said } = spawnSync('bash', ['-c', 'exec bash -s -- "$@" 2>&1', 'bash', ...args], {
    input, encoding: 'utf8', env: { PATH: `${path.join(home, 'fakes')}:${process.env.PATH}`, HOME: home, WORLD: path.join(home, 'world'), ...env },
  });
  return { status, said };
};
const good = (...args) => {
  const { status, said } = run(args);
  assert.equal(status, 0, said);
  return said;
};
const stops = (args, pattern, more) => {
  const { status, said } = run(args, more);
  assert.equal(status, 1, said);
  assert.match(said, pattern);
  return said;
};

// Puts a version on the GitHub of this test.
const release = (version, { files = {}, signer = (archive) => signArchive(archive, KEY.pem) } = {}) => {
  const tree = fs.mkdtempSync(path.join(home, 'tree-'));
  const top = path.join(tree, 'mirrorial-relay');
  fs.cpSync(path.join(ROOT, 'relay/own'), path.join(top, 'own'), { recursive: true });
  for (const [name, text] of Object.entries({ 'setup.sh': script, version: `${version}\n`, 'dist/index.html': `page of ${version}`, ...files })) {
    fs.mkdirSync(path.dirname(path.join(top, name)), { recursive: true });
    fs.writeFileSync(path.join(top, name), text);
  }
  const archive = world('release/mirrorial-relay.tar.gz');
  fs.mkdirSync(path.dirname(archive), { recursive: true });
  execFileSync('tar', ['-C', tree, '-czf', archive, 'mirrorial-relay']);
  signer(archive);
};

let serverNameIn;
before(async () => { ({ serverNameIn } = await import(pathToFileURL(path.join(ROOT, 'remote_ui/src/pages/system/serverName.js')))); });

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-relay-setup-')));
  for (const folder of ['fakes', 'world', 'opt', 'bin', 'units']) fs.mkdirSync(path.join(home, folder));
  for (const [name, text] of Object.entries(FAKES)) fs.writeFileSync(path.join(home, 'fakes', name), `#!/bin/bash\n${text}\n`, { mode: 0o755 });
  script = SETUP;
  for (const [from, to] of [
    ['PLACE=/opt/', `PLACE=${home}/opt/`], ['COMMAND=/usr/local/bin/', `COMMAND=${home}/bin/`], ['UNITS=/etc/systemd/system', `UNITS=${home}/units`], ['LOCK=/run/', `LOCK=${home}/`],
    [/^KEYS=.*$/m, `KEYS=(${KEY.public})`], [/^PATIENCE=\d+/m, 'PATIENCE=1'], [/^FIRST_CERTIFICATE=\d+/m, 'FIRST_CERTIFICATE=1'], [/\/etc\/os-release/g, `${home}/world/os-release`],
  ]) {
    assert.notEqual(script.replace(from, to), script, `${from}`);
    script = script.replace(from, to);
  }
  for (const [name, text] of Object.entries({
    uid: '0', machine: 'x86_64', free: '/dev/x 1 1 9000 1% /', a: '203.0.113.5 STREAM\n', aaaa: '', address: '203.0.113.5', images: 'one', docker: '', compose: '', 'os-release': 'ID=ubuntu\nVERSION_ID="24.04"\n',
  })) set(name, text);
  release('2.7.0');
});
afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

test('the key and the words before a signature are the ones of the project', () => {
  assert.deepEqual(/^KEYS=\((.*)\)$/m.exec(SETUP)[1].split(' '), KEYS);
  release('2.7.0');
  good(NAME);
});

test('a new server gets the notes, and the address stands at the end', () => {
  const said = good(NAME);
  const { NOTES_WORD: word, NOTES_GATE: gate, ...others } = settings();
  assert.match(word, /^[0-9a-f]{32}$/);
  assert.match(gate, /^[0-9a-f]{32}$/);
  assert.notEqual(word, gate);
  assert.ok(said.includes(`\n  https://${NAME}/#${word}\n`), said);
  assert.deepEqual([others.NOTES_NAME, others.NOTES_WAY, others.NOTES_NODE_IMAGE], [NAME, 'caddy', 'node:24-alpine@sha256:one']);
  const modeOf = (...parts) => fs.statSync(place(...parts)).mode & 0o777;
  assert.deepEqual([modeOf('now/settings'), modeOf('data'), modeOf('certificates'), modeOf('now/relay')], [0o600, 0o700, 0o700, 0o755]);
  assert.match(calls(), /systemctl enable --quiet --now mirrorial-notes\.timer/);
  assert.match(good('address'), new RegExp(word));
  assert.match(good('status'), /Works: +yes/);
});

test('the same command again changes nothing, and somebody who has switched the updates off is not asked again', () => {
  good(NAME);
  const [first, before] = [settings(), fs.realpathSync(place('now'))];
  fs.rmSync(world('calls'));
  assert.match(good(NAME), new RegExp(first.NOTES_WORD));
  assert.deepEqual([settings(), fs.realpathSync(place('now'))], [first, before]);
  assert.deepEqual(fs.readdirSync(place('versions')).length, 1);
  assert.doesNotMatch(calls(), /enable/);
});

test('it stops before it changes anything', () => {
  const cases = [
    [{ uid: '1000' }, /sudo/],
    [{ machine: 'riscv64' }, /riscv64.*x86-64 or arm64/],
    [{ free: '/dev/x 1 1 300 1% /' }, /Only 300 MB are free/],
    [{ a: '' }, /does not lead anywhere yet.*type A.*203\.0\.113\.5/],
    [{ a: '203.0.113.99 STREAM\n' }, /leads to 203\.0\.113\.99, and this server is 203\.0\.113\.5/],
    [{ aaaa: `2001:db8::9 ${NAME}\n` }, /type AAAA with the address 2001:db8::9.*delete the AAAA entry/],
    [{ port80: 'LISTEN 0 511 *:80 *:* users:(("nginx",pid=7,fd=6))\n' }, /port 80 by the program nginx\..*README\.md#by-hand/s],
  ];
  for (const [change, pattern] of cases) {
    const old = Object.keys(change).map((name) => [name, fs.existsSync(world(name)) && fs.readFileSync(world(name), 'utf8')]);
    Object.entries(change).forEach(([name, text]) => set(name, text));
    assert.match(stops([NAME], pattern), /Nothing was changed/);
    isUntouched();
    for (const [name, text] of old) if (text === false) fs.rmSync(world(name)); else set(name, text);
  }
  fs.mkdirSync(place());
  stops([NAME], /not from this setup/);
});

test('behind a router it says so and goes on, and who is sure can go on too', () => {
  set('address', '10.0.0.5');
  assert.match(good(NAME), /does not know its public address/);
  set('address', '203.0.113.5');
  set('a', '203.0.113.99 STREAM\n');
  good(NAME, '--skip-name-check');
  stops([NAME, '--something'], /not known here/);
});

test('it takes the same names as the card at the mirror', () => {
  set('a', ''); // so a good name stops at the next step
  const names = [
    'a.bc', 'a.b', 'notes.example.org', 'Notes.Example.ORG', 'https://notes.example.org/', 'a.b-c.xn--p1ai', `${'a'.repeat(63)}.org`, `${'a'.repeat(64)}.org`, `${'a.'.repeat(125)}org`, `${'a.'.repeat(126)}org`, '-a.example.org', 'a-.example.org', 'a..org', '.example.org', 'example.org.',
    '192.0.2.1', '1.2', 'a_b.example.org', 'notes.example.org;reboot', '$(reboot).example.org', 'a.org\nb', 'a b.org', '`reboot`.org', '../x.org', 'user@a.org', 'a.org:8443',
  ];
  for (const name of names) {
    const { said } = run([name]);
    assert.equal(/does not lead anywhere yet/.test(said), serverNameIn(name) !== '', `${name}: ${said}`);
  }
  isUntouched();
  stops(['mirror.local'], /only your own network knows/);
});

test('a download that was cut off does nothing', () => {
  const lines = script.split('\n');
  const ends = [...lines.keys()].filter((index) => index % 9 === 0 && index < lines.length - 1).map((index) => lines.slice(0, index).join('\n'));
  const last = script.lastIndexOf('{ main');
  for (let end = last; end < script.trimEnd().length; end += 1) ends.push(script.slice(0, end));
  for (const input of ends) {
    const { said } = run([NAME], { input });
    assert.doesNotMatch(said, /Looking|STOP|OK/, input.slice(-80));
  }
  isUntouched();
});

test('without Docker it takes the packages of the system, and stops with the lines of Docker where they do not fit', () => {
  fs.rmSync(world('docker'));
  fs.rmSync(world('compose'));
  const { status, said } = (() => {
    set('offered-docker.io', '29.1.3-0ubuntu1');
    set('offered-docker-compose-v2', '2.40.3+ds1-0ubuntu1');
    // A fake that is not there would be the docker of this computer. So `command -v` has to be answered here.
    script = script.replace('has_docker() { command -v docker > /dev/null; }', 'has_docker() { [[ -e $WORLD/docker ]]; }');
    release('2.7.0');
    return run([NAME]);
  })();
  assert.equal(status, 0, said);
  assert.match(said, /from the packages of Ubuntu: docker\.io apparmor docker-compose-v2/);
  assert.match(calls(), /apt-get .*--no-remove .*install .*docker\.io apparmor docker-compose-v2/);

  good('remove', '--yes');
  for (const name of ['docker', 'compose', 'calls', 'offered-docker-compose-v2']) fs.rmSync(world(name));
  set('os-release', 'ID=debian\nVERSION_ID="13"\n');
  set('offered-docker-compose', '2.26.1-4');
  set('offered-docker-cli', '26.1.5');
  assert.match(good(NAME), /from the packages of Debian: docker\.io apparmor docker-cli docker-compose\./);

  good('remove', '--yes');
  for (const name of ['docker', 'compose', 'calls']) fs.rmSync(world(name));
  set('os-release', 'ID=debian\nVERSION_ID="12"\n');
  set('offered-docker-compose', '1.29.2-3');
  assert.match(stops([NAME], /download\.docker\.com\/linux\/debian\/gpg.*docker-compose-plugin/s), /Nothing was changed/);
  assert.doesNotMatch(calls(), / install /);
  assert.equal(fs.existsSync(place()), false);
});

test('what is not signed by the project is never unpacked', () => {
  const other = makeKey();
  const wrong = {
    'another key': (archive) => signArchive(archive, other.pem),
    'a signature for something else': (archive) => fs.writeFileSync(`${archive}.sig`, sign(null, Buffer.concat([Buffer.from('mirrorial-update-v1\n'), fs.readFileSync(archive)]), KEY.pem)),
    'changed afterwards': (archive) => { signArchive(archive, KEY.pem); fs.appendFileSync(archive, 'x'); },
    'nothing in the signature': (archive) => fs.writeFileSync(`${archive}.sig`, ''),
  };
  for (const [what, signer] of Object.entries(wrong)) {
    release('2.7.0', { signer });
    stops([NAME], /signature of the program is wrong/);
    assert.equal(fs.existsSync(place()), false, what);
  }
  fs.rmSync(world('release/mirrorial-relay.tar.gz.sig'));
  stops([NAME], /could not be fetched/);
  release('2.7.0');
  good(NAME);
  release('2.8.0', { signer: wrong['another key'] });
  stops(['update'], /signature/);
  assert.match(good('status'), /Version: +2\.7\.0/);
});

test('the settings for tests count only together with the word for them', () => {
  const other = makeKey();
  release('2.7.0', { signer: (archive) => signArchive(archive, other.pem) });
  const env = { MIRRORIAL_NOTES_TEST_KEY: other.public };
  stops([NAME], /signature/, { env });
  assert.equal(run([NAME], { env: { ...env, MIRRORIAL_NOTES_TEST: 'yes' } }).status, 0);
});

test('an update keeps the word, the data and the name, and an older version is refused', () => {
  good(NAME);
  const first = settings();
  fs.writeFileSync(place('data/relay.sqlite'), 'phones');
  release('2.10.0');
  set('images', 'two');
  assert.match(good('update'), /from version 2\.7\.0 to 2\.10\.0/);
  assert.deepEqual(settings(), { ...first, NOTES_NODE_IMAGE: 'node:24-alpine@sha256:two', NOTES_CADDY_IMAGE: 'caddy:2@sha256:two' });
  assert.equal(fs.readFileSync(place('data/relay.sqlite'), 'utf8'), 'phones');
  assert.equal(fs.readdirSync(place('versions')).length, 1);
  release('2.9.0');
  for (const args of [['update'], ['update', '--by-timer'], [NAME]]) stops(args, /only the older 2\.9\.0 is offered/);
  assert.match(good('status'), /Version: +2\.10\.0/);
});

test('an update that does not work goes back, with the data of before, and the timer does not try it again', () => {
  good(NAME);
  const first = settings();
  fs.writeFileSync(place('data/relay.sqlite'), 'phones');
  release('2.8.0', { files: { broken: '', spoils: '' } });
  stops(['update'], /The relay does not answer.*Going back to 2\.7\.0.*the version of before runs again/s);
  assert.equal(fs.readFileSync(place('data/relay.sqlite'), 'utf8'), 'phones');
  assert.deepEqual(settings(), first);
  assert.match(good('status'), /Version: +2\.7\.0\nWorks: +yes.*did not work here/s);
  assert.deepEqual(fs.readdirSync(place('versions')).length, 1);

  fs.rmSync(world('calls'));
  assert.match(good('update', '--by-timer'), /did not work here before/);
  assert.doesNotMatch(calls(), /compose/);
  release('2.8.1');
  good('update', '--by-timer');
  assert.match(good('status'), /Version: +2\.8\.1/);
});

test('a first start that fails leaves nothing behind', () => {
  release('2.7.0', { files: { broken: '' } });
  stops([NAME], /The relay does not answer/);
  assert.deepEqual([fs.existsSync(place()), fs.existsSync(world('runs')), fs.readdirSync(path.join(home, 'units'))], [false, false, []]);
});

test('without a certificate it explains why and goes on trying', () => {
  set('no-certificate');
  const said = stops([NAME], /1\. The name leads somewhere else.*2\. A firewall is in the way/s);
  assert.doesNotMatch(said, /#[0-9a-f]{32}/);
  assert.ok(fs.existsSync(world('runs')));
  stops(['status'], /Works: +NO\. There is no certificate/);
  fs.rmSync(world('no-certificate'));
  assert.match(good('status'), /Works: +yes/);
  assert.match(good('address'), /#[0-9a-f]{32}/);
});

test('a new word changes nothing else', () => {
  good(NAME);
  const { NOTES_WORD: word, ...others } = settings();
  const said = good('new-word');
  const { NOTES_WORD: next, ...after } = settings();
  assert.notEqual(next, word);
  assert.ok(said.includes(next));
  assert.deepEqual(after, others);
  assert.equal(fs.statSync(place('now/settings')).mode & 0o777, 0o600);
});

test('remove takes only its own things, and only after a yes', () => {
  good(NAME);
  fs.writeFileSync(path.join(home, 'opt/other'), '');
  fs.writeFileSync(path.join(home, 'units/other.service'), '');
  good('remove', '--yes');
  assert.deepEqual(['opt', 'bin', 'units'].map((folder) => fs.readdirSync(path.join(home, folder))), [['other'], [], ['other.service']]);
  assert.match(calls(), /compose 2\.7\.0 down/);
  assert.equal(fs.existsSync(path.join(home, 'mirrorial-notes.lock')), false);
  stops(['status'], /not set up here yet/);
});

test('the settings of a Traefik are read from its command line and from its file, with the names as they are', () => {
  const functions = script.slice(0, script.lastIndexOf('{ main'));
  const read = () => spawnSync('bash', ['-c', `${functions}\nWORK=${home}\nsettings_of_traefik some-id`], { encoding: 'utf8', env: { PATH: `${path.join(home, 'fakes')}:${process.env.PATH}`, WORLD: path.join(home, 'world') } }).stdout.trim().split('\n');
  set('args', 'traefik\n--providers.docker\n--entryPoints.webSecure.address=:443\n');
  assert.deepEqual(read(), ['providers.docker=true', 'entryPoints.webSecure.address=:443']);
  set('traefik.yml', '# mine\nentryPoints:\n  Https:\n    address: ":8443" # inside\n    http:\n      tls: {}\n  web:\n    address: \':80\'\nproviders:\n  docker:\n    network: proxy\n');
  assert.deepEqual(read().filter((line) => !line.endsWith('=')), ['entryPoints.Https.address=:8443', 'entryPoints.Https.http.tls={}', 'entryPoints.web.address=:80', 'providers.docker.network=proxy']);
});

test('after a power failure in the middle of an update the version of before comes back, with its data', () => {
  for (const again of [['recover'], ['update'], [NAME]]) {
    good(NAME);
    const first = settings();
    fs.writeFileSync(place('data/relay.sqlite'), 'phones');
    release('2.8.0', { files: { broken: '', spoils: '' } });
    set('power-fails');
    assert.notEqual(run(['update']).status, 0);
    assert.match(fs.readFileSync(world('runs'), 'utf8'), /2\.8\.0/);
    assert.equal(fs.readFileSync(place('data/relay.sqlite'), 'utf8').trim(), 'spoiled');

    release('2.7.0');
    assert.match(good(...again), /was cut off\. Going back to 2\.7\.0.*runs again/s);
    assert.match(fs.readFileSync(world('runs'), 'utf8'), /2\.7\.0/);
    assert.equal(fs.readFileSync(place('data/relay.sqlite'), 'utf8'), 'phones');
    assert.deepEqual([settings(), fs.readdirSync(place('versions')).length, fs.existsSync(place('changing')), fs.existsSync(place('failed'))], [first, 1, false, false]);
    assert.doesNotMatch(good('recover'), /Going back/);
    good('remove', '--yes');
  }
});

test('it goes on trying to go back until the version of before answers', () => {
  good(NAME);
  release('2.8.0');
  set('power-fails');
  run(['update']);
  set('silent');
  stops(['recover'], /does not answer either/);
  fs.rmSync(world('silent'));
  assert.match(good('recover'), /runs again/);
  assert.match(good('update'), /2\.8\.0 runs/);
});

test('a first setup that was cut off says so, and the same command finishes it', () => {
  set('power-fails');
  run([NAME]);
  stops(['status'], /was cut off here before it was ready\. Run the command of the setup again/);
  assert.match(good(NAME), /#[0-9a-f]{32}/);
  assert.equal(fs.readdirSync(place('versions')).length, 1);
});

test('a full disk stops an update before it touches anything', () => {
  good(NAME);
  release('2.8.0');
  fs.rmSync(world('calls'));
  set('free', '/dev/x 1 1 499 99% /');
  stops(['update'], /Only 499 MB are free/);
  assert.equal(calls(), '');
  assert.match(good('status'), /Version: +2\.7\.0/);
});

const DAY = 24 * 3600;
const age = (name, days) => fs.utimesSync(place(name), Date.now() / 1000 - days * DAY, Date.now() / 1000 - days * DAY);

test('a version that failed gets another chance after four weeks', () => {
  good(NAME);
  release('2.8.0');
  set('silent-2.8.0');
  stops(['update', '--by-timer'], /Going back/);
  fs.rmSync(world('silent-2.8.0'));
  assert.match(good('update', '--by-timer'), /did not work here before/);
  age('failed', 30);
  assert.match(good('update', '--by-timer'), /Version 2\.8\.0 runs/);
});

test('status says when no update could be fetched for two weeks', () => {
  good(NAME);
  age('checked', 14);
  assert.doesNotMatch(good('status'), /PROBLEM/);
  age('checked', 17);
  fs.rmSync(world('release/mirrorial-relay.tar.gz'));
  stops(['update'], /could not be fetched/);
  assert.match(good('status'), /PROBLEM: there was no good answer for two weeks/);
  release('2.7.0');
  good('update');
  assert.doesNotMatch(good('status'), /PROBLEM/);
});

test('very many visitors are no reason to go back or to start it again', () => {
  good(NAME);
  set('busy');
  assert.match(good('status'), /Works: +yes, but not for everybody\. Very many visitors/);
  assert.doesNotMatch(good('status'), /starts it again/);
  release('2.8.0');
  assert.match(good('update'), /Very many visitors.*Version 2\.8\.0 runs/s);
});

test('the certificate of a first try that failed is kept for the next one', () => {
  set('gives-certificate');
  set('silent');
  stops([NAME], /does not answer/);
  assert.deepEqual(fs.readdirSync(place()), ['certificates']);
  fs.rmSync(world('silent'));
  fs.rmSync(world('gives-certificate'));
  good(NAME);
  assert.ok(fs.existsSync(place('certificates/caddy/certificates')));
});

test('images that nothing needs any more are removed, also those of updates that failed', () => {
  good(NAME);
  const removed = () => { const found = calls().match(/image rm .*/g); fs.rmSync(world('calls'), { force: true }); return found; };
  removed();
  set('silent');
  set('images', 'two');
  stops(['update'], /Going back/);
  assert.equal(removed(), null, 'the newest ones stay for the next try');
  set('images', 'three');
  stops(['update'], /Going back/);
  assert.deepEqual(removed(), ['image rm caddy:2@sha256:two', 'image rm node:24-alpine@sha256:two']);
  fs.rmSync(world('silent'));
  good('update');
  assert.deepEqual(removed(), ['image rm caddy:2@sha256:one', 'image rm node:24-alpine@sha256:one']);
});

test('no program is started with the word, because everybody on the server could read that', () => {
  for (const name of ['sed', 'mv', 'grep', 'awk', 'cat']) {
    fs.writeFileSync(path.join(home, 'fakes', name), `#!/bin/bash\nprintf '%s\\n' "$*" >> "$WORLD/started"\nexec /usr/bin/${name} "$@"\n`, { mode: 0o755 });
  }
  good(NAME);
  const words = [settings().NOTES_WORD];
  good('new-word');
  words.push(settings().NOTES_WORD);
  const started = fs.readFileSync(world('started'), 'utf8');
  for (const word of words) assert.ok(!started.includes(word));
});

test('the lines of the readme for the way by hand unpack nothing that is not signed', () => {
  const text = fs.readFileSync(path.join(ROOT, 'relay/README.md'), 'utf8');
  const lines = /### 1\. Get it[^`]*`[^`]*`[^`]*```bash\n(.*?)```/s.exec(text)[1];
  assert.ok(lines.includes(KEYS[0]));
  const folder = path.join(home, 'by-hand');
  fs.mkdirSync(folder);
  const paste = () => spawnSync('bash', ['-c', lines.replaceAll(/^curl.*\n/gm, '').replace(KEYS[0], KEY.public)], { cwd: folder, encoding: 'utf8' });
  for (const name of ['mirrorial-relay.tar.gz', 'mirrorial-relay.tar.gz.sig']) fs.copyFileSync(world(`release/${name}`), path.join(folder, name));
  fs.appendFileSync(path.join(folder, 'mirrorial-relay.tar.gz'), 'x');
  paste();
  assert.equal(fs.existsSync(path.join(folder, 'mirrorial-relay')), false);
  fs.copyFileSync(world('release/mirrorial-relay.tar.gz'), path.join(folder, 'mirrorial-relay.tar.gz'));
  paste();
  assert.ok(fs.existsSync(path.join(folder, 'mirrorial-relay/setup.sh')));
});

test('what stands in the network of a Traefik has a name of its own, and the relay stays out of it', () => {
  const services = fs.readFileSync(path.join(ROOT, 'relay/own/compose.traefik.yml'), 'utf8').split(/^networks:/m)[0].split(/^ {2}(?=[\w-]+:$)/m).slice(1);
  const inTraefik = services.filter((service) => /networks: \[.*traefik/.test(service)).map((service) => service.split(':')[0]);
  assert.deepEqual(inTraefik, ['mirrorial-notes-web']);
  assert.match(fs.readFileSync(path.join(ROOT, 'relay/own/Caddyfile'), 'utf8'), /reverse_proxy mirrorial-notes-relay:8321/);
});
