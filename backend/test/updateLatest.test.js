const assert = require('node:assert/strict');
const test = require('node:test');
const { isHigher, readLatest } = require('../src/updates/latest');
const { KEYS, SERVER } = require('../src/updates/trust');
const { makeKey, offerOf, signLatest } = require('./helpers/updateServer');

// latest.json, and everything that somebody could try who has taken over the update server.

const key = makeKey();
const other = makeKey();
const codeOf = (text, keys = [key.name]) => {
  try {
    readLatest(text, keys);
    return 'taken';
  } catch (error) {
    return error.code;
  }
};
const change = (text, edit) => { const file = JSON.parse(text); edit(file); return JSON.stringify(file); };

test('an offer that the developer has signed is taken as it is, and nothing else of the file', () => {
  const offer = offerOf();
  assert.deepEqual(readLatest(signLatest({ ...offer, more: 'x', packages: { ...offer.packages, arm: { size: 1, sha256: 'a'.repeat(64), url: 'https://bad.example' } } }, key.pem), [other.name, key.name]), {
    version: '2.4.0', releasedAt: '2027-01-10T10:00:00Z', settings: 2, needs: { version: '2.0.0', node: 20 }, packages: { ...offer.packages, arm: { size: 1, sha256: 'a'.repeat(64) } }, news: offer.news,
  });
});

test('without the right signature nothing is taken', () => {
  const text = signLatest(offerOf(), key.pem);
  assert.equal(codeOf(text), 'taken');
  assert.equal(codeOf(text, []), 'not_signed', 'a mirror without a key takes nothing');
  assert.equal(codeOf(text, [other.name]), 'not_signed');
  assert.equal(codeOf(change(text, (file) => { file.signed = file.signed.replace('2.4.0', '2.4.1'); })), 'not_signed');
  assert.equal(codeOf(change(text, (file) => { file.signed += ' '; })), 'not_signed');
  assert.equal(codeOf(change(text, (file) => { file.signatures = []; })), 'not_signed');
  for (const value of ['', 'AAAA', 'not base64 !', null, 7, {}]) assert.equal(codeOf(change(text, (file) => { file.signatures[0].value = value; })), 'not_signed');
  // Signed by somebody else, who says that it was the known key.
  const [{ value }] = JSON.parse(signLatest(offerOf(), other.pem)).signatures;
  assert.equal(codeOf(change(text, (file) => { file.signatures[0].value = value; })), 'not_signed');
});

test('a second signature is for the time in which the key changes', () => {
  const [mine, theirs] = [key, other].map(({ pem }) => signLatest(offerOf(), pem));
  const both = change(mine, (file) => { file.signatures.unshift(...JSON.parse(theirs).signatures); });
  assert.deepEqual([codeOf(both, [key.name]), codeOf(both, [other.name])], ['taken', 'taken']);
});

test('the key signs only updates: the same text without the word in front does not count', () => {
  const { createPrivateKey, sign } = require('node:crypto');
  const text = change(signLatest(offerOf(), key.pem), (file) => { file.signatures[0].value = sign(null, Buffer.from(file.signed), createPrivateKey(key.pem)).toString('base64'); });
  assert.equal(codeOf(text), 'not_signed');
});

test('what is no latest.json is unreadable, also with a signature', () => {
  for (const text of ['', 'null', '[]', '<html>Please log in to the Wi-Fi</html>', '{"signed":{},"signatures":[]}', '{"signed":"{}"}', '{"signed":"{}","signatures":[null]}', ' '.repeat(256 * 1024 + 1)]) {
    assert.equal(codeOf(text), 'unreadable', text.slice(0, 40));
  }
  for (const [what, parts] of Object.entries({
    app: { app: 'something' },
    version: { version: '2.4' },
    'a path in the version': { version: '../../2.4.0' },
    'a line after the version': { version: '2.4.0\n' },
    time: { releasedAt: 'soon' },
    settings: { settings: '2' },
    needs: { needs: null },
    node: { needs: { version: '2.0.0', node: 0 } },
    packages: { packages: [null] },
    'the name of a package': { packages: { '../x': { size: 1, sha256: 'a'.repeat(64) } } },
    size: { packages: { arm64: { size: -1, sha256: 'a'.repeat(64) } } },
    sum: { packages: { arm64: { size: 1, sha256: 'A'.repeat(64) } } },
    news: { news: [{ version: '2.4.0', date: '2027-01-10', de: [{ title: 'x' }], en: [] }] },
    'too much news': { news: Array(11).fill({ version: '2.4.0', date: '2027-01-10', de: [], en: [] }) },
  })) assert.equal(codeOf(signLatest(offerOf(parts), key.pem)), 'unreadable', what);
});

test('versions are compared as numbers', () => {
  for (const [one, two] of [['2.10.0', '2.9.0'], ['3.0.0', '2.99.99'], ['2.3.1', '2.3.0']]) assert.deepEqual([isHigher(one, two), isHigher(two, one)], [true, false]);
  assert.equal(isHigher('2.3.0', '2.3.0'), false);
});

test('this project asks over https, and its keys are public ones', () => {
  assert.match(SERVER, /^https:\/\/.*\/$/);
  const { createPublicKey } = require('node:crypto');
  KEYS.forEach((name) => assert.equal(createPublicKey({ key: Buffer.from(name, 'base64'), type: 'spki', format: 'der' }).asymmetricKeyType, 'ed25519'));
});
