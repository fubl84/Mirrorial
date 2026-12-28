const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createDownload } = require('../src/updates/download');
const { askLatest } = require('../src/updates/server');
const { describePackage, startUpdateServer } = require('./helpers/updateServer');

// What a mirror asks the update server, over a Wi-Fi that breaks.

const PACKAGE = randomBytes(300000);
const PATH = `2.4.0/mirrorial-2.4.0-${process.arch}.tar.gz`;

const start = async (t, { download = 60, ...options } = {}) => {
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-download-')), 'download');
  t.after(() => fs.rmSync(path.dirname(folder), { recursive: true, force: true }));
  const server = await startUpdateServer(t);
  server.files[PATH] = PACKAGE;
  const wanted = { version: '2.4.0', arch: process.arch, ...describePackage(PACKAGE) };
  const load = createDownload({ server: server.url, folder, seconds: { tries: [0, 0], download }, ...options });
  const file = path.join(folder, wanted.sha256);
  const leave = (content) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(file, content); };
  return { server, folder, wanted, load, file, leave, rangesOf: () => server.requests.map(({ headers }) => headers.range ?? 'all') };
};
const codeOf = (work) => work.then(() => 'done', ({ code }) => code);

test('the server learns the version and the type of the device, and nothing else', async (t) => {
  const { server, wanted, load } = await start(t);
  server.files['latest.json'] = 'x';
  assert.equal(await askLatest(server.url), 'x');
  await load(wanted);
  const { version } = require('../package.json');
  for (const { headers } of server.requests) {
    const { host, connection, ...others } = headers;
    assert.deepEqual(others, { 'user-agent': `Mirrorial/${version} (${process.arch})` });
  }
  assert.deepEqual(server.requests.map((request) => request.path), ['/latest.json', `/${PATH}`]);
});

test('a package comes whole, and says how much of it is here', async (t) => {
  const { wanted, load, file } = await start(t);
  const shares = [];
  assert.equal(await load(wanted, async (share) => { shares.push(share); }), file);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
  assert.equal(shares.at(-1), 1);
  assert.ok(shares.every((share, index) => index === 0 || share >= shares[index - 1]));
});

test('a connection that ends again and again goes on where it was, as long as something comes', async (t) => {
  const { server, wanted, load, file, rangesOf } = await start(t);
  server.cut = () => 40000;
  await load(wanted);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
  assert.deepEqual(rangesOf().slice(0, 3), ['all', 'bytes=40000-', 'bytes=80000-']);
  assert.equal(rangesOf().length, 8);
});

test('after a restart it goes on with what is there, and a package that is whole is not asked for again', async (t) => {
  const { wanted, load, file, leave, rangesOf } = await start(t);
  leave(PACKAGE.subarray(0, 100000));
  await load(wanted);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
  assert.deepEqual(rangesOf(), ['bytes=100000-']);
  await load(wanted);
  assert.equal(rangesOf().length, 1);
});

test('what a power cut has damaged is loaded once more from the start', async (t) => {
  const { wanted, load, file, leave, rangesOf } = await start(t);
  leave(Buffer.alloc(100000));
  await load(wanted);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
  assert.deepEqual(rangesOf(), ['bytes=100000-', 'all']);
});

test('a server that knows no parts begins at the start', async (t) => {
  const { server, wanted, load, file, leave } = await start(t);
  leave(PACKAGE.subarray(0, 100000));
  server.answer = (request, response) => { response.end(PACKAGE); return true; };
  await load(wanted);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
});

for (const [what, content] of [
  ['one byte is another one', Buffer.concat([PACKAGE.subarray(0, 5000), Buffer.from([PACKAGE[5000] ^ 1]), PACKAGE.subarray(5001)])],
  ['it is longer', Buffer.concat([PACKAGE, Buffer.from('x')])],
]) {
  test(`a package that is not the one that was signed is damaged, and is not kept: ${what}`, async (t) => {
    const { server, wanted, load, file } = await start(t);
    server.files[PATH] = content;
    assert.equal(await codeOf(load(wanted)), 'damaged');
    assert.ok(!fs.existsSync(file));
  });
}

