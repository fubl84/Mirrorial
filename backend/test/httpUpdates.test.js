const assert = require('node:assert/strict');
const { ChildProcess } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const express = require('express');

// GET /api/updates and the three buttons, as the page uses them. The updater itself is not here: sudo only writes down that it was
// called. backend/test/fixtures/contract/README.md is the text for it.

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-sudo-'));
const CALLS = path.join(bin, 'calls');
const invent = (does = '') => fs.writeFileSync(path.join(bin, 'sudo'), `#!/bin/bash\necho "$*" >> ${CALLS}\n${does}\n`, { mode: 0o755 });
invent();
// It says what systemd gives the backend, and nothing else is asked of it here.
const VARIABLES = 'Environment="HOME=/home/pi" PORT=3000 "MIRRORIAL_CONFIG_PATH=/home/pi/my mirror/config.json"';
const say = (text) => fs.writeFileSync(path.join(bin, 'systemctl'), `#!/bin/bash\n[[ $1 == show ]] || exit 1\necho x >> ${CALLS}.show\necho '${text}'\n`, { mode: 0o755 });
say(VARIABLES);
// From here on no real sudo can be found.
process.env.PATH = [bin, path.dirname(process.execPath), '/bin'].filter((folder) => folder === bin || !fs.existsSync(path.join(folder, 'sudo'))).join(':');

const { startServer } = require('./helpers/server');
const { makeVersion } = require('./helpers/updater/mirror');
const { makeKey, newsAbout, offerOf, signLatest, startUpdateServer } = require('./helpers/updateServer');
const { createUpdates, registerUpdateRoutes } = require('../src/updates/http');
const { createJob } = require('../src/updates/job');
const { version } = require('../package.json');

const calls = () => (fs.existsSync(CALLS) ? fs.readFileSync(CALLS, 'utf8').trim().split('\n') : []);
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

let real;
before(async () => { real = await startServer({ trustLocal: false }); });
after(async () => {
  await real.close();
  fs.rmSync(bin, { recursive: true, force: true });
});

