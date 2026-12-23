// Which version of each part runs. The archive of an update has a version.json for the page and one for the display.

const { execFile } = require('node:child_process');
const path = require('node:path');
const { version } = require('../../package.json');
const { readRuntimeJsonIfExists } = require('../runtime/files');

const PROJECT_ROOT = path.join(__dirname, '..', '..', '..');
const LENGTH = 12;

const name = version.replace(/\.0$/, ''); // "2.0.0" is 2.0 for people

// What the backend was started from. null without git, for example in a copy of the folder.
const readCommit = () => new Promise((resolve) => {
  execFile('git', ['rev-parse', `--short=${LENGTH}`, 'HEAD'], { cwd: PROJECT_ROOT, timeout: 5000 }, (error, text) => resolve(error ? null : text.trim() || null));
});

const createVersions = ({ paths, displayBundle = path.join(PROJECT_ROOT, 'display_app', 'bundle') }) => {
  const backend = readCommit(); // now, and not after an update that has not restarted it yet
  const commitIn = async (folder) => {
    const { commit } = await readRuntimeJsonIfExists(path.join(folder, 'version.json'), {});
    return typeof commit === 'string' ? commit : null;
  };
  const read = async () => {
    const [page, display] = await Promise.all([paths.publicUi, displayBundle].map(commitIn));
    return { name, backend: await backend, admin: page, display };
  };
  return { read };
};

module.exports = { createVersions };
