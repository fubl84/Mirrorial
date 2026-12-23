// What is kept beside the settings, and can hold keys that are not in use any more: the folders of settings/migrate.js and of
// scripts/settings-from-before.sh, and the damaged files of settings/store.js.

const fs = require('node:fs');
const path = require('node:path');

const FOLDER = /^(before|after)-admin(-[\dT-]+)?$/;
const DAMAGED = /^(config|household|calendar-sources|secrets)\.json\.damaged-[\dT-]+$/;

const namesIn = (folder) => fs.promises.readdir(folder).catch((error) => {
  if (error.code === 'ENOENT') return [];
  throw error;
});

const createOldCopies = ({ dataRoot, config, household, calendarSources, secrets }) => {
  //   -> [{ name, kind, at, place }]
  const find = async () => {
    const inFolder = async (folder, pattern, kindOf) => Promise.all((await namesIn(folder)).filter((name) => pattern.test(name)).map(async (name) => {
      const place = path.join(folder, name);
      return { name, kind: kindOf(name), at: (await fs.promises.stat(place)).mtime.toISOString(), place };
    }));
    const besideSettings = [...new Set([config, household, calendarSources, secrets].map(path.dirname))];
    const found = await Promise.all([
      inFolder(dataRoot, FOLDER, (name) => FOLDER.exec(name)[1]),
      ...besideSettings.map((folder) => inFolder(folder, DAMAGED, () => 'damaged')),
    ]);
    return found.flat().sort((one, other) => one.name.localeCompare(other.name));
  };

  const textsOf = async ({ kind, place }) => {
    if (kind === 'damaged') return [await fs.promises.readFile(place, 'utf8')];
    const names = (await fs.promises.readdir(place, { recursive: true })).filter((name) => name.endsWith('.json'));
    return Promise.all(names.map((name) => fs.promises.readFile(path.join(place, name), 'utf8')));
  };

  return {
    list: async () => (await find()).map(({ name, kind, at }) => ({ name, kind, at })),

    //   -> names of the copies in which one of these keys and links stands
    holding: async (values) => {
      const written = values.filter(Boolean).map((value) => JSON.stringify(value).slice(1, -1));
      const copies = await find();
      const isIn = await Promise.all(copies.map(async (copy) => (await textsOf(copy)).some((text) => written.some((value) => text.includes(value)))));
      return copies.filter((copy, index) => isIn[index]).map(({ name }) => name);
    },

    //   -> whether there was one
    remove: async (name) => {
      const copy = (await find()).find((each) => each.name === name);
      if (copy) await fs.promises.rm(copy.place, { recursive: true, force: true });
      return Boolean(copy);
    },
  };
};

module.exports = { createOldCopies };
