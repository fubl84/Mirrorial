// Whether this mirror can take the version that is offered.

const fs = require('node:fs/promises');
const path = require('node:path');
const { isHigher } = require('./latest');

const PACKAGE_TIMES = 4; // the package and what is unpacked from it
const DATA_TIMES = 2; // the settings that are kept, and those that come back beside the ones of now

// Of a folder with some dozen files. It counts whole blocks, as the card does.
const sizeOf = async (folder) => {
  const names = await fs.readdir(folder, { recursive: true }).catch(() => []);
  const blocks = await Promise.all(names.map((name) => fs.lstat(path.join(folder, name)).then((file) => file.blocks, () => 0)));
  return blocks.reduce((sum, count) => sum + count, 0) * 512;
};
const hasRoom = async (size, { apps, dataRoot }) => {
  const { bavail, bsize } = await fs.statfs(apps);
  return bavail * bsize >= PACKAGE_TIMES * size + DATA_TIMES * await sizeOf(dataRoot);
};

//   latest   see latest.js
//   running  the version that runs
//   -> null, or why not: no_package needs_node needs_version no_room
const hindranceOf = async ({ needs, packages }, { running, paths }) => {
  const own = packages[process.arch];
  if (!own) return 'no_package';
  if (Number(process.versions.node.split('.')[0]) < needs.node) return 'needs_node';
  if (isHigher(needs.version, running)) return 'needs_version';
  return await hasRoom(own.size, paths) ? null : 'no_room';
};

module.exports = { hindranceOf };
