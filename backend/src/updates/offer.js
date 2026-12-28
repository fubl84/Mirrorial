// Whether this mirror can take the version that is offered.

const fs = require('node:fs/promises');
const { isHigher } = require('./latest');

const ROOM_FOR = 4; // times the size: the package, what is unpacked from it, and the settings twice

const roomFor = async (size, folder) => {
  const { bavail, bsize } = await fs.statfs(folder);
  return bavail * bsize >= ROOM_FOR * size;
};

//   latest   see latest.js
//   running  the version that runs
//   -> null, or why not: no_package needs_node needs_version no_room
const hindranceOf = async ({ needs, packages }, { running, paths }) => {
  const own = packages[process.arch];
  if (!own) return 'no_package';
  if (Number(process.versions.node.split('.')[0]) < needs.node) return 'needs_node';
  if (isHigher(needs.version, running)) return 'needs_version';
  return await roomFor(own.size, paths.apps) ? null : 'no_room';
};

module.exports = { hindranceOf };