test('a server that is silent, gone or refuses is given up after some tries, and what came is kept', async (t) => {
  const { server, wanted, load, file } = await start(t, { silentMs: 100 });
  server.cut = () => (server.requests.length === 1 ? 50000 : 0);
  assert.equal(await codeOf(load(wanted)), 'network');
  assert.equal(fs.statSync(file).size, 50000);

  server.requests.length = 0;
  server.answer = (request, response) => { response.writeHead(206, { 'Content-Range': 'bytes 50000-1/2' }); response.flushHeaders(); return true; }; // and then nothing
  assert.equal(await codeOf(load(wanted)), 'network');
  assert.equal(server.requests.length, 3);

  server.answer = (request, response) => { response.writeHead(503).end(); return true; };
  assert.equal(await codeOf(load(wanted)), 'network');
});

test('a download that would take for ever ends as a fault of the network, and the next try goes on there', async (t) => {
  const { server, wanted, load, file } = await start(t, { download: 0.4 });
  // Something comes all the time, but never enough.
  server.answer = (request, response) => {
    if (server.requests.length > 1) return false;
    let sent = 0;
    const timer = setInterval(() => { response.write(PACKAGE.subarray(sent, sent + 100)); sent += 100; }, 10);
    response.writeHead(200).on('close', () => clearInterval(timer));
    return true;
  };
  const began = performance.now();
  assert.equal(await codeOf(load(wanted)), 'network');
  assert.ok(performance.now() - began < 5000);
  const { size } = fs.statSync(file);
  assert.ok(size > 500 && size < 50000, `${size} bytes`);
  await load(wanted);
  assert.ok(fs.readFileSync(file).equals(PACKAGE));
  assert.equal(server.requests.at(-1).headers.range, `bytes=${size}-`);
});

test('another part than the one that was asked for is not taken', async (t) => {
  const { server, wanted, load, leave, file } = await start(t);
  leave(PACKAGE.subarray(0, 1000));
  server.answer = (request, response) => { response.writeHead(206, { 'Content-Range': 'bytes 0-9/10' }).end('0123456789'); return true; };
  assert.equal(await codeOf(load(wanted)), 'network');
  assert.equal(fs.statSync(file).size, 1000);
});

test('the download of another version goes first', async (t) => {
  const { folder, wanted, load, leave } = await start(t);
  leave('');
  fs.writeFileSync(path.join(folder, 'a'.repeat(64)), 'old');
  await load(wanted);
  assert.deepEqual(fs.readdirSync(folder), [wanted.sha256]);
});

test('a card that is full is no fault of the network', { skip: !fs.existsSync('/dev/full') && 'there is no /dev/full' }, async (t) => {
  const { folder, wanted, load, file } = await start(t);
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync('/dev/full', file);
  assert.equal(await codeOf(load(wanted)), 'ENOSPC');
});

test('the question for the newest version takes no other address, no long answer and no silence', async (t) => {
  const { server } = await start(t);
  const other = await startUpdateServer(t);
  other.files['latest.json'] = 'from somebody else';
  server.answer = (request, response) => { response.writeHead(302, { Location: `${other.url}latest.json` }).end(); return true; };
  assert.equal(await codeOf(askLatest(server.url)), 'network');
  assert.equal(other.requests.length, 0);

  server.answer = () => false;
  server.files['latest.json'] = 'x'.repeat(256 * 1024 + 1);
  assert.equal(await codeOf(askLatest(server.url)), 'unreadable');
  delete server.files['latest.json'];
  assert.equal(await codeOf(askLatest(server.url)), 'unreadable', 'a server that has none was reached');
  // One that sends a letter now and then would keep somebody waiting for ever.
  server.answer = (request, response) => {
    const drip = setInterval(() => response.write('x'), 20);
    response.on('close', () => clearInterval(drip));
    return true;
  };
  assert.equal(await codeOf(askLatest(server.url, { mostMs: 200 })), 'network');
  assert.equal(await codeOf(askLatest('http://127.0.0.1:1/')), 'network');
  assert.equal(await codeOf(askLatest('http://updates.example/')), 'failed');
  assert.equal(await codeOf(askLatest('http://127.0.0.1.updates.example/')), 'failed');
});
