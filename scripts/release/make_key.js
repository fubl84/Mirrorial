#!/usr/bin/env node

// Makes the key that signs the updates, once. Only the public part is printed, for backend/src/updates/trust.js.
//   node scripts/release/make_key.js ~/somewhere/mirrorial-signing-key.pem
// Keep the file on this computer, with a copy in a safe place. Without it no mirror takes an update any more, and whoever has it can
// send one to every mirror.

const { generateKeyPairSync } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { nameOfKey } = require('../../backend/src/updates/latest');

const PROJECT_ROOT = path.join(__dirname, '..', '..');

const makeKey = (file) => {
  const place = path.join(fs.realpathSync(path.dirname(path.resolve(file))), path.basename(file));
  if (!path.relative(fs.realpathSync(PROJECT_ROOT), place).startsWith('..')) throw new Error('Not inside the project: from there it could get to GitHub.');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  // `wx` never writes over a file that is there.
  fs.writeFileSync(place, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
};

if (require.main === module) {
  try {
    if (!process.argv[2]) throw new Error('Say where the key should go: make_key.js <path>');
    const key = makeKey(process.argv[2]);
    console.log(`The public key for KEYS in backend/src/updates/trust.js:\n  '${key}',\nIts name in latest.json is ${nameOfKey(key)}.`);
  } catch (error) {
    console.error(`❌ ${error.code === 'EEXIST' ? 'There is a file already. Nothing was changed.' : error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { makeKey };
