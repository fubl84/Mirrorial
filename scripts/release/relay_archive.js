#!/usr/bin/env node

// Signs the archive of the relay, and looks at it as relay/setup.sh does.
//   MIRRORIAL_SIGNING_KEY=<file of make_key.js> node scripts/release/relay_archive.js sign <archive>   writes <archive>.sig
//   node scripts/release/relay_archive.js check <archive>                                              -> version and commit

const { execFileSync } = require('node:child_process');
const {
  createPrivateKey, createPublicKey, sign, verify,
} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { KEYS } = require('../../backend/src/updates/trust');

const PURPOSE = 'mirrorial-relay-v1\n'; // the same as in relay/setup.sh. An update of a mirror is signed with another one
const TOP = 'mirrorial-relay';
const NEEDED = ['setup.sh', 'start.js', 'server.js', 'LICENSE', 'dist/index.html', 'own/Caddyfile', 'own/compose.yml', 'own/compose.caddy.yml', 'own/compose.traefik.yml'];

const signedBytes = (archive) => Buffer.concat([Buffer.from(PURPOSE), fs.readFileSync(archive)]);

const signArchive = (archive, key) => fs.writeFileSync(`${archive}.sig`, sign(null, signedBytes(archive), createPrivateKey(key)));

//   -> { version, commit }. Throws what is wrong, in one sentence
const checkArchive = (archive, keys = KEYS) => {
  const isBy = (key) => verify(null, signedBytes(archive), createPublicKey({ key: Buffer.from(key, 'base64'), type: 'spki', format: 'der' }), fs.readFileSync(`${archive}.sig`));
  if (!keys.some(isBy)) throw new Error('The archive is not signed with a key of backend/src/updates/trust.js.');
  const names = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).split('\n');
  const missing = NEEDED.filter((name) => !names.includes(`${TOP}/${name}`));
  if (missing.length) throw new Error(`This is missing in the archive: ${missing.join(', ')}.`);
  if (names.some((name) => name.includes('/test/'))) throw new Error('There are tests in the archive.');
  const read = (name) => execFileSync('tar', ['-xzOf', archive, `${TOP}/${name}`], { encoding: 'utf8' });
  const unknown = keys.filter((key) => !read('setup.sh').includes(key));
  if (unknown.length) throw new Error('KEYS in relay/setup.sh are not the ones of backend/src/updates/trust.js, so a server would not take the next version.');
  return { version: read('version').trim(), commit: read('commit').trim() };
};

if (require.main === module) {
  try {
    const [what, archive] = process.argv.slice(2);
    if (!archive || !['sign', 'check'].includes(what)) throw new Error('Say what to do: relay_archive.js sign|check <archive>');
    if (what === 'sign') {
      if (!process.env.MIRRORIAL_SIGNING_KEY) throw new Error('MIRRORIAL_SIGNING_KEY has to name the file with the key, see scripts/release/make_key.js.');
      signArchive(archive, fs.readFileSync(process.env.MIRRORIAL_SIGNING_KEY));
    } else {
      const { version, commit } = checkArchive(archive);
      console.log(`${version} ${commit}`);
    }
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { checkArchive, signArchive };
