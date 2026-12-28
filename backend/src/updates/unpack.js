// Makes a folder of a version out of its package.

const fs = require('node:fs/promises');
const path = require('node:path');
const { run, sync } = require('./commands');
const { UpdateError } = require('./errors');
const { about } = require('./folders');

const remove = (folder) => fs.rm(folder, { recursive: true, force: true });

//   file    the package, already known to be the one that was signed
//   wanted  { version, arch, settings }
//   -> versions/<version>. It gets this name when everything is in it and on the card
const unpack = async (file, wanted, versions) => {
  const folder = path.join(versions, wanted.version);
  const unfinished = `${folder}.new`;
  await remove(unfinished);
  await fs.mkdir(unfinished, { recursive: true });
  await run('tar', ['-xzf', file, '-C', unfinished, '--strip-components=1', `mirrorial-${wanted.version}`]);

  const says = JSON.parse(await fs.readFile(path.join(unfinished, 'version.json'), 'utf8').catch(() => 'null'));
  const found = await about(unfinished);
  if (!says || !found?.isWhole || found.version !== wanted.version || ['version', 'arch', 'settings'].some((name) => says[name] !== wanted[name])) {
    throw new UpdateError('damaged', `The package is not a whole ${wanted.version} for ${wanted.arch}.`);
  }
  await sync();
  await remove(folder); // of an earlier try. The version is higher than the one that runs, so nothing leads to it
  await fs.rename(unfinished, folder);
  return fs.realpath(folder); // as folders.behind() gives it
};

module.exports = { unpack };
