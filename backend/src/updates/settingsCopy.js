// Copies of the settings: one for the trial of a new version, and one to go back to. Both hold keys, so nobody else may read them.
//
//   config     config.json, the settings of the mirror
//   dataRoot   ~/.config/mirrorial
//
// Each of them can be a link, for example to a stick. A copy is always a real one, and what comes back takes the place of what the link
// leads to, so the link stays.

const fs = require('node:fs/promises');
const path = require('node:path');
const { run, sync } = require('./commands');
const { clearPlace, removeAll } = require('./folders');

const TRIES = 3;

const isThere = (place) => fs.lstat(place).then(() => true, () => false);
const placesIn = (folder) => ({ config: path.join(folder, 'config.json'), data: path.join(folder, 'data') });

// The place itself. After a cut nothing may be there for a moment, so realpath() alone does not find it.
const realPlaceOf = async (place) => {
  const target = await fs.readlink(place).catch(() => null);
  return target === null ? place : realPlaceOf(path.resolve(await fs.realpath(path.dirname(place)), target));
};

// The backend can be running, and then one of its half-written files goes away while it is copied.
const copyAll = async ({ config, dataRoot }, folder) => {
  for (let left = TRIES; ; left -= 1) {
    await clearPlace(folder);
    const { config: ownConfig, data } = placesIn(folder);
    try {
      await fs.mkdir(folder, { recursive: true, mode: 0o700 });
      if (await isThere(config)) await run('cp', ['-aH', config, ownConfig]);
      await run('cp', ['-aHT', dataRoot, data]);
      return { config: ownConfig, data };
    } catch (error) {
      if (left <= 1) {
        await removeAll([folder]); // half of it only takes room
        throw error;
      }
    }
  }
};

// The folder gets its name when everything is in it.
const keep = async (paths) => {
  const unfinished = `${paths.settingsBefore}.new`;
  await copyAll(paths, unfinished);
  await sync();
  await clearPlace(paths.settingsBefore);
  await fs.rename(unfinished, paths.settingsBefore);
};

// Beside the settings, so that one rename is enough. Nobody else has a folder with such a name.
const placesBeside = async ({ config, dataRoot }) => {
  const [ownConfig, ownData] = await Promise.all([config, dataRoot].map(realPlaceOf));
  return {
    ownConfig, ownData, nextConfig: `${ownConfig}.update-new`, nextData: `${ownData}.update-new`, oldData: `${ownData}.update-old`,
  };
};

// The first half of the way back: the kept settings are copied beside those of now. This is all that needs room or can be refused, and
// until here the mirror goes on as it is.
//   -> the second half, () => Promise. config.json takes its place before the others: it says which form they have, and a new version that
//      starts in between carries them over once more
// Nothing uses up the kept ones, so it can be done again after a cut.
const prepareBack = async (paths) => {
  // Somebody has deleted them, and nobody can bring them back. The ones of now are better than a change that never ends.
  if (!await isThere(paths.settingsBefore)) return async () => {};
  const kept = placesIn(paths.settingsBefore);
  const {
    ownConfig, ownData, nextConfig, nextData, oldData,
  } = await placesBeside(paths);
  try {
    for (const place of [nextConfig, nextData, oldData]) await clearPlace(place);
    if (await isThere(kept.config)) await run('cp', ['-a', kept.config, nextConfig]);
    await run('cp', ['-aT', kept.data, nextData]);
    await sync();
    // Linux puts a folder in the place of another one only when that is empty, and says so after it has found nothing else against it,
    // like a missing right or a folder that is a stick of its own.
    await fs.rename(nextData, ownData).catch((error) => { if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; });
  } catch (error) {
    await removeAll([nextConfig, nextData]);
    throw error;
  }
  return async () => {
    await (await isThere(kept.config) ? fs.rename(nextConfig, ownConfig) : fs.rm(ownConfig, { force: true }));
    if (await isThere(nextData)) {
      await fs.rename(ownData, oldData);
      try {
        await fs.rename(nextData, ownData);
      } catch (error) {
        await fs.rename(oldData, ownData).catch(() => {}); // the ones of now are better than none
        throw error;
      }
    }
    await sync();
  };
};

// Throws when the settings could not come back. For config.json it does all of it, because the kept one is the same as the one of now.
// The data folder stays where it is: a cut between two renames would leave the mirror without its keys, and with nobody who knows it.
// The other copies stay until drop(), so there is room for the way back when the card gets full meanwhile.
const rehearse = async (paths) => {
  await prepareBack(paths);
  const { ownConfig, nextConfig } = await placesBeside(paths);
  if (await isThere(nextConfig)) await fs.rename(nextConfig, ownConfig);
};

// All copies go, also what a cut has left.
const drop = async (paths) => {
  const { nextConfig, nextData, oldData } = await placesBeside(paths).catch(() => ({}));
  await removeAll([paths.settingsBefore, `${paths.settingsBefore}.new`, nextConfig, nextData, oldData].filter(Boolean));
};

module.exports = {
  copyAll, drop, keep, prepareBack, rehearse,
};
