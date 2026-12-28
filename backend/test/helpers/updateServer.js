const { createHash, generateKeyPairSync } = require('node:crypto');
const http = require('node:http');
const { signLatest } = require('../../../scripts/release/sign');

// An update server on this computer, and a key that nobody else knows.
//
//   const key = makeKey();                                     -> { pem, name } `name` is the public one
//   const offer = offerOf({ version: '2.4.0' });               -> what latest.json says. Any part can be another one
//   const server = await startUpdateServer();
//   server.files['latest.json'] = signLatest(offer, key.pem);  -> what lies there. Anything else is not found
//   server.cut = () => 1000;                                   -> after so many bytes of an answer the connection ends
//   server.requests                                            -> [{ path, headers }]
//   server.answer = (request, response) => true                -> answers in the place of the files

const makeKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { pem: privateKey.export({ type: 'pkcs8', format: 'pem' }), name: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
};

const describePackage = (content) => ({ size: content.length, sha256: createHash('sha256').update(content).digest('hex') });
const newsAbout = (...versions) => versions.map((version) => ({ version, date: '2027-01-10', de: [{ title: `Neu in ${version}`, text: 'Es geht.' }], en: [{ title: `New in ${version}`, text: 'It works.' }] }));
const offerOf = (parts = {}) => ({
  app: 'mirrorial',
  version: '2.4.0',
  releasedAt: '2027-01-10T10:00:00Z',
  settings: 2,
  needs: { version: '2.0.0', node: 20 },
  packages: { [process.arch]: describePackage(Buffer.from('a package')) },
  news: newsAbout('2.4.0', '2.3.0'),
  ...parts,
});

const startUpdateServer = async (t) => {
  const server = { files: {}, requests: [], cut: () => Infinity, answer: () => false };
  const listening = http.createServer((request, response) => {
    server.requests.push({ path: request.url, headers: request.headers });
    if (server.answer(request, response)) return;
    const content = server.files[request.url.slice(1)];
    if (content === undefined) {
      response.writeHead(404).end();
      return;
    }
    const all = Buffer.from(content);
    const from = Number(/^bytes=(\d+)-$/.exec(request.headers.range)?.[1] ?? 0);
    if (from >= all.length) {
      response.writeHead(416).end();
      return;
    }
    const part = all.subarray(from);
    response.writeHead(from ? 206 : 200, { 'Content-Length': part.length, ...(from && { 'Content-Range': `bytes ${from}-${all.length - 1}/${all.length}` }) });
    const limit = server.cut();
    if (limit >= part.length) response.end(part);
    else response.write(part.subarray(0, limit), () => setTimeout(() => response.destroy(), 20));
  });
  await new Promise((resolve) => { listening.listen(0, '127.0.0.1', resolve); });
  t.after(() => { listening.closeAllConnections(); listening.close(); });
  server.url = `http://127.0.0.1:${listening.address().port}/`;
  return server;
};

module.exports = { describePackage, makeKey, newsAbout, offerOf, signLatest, startUpdateServer };