// A mirror on 2.3.0 that was set up for updates, with the version 2.2.0 before it.
const start = async (t, { links = ['current', 'updater', 'before'], settingsBefore = 2, startedAs = 'apps/current/backend/index.js' } = {}) => {
  [CALLS, `${CALLS}.show`].forEach((file) => fs.rmSync(file, { force: true }));
  invent();
  say(VARIABLES);
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-updates-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const at = (...names) => path.join(home, ...names);
  const folder = at('apps/versions/2.3.0');
  makeVersion(folder, { version: '2.3.0' });
  makeVersion(at('checkout'), { version: '2.2.0', settings: settingsBefore, isPackage: false });
  for (const [language, title] of [['', 'Updates'], ['.de', 'Neue Versionen']]) write(path.join(folder, `CHANGELOG${language}.md`), `# x\n\n## 2.3.0 (30 December 2026)\n\n**${title}.** x\n\n## 2.2.0 (1 December 2026)\n\n**Old.** x\n`);
  const targets = { current: folder, updater: folder, before: at('checkout') };
  links.forEach((name) => fs.symlinkSync(targets[name], at('apps', name)));

  const server = await startUpdateServer(t);
  const key = makeKey();
  const offer = (parts) => { server.files['latest.json'] = signLatest(offerOf(parts), key.pem); };
  offer();
  const paths = {
    apps: at('apps'), versions: at('apps/versions'), updateJob: at('apps/job.json'), updateWanted: at('apps/wanted.json'), updateUnfinished: at('apps/unfinished'), updateTrial: at('apps/trial'), updateQuestion: at('question.json'), dataRoot: at('data'),
  };
  const updates = createUpdates({ paths, server: server.url, keys: [key.name], running: '2.3.0', folder, startedAs: at(startedAs), isAllowed: async () => true });
  const app = express().use(express.json());
  registerUpdateRoutes(app, { limitExpensive: (req, res, next) => next(), updates });
  const listening = http.createServer(app);
  await new Promise((resolve) => { listening.listen(0, '127.0.0.1', resolve); });
  t.after(() => { listening.closeAllConnections(); listening.close(); });
  const ask = async (method, route = '', body = undefined) => {
    const answer = await fetch(`http://127.0.0.1:${listening.address().port}/api/updates${route}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: answer.status, json: await answer.json() };
  };
  const readWanted = () => (fs.existsSync(paths.updateWanted) ? JSON.parse(fs.readFileSync(paths.updateWanted, 'utf8')) : null);
  return { ask, at, job: createJob(paths.updateJob), offer, paths, readWanted, server, updates };
};
const codeOf = ({ status, json }) => [status, json.code];

test('a stranger learns nothing and starts nothing', async () => {
  for (const [method, route] of [['GET', ''], ['POST', '/ask'], ['POST', '/install'], ['POST', '/back']]) {
    assert.equal((await real.request(method, `/api/updates${route}`)).status, 401, `${method} ${route}`);
  }
});

test('a mirror that was not asked yet has its version and what is new in it, and can do nothing', async () => {
  const { status, json } = await real.ask('GET', '/api/updates');
  assert.equal(status, 200);
  const { news, ...rest } = json;
  assert.deepEqual(rest, { version, askedAt: null, problem: null, offer: null, hindrance: null, job: null, before: null });
  assert.deepEqual(news.map((entry) => entry.version), [version]);
  assert.ok(news[0].de.length && news[0].de.length === news[0].en.length);
  assert.deepEqual([codeOf(await real.ask('POST', '/api/updates/install', { version: '9.0.0' })), codeOf(await real.ask('POST', '/api/updates/back'))], [[409, 'no_offer'], [400, 'not_set_up']]);
});

test('the real server is asked at its address, and as long as the project has no key nothing is an offer', async () => {
  real.network.requests.length = 0;
  real.network.answer = () => Buffer.from(signLatest(offerOf({ version: '99.0.0' }), makeKey().pem));
  const { status, json } = await real.ask('POST', '/api/updates/ask');
  assert.deepEqual([status, json.problem, json.offer], [200, 'not_signed', null]);
  assert.equal(json.askedAt, null, 'it had no answer that counts');
  assert.deepEqual(real.network.requests.map(({ url }) => url), ['https://updates.flamingbattenberg.de/mirrorial/latest.json']);
  real.network.answer = () => null;
  assert.equal((await real.ask('POST', '/api/updates/ask')).json.problem, 'network');
});

test('an offer comes with all that is new since the version that runs, the newest first', async (t) => {
  const { ask, offer } = await start(t);
  offer({ version: '2.5.0', news: newsAbout('2.3.0', '2.4.0', '2.5.0', '2.6.0', '2.2.0') });
  assert.equal((await ask('GET')).json.offer, null);
  const { status, json } = await ask('POST', '/ask');
  assert.equal(status, 200);
  assert.deepEqual(json.offer, { version: '2.5.0', releasedAt: '2027-01-10T10:00:00Z', size: 9, news: newsAbout('2.5.0', '2.4.0') });
  assert.deepEqual([json.version, json.news.map((entry) => entry.version), json.hindrance, json.before, json.job], ['2.3.0', ['2.3.0'], null, { version: '2.2.0' }, null]);
  assert.deepEqual((await ask('GET')).json, json);
});

test('a version that is not higher is no offer', async (t) => {
  const { ask, offer } = await start(t);
  for (const other of ['2.3.0', '2.2.9', '1.9.0']) {
    offer({ version: other });
    const { json } = await ask('POST', '/ask');
    assert.deepEqual([json.offer, json.hindrance], [null, null]);
  }
});

for (const [hindrance, parts, links, startedAs] of [
  ['not_set_up', {}, []],
  ['not_set_up', {}, ['current']],
  ['not_set_up', {}, undefined, 'apps/versions/2.3.0/backend/index.js'],
  ['no_package', { packages: {} }],
  ['needs_node', { needs: { version: '2.0.0', node: 99 } }],
  ['needs_version', { needs: { version: '2.3.5', node: 20 } }],
  ['no_room', { packages: { [process.arch]: { size: 2 ** 50, sha256: 'a'.repeat(64) } } }],
]) {
  test(`an offer that this mirror cannot take says why: ${hindrance}${links ? `, with ${links.length} links` : ''}${startedAs ? ', with services from before' : ''}`, async (t) => {
    const { ask, offer, readWanted } = await start(t, { links, startedAs });
    offer(parts);
    const { json } = await ask('POST', '/ask');
    assert.deepEqual([json.offer.version, json.hindrance], ['2.4.0', hindrance]);
    assert.deepEqual(codeOf(await ask('POST', '/install', { version: '2.4.0' })), [400, hindrance]);
    assert.deepEqual([readWanted(), calls()], [null, []]);
  });
}

test('the settings need room twice, on top of the package: when they are kept and when they come back', async (t) => {
  const { ask, at, offer } = await start(t);
  offer({ packages: { [process.arch]: { size: 1000, sha256: 'a'.repeat(64) } } });
  await ask('POST', '/ask');
  const DATA = 3 * 2 ** 20;
  write(at('data/history/1.json'), 'x'.repeat(DATA / 3));
  write(at('data/photos.json'), 'x'.repeat(2 * DATA / 3));
  const withRoomFor = async (bytes) => {
    t.mock.method(fs.promises, 'statfs', async () => ({ bavail: bytes / 512, bsize: 512 }));
    return (await ask('GET')).json.hindrance;
  };
  assert.deepEqual([await withRoomFor(4000 + 1.9 * DATA), await withRoomFor(4000 + 2.1 * DATA)], ['no_room', null]);
});

test('systemd is asked once, and a mirror whose variables the updater cannot see is not set up for updates', async (t) => {
  const { ask } = await start(t);
  await ask('POST', '/ask');
  for (let count = 0; count < 3; count += 1) assert.equal((await ask('GET')).json.hindrance, null);
  assert.equal(fs.readFileSync(`${CALLS}.show`, 'utf8'), 'x\n');

  const other = await start(t);
  say(`${VARIABLES}\nEnvironmentFiles=/etc/default/mirror (ignore_errors=no)`);
  const { json } = await other.ask('POST', '/ask');
  assert.deepEqual([json.hindrance, json.before], ['not_set_up', null]);
  assert.deepEqual([codeOf(await other.ask('POST', '/install', { version: '2.4.0' })), codeOf(await other.ask('POST', '/back')), other.readWanted()], [[400, 'not_set_up'], [400, 'not_set_up'], null]);
});

test('the button writes down what is wanted and starts the updater, once', async (t) => {
  const { ask, readWanted } = await start(t);
  await ask('POST', '/ask');
  const answers = await Promise.all([1, 2, 3].map(() => ask('POST', '/install', { version: '2.4.0' })));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [202, 409, 409]);
  const { json } = answers.find(({ status }) => status === 202);
  assert.deepEqual(json, (await ask('GET')).json, 'the answer is the whole one');
  const { job } = json;
  assert.deepEqual({ ...job, startedAt: '' }, { kind: 'update', from: '2.3.0', to: '2.4.0', phase: 'waiting', share: null, startedAt: '', endedAt: null, code: null });
  assert.deepEqual(readWanted(), { kind: 'update', version: '2.4.0' });
  assert.deepEqual(calls(), ['-n systemctl start --no-block mirror-update']);
  assert.deepEqual([codeOf(await ask('POST', '/install', { version: '2.4.0' })), codeOf(await ask('POST', '/back'))], [[409, 'busy'], [409, 'busy']]);
});

test('only the version that is offered is installed, whatever is asked for', async (t) => {
  const { ask, readWanted } = await start(t);
  await ask('POST', '/ask');
  for (const body of [{ version: '2.5.0' }, { version: '../x' }, { version: null }, {}, undefined]) assert.deepEqual(codeOf(await ask('POST', '/install', body)), [409, 'no_offer']);
  assert.equal(readWanted(), null);
});

test('back is for a whole version that can read the settings of now', async (t) => {
  const { ask, readWanted, at } = await start(t);
  const { status, json } = await ask('POST', '/back');
  assert.equal(status, 202);
  assert.deepEqual(json, (await ask('GET')).json, 'the answer is the whole one');
  assert.deepEqual([json.version, json.job.kind, json.job.from, json.job.to, json.job.phase], ['2.3.0', 'back', '2.3.0', '2.2.0', 'waiting']);
  assert.deepEqual(readWanted(), { kind: 'back', version: '2.2.0' });
  const other = await start(t, { settingsBefore: 1 });
  assert.equal((await other.ask('GET')).json.before, null);
  assert.deepEqual(codeOf(await other.ask('POST', '/back')), [409, 'no_offer']);
  fs.rmSync(at('checkout/display_app'), { recursive: true });
  assert.equal((await ask('GET')).json.before, null);
});

test('an updater that cannot be started leaves nothing that would begin at the next start', async (t) => {
  const { ask, readWanted } = await start(t);
  await ask('POST', '/ask');
  invent('echo "sudo: a password is required" >&2; exit 1');
  const { status, json } = await ask('POST', '/install', { version: '2.4.0' });
  assert.deepEqual([status, json.code], [500, 'failed']);
  assert.doesNotMatch(JSON.stringify(json), /password/);
  const { json: { job, version: running } } = await ask('GET');
  assert.deepEqual([job.phase, job.code, readWanted(), running], ['failed', 'failed', null, job.from]);
  assert.ok(job.endedAt);
  invent();
  // A page knows its job by the start of it.
  const next = await ask('POST', '/install', { version: '2.4.0' });
  assert.equal(next.status, 202);
  assert.notEqual(next.json.job.startedAt, job.startedAt);
});

// Else the page would show it as running for ever.
for (const [what, by, phase] of [
  ['the power went', { boot: 'the one before', pid: 1, uptime: 5 }, 'trying'],
  ['the updater was killed', { pid: 2 ** 22 + 1, uptime: 5 }, 'loading'], // no process has such a number
  ['the updater never started', { pid: null, uptime: os.uptime() - 121 }, 'waiting'],
]) {
  test(`a job that nobody works on any more is over at the first question after a start of the backend: ${what}`, async (t) => {
    const { ask, job, paths } = await start(t);
    await job.ask({ kind: 'update', from: '2.3.0', to: '2.4.0' });
    const asked = JSON.parse(fs.readFileSync(paths.updateJob, 'utf8'));
    write(paths.updateJob, JSON.stringify({ ...asked, phase, by: { ...asked.by, ...by } }));
    const { json } = await ask('GET');
    assert.deepEqual([json.job.phase, json.job.code, json.version, json.job.startedAt], ['failed', 'cut_off', json.job.from, asked.startedAt]);
    assert.ok(json.job.endedAt);
    await ask('POST', '/ask');
    assert.equal((await ask('POST', '/install', { version: '2.4.0' })).status, 202, 'and it can be tried again');
  });
}

test('the page can ask all the time: no other program is started and only small files are read', async (t) => {
  const { ask, job } = await start(t);
  await ask('POST', '/ask');
  await job.ask({ kind: 'update', from: '2.3.0', to: '2.4.0' });
  await ask('GET');
  const spawn = t.mock.method(ChildProcess.prototype, 'spawn');
  const readFile = t.mock.method(fs.promises, 'readFile');
  const { status } = await ask('GET');
  assert.equal(status, 200);
  assert.equal(spawn.mock.callCount(), 0);
  const read = readFile.mock.calls.map(({ arguments: [file] }) => file);
  assert.ok(read.length > 0 && read.length < 12, `${read.length} files`);
  read.filter((file) => fs.existsSync(file)).forEach((file) => assert.ok(fs.statSync(file).size < 40000, file));
});

test('a job that was cut off is over, unless the updater still has to put something right', async (t) => {
  const { ask, at, job, paths } = await start(t);
  const wasCut = (phase) => write(paths.updateJob, JSON.stringify({ kind: 'update', from: '2.3.0', to: '2.4.0', phase, share: 0.4, startedAt: '2027-01-10T22:00:00.000Z', endedAt: null, code: null, by: { boot: 'the one before', pid: 1, uptime: 5 } }));
  wasCut('loading');
  write(at('apps/trial/data/secrets.json'), 'geheim');
  write(at('apps/trial-1798492186959/data/secrets.json'), 'geheim');
  write(at('apps/versions/2.4.0.new/half'), '');
  write(at('apps/download/part'), 'x');
  const { json } = await ask('GET');
  assert.deepEqual([json.job.phase, json.job.code, json.job.share, json.job.startedAt], ['failed', 'cut_off', null, '2027-01-10T22:00:00.000Z']);
  assert.equal(json.job.by, undefined);
  assert.deepEqual(fs.readdirSync(at('apps')).sort(), ['before', 'current', 'download', 'job.json', 'updater', 'versions']);
  // This one can take seconds on a slow card, so the answer does not wait for it.
  for (let left = 100; left > 0 && fs.readdirSync(at('apps/versions')).length > 1; left -= 1) await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.deepEqual(fs.readdirSync(at('apps/versions')), ['2.3.0']);

  wasCut('watching');
  write(paths.updateUnfinished, '{"phase":"changing"}');
  assert.equal((await ask('GET')).json.job.phase, 'watching');
  await ask('POST', '/ask');
  assert.deepEqual(codeOf(await ask('POST', '/install', { version: '2.4.0' })), [409, 'busy']);
  fs.rmSync(paths.updateUnfinished);

  // One that somebody works on goes on.
  await job.ask({ kind: 'update', from: '2.3.0', to: '2.4.0' });
  assert.equal((await ask('GET')).json.job.phase, 'waiting');
  await job.take({}, {});
  await job.phase('loading');
  await job.share(0.123);
  assert.deepEqual([(await ask('GET')).json.job.phase, (await ask('GET')).json.job.share], ['loading', 0.12]);
});
