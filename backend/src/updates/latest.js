// latest.json: which version the developer offers. Pure, also for scripts/release/sign.js.
//
//   { "signed": "<JSON text>", "signatures": [{ "key": "<name of the key>", "value": "<base64>" }] }
//
// Signed is the text with a word in front that says what it is for. So nothing else that was ever signed with this key passes.

const {
  createHash, createPublicKey, verify,
} = require('node:crypto');
const { isObject } = require('../runtime/jsonStore');
const { UpdateError } = require('./errors');

const MOST_BYTES = 256 * 1024;
const MOST_NEWS = 10;
const PURPOSE = 'mirrorial-update-v1\n';
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

const isVersion = (value) => typeof value === 'string' && VERSION.test(value);
const isHigher = (one, other) => {
  const [a, b] = [one, other].map((version) => version.split('.').map(Number));
  const place = a.findIndex((number, index) => number !== b[index]);
  return place >= 0 && a[place] > b[place];
};

const signedBytes = (text) => Buffer.from(PURPOSE + text);
//   key  the public key, SPKI in DER, as base64
const nameOfKey = (key) => createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 16);

const isSignedBy = (keys, text, signatures) => signatures.some(({ key: name, value }) => {
  const key = keys.find((each) => nameOfKey(each) === name);
  return key !== undefined && typeof value === 'string'
    && verify(null, signedBytes(text), createPublicKey({ key: Buffer.from(key, 'base64'), type: 'spki', format: 'der' }), Buffer.from(value, 'base64'));
});

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
};

const need = (isRight, what) => {
  if (!isRight) throw new UpdateError('unreadable', `latest.json: ${what}`);
};
const isWhole = (value, most = Number.MAX_SAFE_INTEGER) => Number.isInteger(value) && value > 0 && value <= most;
const isText = (value) => typeof value === 'string' && value.length <= 5000;

const packageOf = ([arch, { size, sha256 }]) => {
  need(/^[a-z0-9]{1,16}$/.test(arch) && isWhole(size) && /^[0-9a-f]{64}$/.test(sha256), 'a package');
  return [arch, { size, sha256 }];
};
const newsOf = (entry) => {
  need(isObject(entry) && isVersion(entry.version) && /^\d{4}-\d\d-\d\d$/.test(entry.date), 'the news');
  const [de, en] = [entry.de, entry.en].map((things) => {
    need(Array.isArray(things) && things.every((thing) => isObject(thing) && isText(thing.title) && isText(thing.text)), `the news of ${entry.version}`);
    return things.map(({ title, text }) => ({ title, text }));
  });
  return { version: entry.version, date: entry.date, de, en };
};

//   text  the whole file
//   keys  the public keys that count
//   -> { version, releasedAt, settings, needs: { version, node }, packages: { [arch]: { size, sha256 } }, news }
// Throws `unreadable` or `not_signed`. Nothing of the text is believed before its signature is right.
const readLatest = (text, keys) => {
  need(Buffer.byteLength(text) <= MOST_BYTES, 'too long');
  const { signed, signatures } = parse(text) ?? {};
  need(typeof signed === 'string' && Array.isArray(signatures) && signatures.every(isObject), 'not what was expected');
  if (!isSignedBy(keys, signed, signatures)) throw new UpdateError('not_signed', 'latest.json has no signature of a known key');

  const latest = parse(signed);
  need(isObject(latest) && latest.app === 'mirrorial', 'it is about something else');
  const { version, releasedAt, settings, needs, packages, news } = latest;
  need(isVersion(version), 'the version');
  need(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(releasedAt), 'the time');
  need(isWhole(settings) && isObject(needs) && isVersion(needs.version) && isWhole(needs.node), 'what it needs');
  need(isObject(packages) && Object.values(packages).every(isObject), 'the packages');
  need(Array.isArray(news) && news.length <= MOST_NEWS, 'the news');
  return {
    version, releasedAt, settings, needs: { version: needs.version, node: needs.node }, packages: Object.fromEntries(Object.entries(packages).map(packageOf)), news: news.map(newsOf),
  };
};

module.exports = {
  MOST_BYTES, MOST_NEWS, isHigher, isVersion, nameOfKey, readLatest, signedBytes,
};
