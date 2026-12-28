// Which version of each part runs. The page and the display have a version.json each when they come from an archive. A whole version
// from the update server has one more for all of it, and is no git checkout.

const { execFile } = require('node:child_process');
const path = require('node:path');
const { version } = require('../../package.json');
const { readRuntimeJsonIfExists } = require('../runtime/files');

const LENGTH = 12;

const name = version.replace(/\.0$/, ''); // "2.0.0" is 2.0 for people

// null without git, for example in a copy of the folder.
const askGit = (cwd) => new Promise((resolve) => {
  execFile('git', ['rev-parse', `--short=${LENGTH}`, 'HEAD'], { cwd, timeout: 5000 }, (error, text) => resolve(error ? null : text.trim() || null));
});

const createVersions = ({ paths }) => {
  const commitIn = async (folder) => {
    const { commit } = await readRuntimeJsonIfExists(path.join(folder, 'version.json'), {});
    return typeof commit === 'string' ? commit : null;
  };
  const backend = commitIn(paths.projectRoot).then((commit) => commit ?? askGit(paths.projectRoot)); // now, and not after an update that has not restarted it yet
  const read = async () => {
    const [page, display] = await Promise.all([paths.publicUi, path.join(paths.projectRoot, 'display_app', 'bundle')].map(commitIn));
    return { name, backend: await backend, admin: page, display };
  };
  return { read };
};

module.exports = { createVersions };
