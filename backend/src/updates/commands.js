// The commands of the system that an update needs. Tests have invented ones first in their PATH.

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const run = promisify(execFile);
const sudo = (...args) => run('sudo', ['-n', ...args]); // never asks for a password

// What was written is on the card from here on, also when the power goes.
const sync = () => run('sync');

module.exports = { run, sudo, sync };
