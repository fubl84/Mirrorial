// Runs backend/updater.js as the unit does, but with the server, the key and the short waits of a test (TEST_UPDATER, as JSON).
const { run } = require('../../../updater');

const { TEST_UPDATER } = process.env;

// `node --test` starts every file in this folder too. Then there is nothing to do.
if (TEST_UPDATER) {
  run(JSON.parse(TEST_UPDATER)).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
