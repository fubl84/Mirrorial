const fs = require('fs');
const path = require('path');

// Earlier versions kept these in the cache folder. Nothing reads them any more, and they hold the titles of events.
const OLD_FILES = ['context.json', 'daily-brief-debug.json', 'transport-live.json'];

const removeOldCacheFiles = async (cacheDir, log = console.error) => {
  for (const name of OLD_FILES) {
    await fs.promises.rm(path.join(cacheDir, name), { force: true })
      .catch((error) => log(`Could not delete the old cache file ${name}: ${error.message}`));
  }
};

module.exports = { removeOldCacheFiles };
