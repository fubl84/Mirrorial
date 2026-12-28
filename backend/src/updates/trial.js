// Starts the backend of another version beside the one that runs, with a copy of the settings and without a network. So a version that
// does not start here is found while the mirror goes on.

const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { hasCard, hasPage } = require('./ask');
const { sudo } = require('./commands');
const { UpdateError } = require('./errors');
const { waitUntil } = require('./services');
const { copyAll } = require('./settingsCopy');

const UNIT = 'mirror-update-trial';
const MOST_SECONDS = 900; // ends it when nobody else does

// When the memory is not enough, the kernel ends the trial and not the display. NoNewPrivileges keeps it from switching the mirror off
// at the time of the settings, which needs sudo.
const LIMITS = ['PrivateNetwork=yes', 'NoNewPrivileges=yes', 'Nice=10', 'OOMScoreAdjust=1000', `RuntimeMaxSec=${MOST_SECONDS}`];

// Also what an updater left behind that was cut off. The copy holds keys.
const clear = async (paths) => {
  await sudo('systemctl', 'stop', UNIT).catch(() => {}); // most of the time there is none
  await fs.rm(paths.updateTrial, { recursive: true, force: true });
};

//   seconds     see waits.js
//   trustLocal  MIRRORIAL_TRUST_LOCAL of the backend, or undefined
// Throws `trial_failed` when there is no card or no page.
const tryOut = async (folder, paths, seconds, trustLocal) => {
  await clear(paths);
  try {
    const { config, data } = await copyAll(paths, paths.updateTrial);
    // It has a network of its own with nobody in it. A socket is a file, so it can be asked all the same.
    const socketPath = path.join(paths.updateTrial, 'socket');
    const token = randomBytes(16).toString('hex');
    const settings = {
      HOME: os.homedir(), NODE_ENV: 'production', PORT: socketPath, MIRRORIAL_ACCESS_TOKEN: token, MIRRORIAL_CONFIG_PATH: config, MIRRORIAL_DATA_DIR: data, MIRRORIAL_APPS_DIR: path.join(paths.updateTrial, 'apps'), ...(trustLocal && { MIRRORIAL_TRUST_LOCAL: trustLocal }),
    };
    await sudo(
      'systemd-run', '--quiet', '--collect', `--unit=${UNIT}`, `--uid=${os.userInfo().username}`, ...LIMITS.map((limit) => `--property=${limit}`),
      ...Object.entries(settings).map(([name, value]) => `--setenv=${name}=${value}`), process.execPath, path.join(folder, 'backend/index.js'),
    );
    const works = await waitUntil(async () => await hasCard({ socketPath }, token) && hasPage({ socketPath }, token), { unit: UNIT, seconds: seconds.trial, every: seconds.look });
    if (!works) throw new UpdateError('trial_failed', 'The new version does not start here, or not with these settings.');
  } finally {
    await clear(paths);
  }
};

module.exports = { clear, tryOut };
