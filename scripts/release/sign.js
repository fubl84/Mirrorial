#!/usr/bin/env node

// Writes dist/latest.json for the packages of this version in dist/, and signs it. scripts/release/publish.sh uploads both.
//   MIRRORIAL_SIGNING_KEY=<file of make_key.js> node scripts/release/sign.js

const { execFileSync } = require('node:child_process');
const {
  createHash, createPrivateKey, createPublicKey, sign,
} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { MOST_NEWS, nameOfKey, signedBytes } = require('../../backend/src/updates/latest');
const { readNews } = require('../../backend/src/updates/news');

const PROJECT_ROOT = path.join(__dirname, '..', '..');
const DIST = path.join(PROJECT_ROOT, 'dist');

// The oldest version that can take this one, and the oldest Node.js that can run it. Change it when a version needs more.
const NEEDS = { version: '2.3.0', node: 20 };

const hashOf = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

//   -> the text of latest.json
const signLatest = (latest, key) => {
  const privateKey = createPrivateKey(key);
  const signed = JSON.stringify(latest);
  const name = nameOfKey(createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64'));
  return `${JSON.stringify({ signed, signatures: [{ key: name, value: sign(null, signedBytes(signed), privateKey).toString('base64') }] }, null, 2)}\n`;
};

//   folder  with mirrorial-<version>-<arch>.tar.gz for each kind of computer
const describe = async ({ folder, version, project = PROJECT_ROOT, needs = NEEDS }) => {
  const pattern = new RegExp(`^mirrorial-${version.replaceAll('.', '\\.')}-([a-z0-9]+)\\.tar\\.gz$`);
  const packages = Object.fromEntries(fs.readdirSync(folder).map((name) => pattern.exec(name)).filter(Boolean).map(([name, arch]) => {
    const file = path.join(folder, name);
    return [arch, { size: fs.statSync(file).size, sha256: hashOf(file) }];
  }));
  const [first] = Object.keys(packages);
  if (!first) throw new Error(`There is no package of ${version} in ${folder}. Make it with scripts/release/build_package.sh.`);
  const { settings } = JSON.parse(execFileSync('tar', ['-xzOf', path.join(folder, `mirrorial-${version}-${first}.tar.gz`), `mirrorial-${version}/version.json`], { encoding: 'utf8' }));
  const news = (await readNews(project)).slice(0, MOST_NEWS);
  if (news[0]?.version !== version) throw new Error(`CHANGELOG.md does not say what is new in ${version}.`);
  return {
    app: 'mirrorial', version, releasedAt: `${new Date().toISOString().slice(0, 19)}Z`, settings, needs, packages, news,
  };
};

if (require.main === module) {
  const main = async () => {
    const file = process.env.MIRRORIAL_SIGNING_KEY;
    if (!file) throw new Error('MIRRORIAL_SIGNING_KEY has to name the file with the key, see scripts/release/make_key.js.');
    const { version } = require('../../backend/package.json');
    const latest = await describe({ folder: DIST, version });
    fs.writeFileSync(path.join(DIST, 'latest.json'), signLatest(latest, fs.readFileSync(file)));
    console.log(`✅ dist/latest.json offers ${version} for ${Object.keys(latest.packages).join(' and ')}.`);
  };
  main().catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { describe, signLatest };
