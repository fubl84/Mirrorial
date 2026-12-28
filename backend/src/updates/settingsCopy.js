// Copies of the settings: one for the trial of a new version, and one to go back to. Both hold keys, so nobody else may read them.
//
//   config.json   the settings of the mirror
//   data          ~/.config/mirrorial

const fs = require('node:fs/promises');
const path = require('node:path');
const { run, sync } = require('./commands');

const TRIES = 3;

const isThere = (file) => fs.access(file).then(() => true, () => false);
const remove = (place) => fs.rm(place, { recursive: true, force: true });
const placesIn = (folder) => ({ config: path.join(folder, 'config.json'), data: path.join(folder, 'data') });

// The backend can be running, and then one of its half-written files goes away while it is copied.
const copyAll = async ({ config, dataRoot }, folder) => {
  for (let left = TRIES; ; left -= 1) {
    await remove(folder);
    await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    const { config: ownConfig, data } = placesIn(folder);
    try {
      if (await isThere(config)) await run('cp', ['-a', config, ownConfig]);
      await run('cp', ['-aT', dataRoot, data]);
      return { config: ownConfig, data };
    } catch (error) {
      if (left <= 1) throw error;
    }
  }
};

// The folder gets its name when everything is in it.
const keep = async (paths) => {
  const unfinished = `${paths.settingsBefore}.new`;
  await copyAll(paths, unfinished);
  await sync();
  await remove(paths.settingsBefore);
  await fs.rename(unfinished, paths.settingsBefore);
};

// Puts the kept ones in the place of those of now. Both are copied first, so a full card changes nothing. config.json takes its place
// before the others: it says which form they have, and a new version that starts in between carries them over once more.
// Nothing here uses up the kept ones, so it can be done again after a cut.
const putBack = async (paths) => {
  const { config, data } = placesIn(paths.settingsBefore);
  const [nextConfig, nextData, oldData] = [`${paths.config}.new`, `${paths.dataRoot}.new`, `${paths.dataRoot}.old`];
  await Promise.all([nextConfig, nextData].map(remove));
  const hadConfig = await isThere(config);
  if (hadConfig) await run('cp', ['-a', config, nextConfig]);
  await run('cp', ['-aT', data, nextData]);
  await sync();
  if (hadConfig) await fs.rename(nextConfig, paths.config);
  await remove(oldData);
  if (await isThere(paths.dataRoot)) await fs.rename(paths.dataRoot, oldData);
  await fs.rename(nextData, paths.dataRoot);
  await sync();
  await remove(oldData);
};

const drop = (paths) => Promise.all([paths.settingsBefore, `${paths.settingsBefore}.new`].map(remove));

module.exports = { copyAll, drop, keep, putBack };
