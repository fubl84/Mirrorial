// The versions on this mirror. Each is a whole folder of its own, and links say what they are for:
//
//   current   what the two services start
//   updater   the last one that was confirmed. The updater runs from here, so a broken new version cannot break the way back
//   before    the one that somebody can go back to. Not there when there is none
//
// A folder is one of versions/, or a git checkout that lies somewhere else. That one is only linked, never changed or deleted.

const fs = require('node:fs/promises');
const path = require('node:path');

// Without these a version does not run.
const NEEDED = [
  'backend/index.js', 'backend/updater.js', 'backend/package.json', 'backend/node_modules/express/package.json', 'remote_ui/dist/index.html', 'display_app/bundle/app.so',
];

const LINKS = ['current', 'updater', 'before'];

const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const hasContent = (file) => fs.stat(file).then(({ size }) => size > 0, () => false);

// Says of a folder which version it is. A package says it in version.json, a checkout has none.
//   -> { version, settings, isWhole }, null for a folder without a version. `settings` is the number of the form of the settings
const about = async (folder) => {
  try {
    const { version } = await readJson(path.join(folder, 'backend/package.json'));
    const stated = await readJson(path.join(folder, 'version.json')).catch(() => ({}));
    const settings = stated.settings ?? Number(/^const VERSION = (\d+);$/m.exec(await fs.readFile(path.join(folder, 'backend/src/settings/migrate.js'), 'utf8'))?.[1]);
    const found = await Promise.all(NEEDED.map((name) => hasContent(path.join(folder, name))));
    return { version, settings, isWhole: found.every(Boolean) };
  } catch (error) {
    return null;
  }
};

//   apps  MIRRORIAL_APPS_DIR, see runtime/paths.js
const createFolders = ({ apps, versions }) => {
  const linkOf = (name) => path.join(apps, name);
  const nextOf = (name) => `${linkOf(name)}.new`;
  //   -> the folder behind the link, null when there is none
  const behind = (name) => fs.realpath(linkOf(name)).catch(() => null);

  const flush = async () => {
    const handle = await fs.open(apps, 'r');
    await handle.sync().catch(() => {});
    await handle.close();
  };
  // One rename. So a link always leads to the old folder or to the new one.
  const link = async (name, folder) => {
    await fs.rm(nextOf(name), { force: true });
    await fs.symlink(folder, nextOf(name));
    await fs.rename(nextOf(name), linkOf(name));
    await flush();
  };
  const unlink = (name) => fs.rm(linkOf(name), { force: true });

  // Removes the folders that nothing leads to any more, and the links that a cut has kept from their place.
  const tidy = async () => {
    const used = await Promise.all(LINKS.map(behind));
    await Promise.all(LINKS.map((name) => fs.rm(nextOf(name), { force: true })));
    for (const name of await fs.readdir(versions).catch(() => [])) {
      const folder = path.join(await fs.realpath(versions), name);
      if (!used.includes(folder)) await fs.rm(folder, { recursive: true, force: true });
    }
  };

  return { behind, link, tidy, unlink };
};

module.exports = { about, createFolders };
