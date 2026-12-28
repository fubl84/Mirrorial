#!/usr/bin/env node

// Looks at a release as a mirror does: with the public keys of this project, and at every byte of the packages.
//   node scripts/release/check.js <folder> [version]   with latest.json, and the packages beside it or in <version>/

const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { readLatest } = require('../../backend/src/updates/latest');
const { KEYS } = require('../../backend/src/updates/trust');

const hashOf = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

//   -> { version, commit, names }. Throws what is wrong, in one sentence
const check = (folder, version, keys = KEYS) => {
  if (!keys.length) throw new Error('backend/src/updates/trust.js has no public key, so no mirror would take this.');
  const latest = readLatest(fs.readFileSync(path.join(folder, 'latest.json'), 'utf8'), keys);
  if (version && latest.version !== version) throw new Error(`latest.json offers ${latest.version} and not ${version}.`);
  const packages = Object.entries(latest.packages).map(([arch, { size, sha256 }]) => {
    const name = `mirrorial-${latest.version}-${arch}.tar.gz`;
    const file = [path.join(folder, name), path.join(folder, latest.version, name)].find(fs.existsSync);
    if (!file) throw new Error(`${name} is missing.`);
    if (fs.statSync(file).size !== size || hashOf(file) !== sha256) throw new Error(`${name} is not the one that was signed.`);
    const says = JSON.parse(execFileSync('tar', ['-xzOf', file, `mirrorial-${latest.version}/version.json`], { encoding: 'utf8' }));
    if (says.version !== latest.version || says.arch !== arch || says.settings !== latest.settings) throw new Error(`${name} says that it is something else.`);
    return { name, commit: says.commit };
  });
  if (new Set(packages.map(({ commit }) => commit)).size !== 1) throw new Error('The packages are not of the same commit.');
  return { version: latest.version, commit: packages[0].commit, names: packages.map(({ name }) => name) };
};

if (require.main === module) {
  try {
    const { version, commit, names } = check(process.argv[2] ?? '', process.argv[3]);
    console.log([version, commit, ...names].join(' '));
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { check };
