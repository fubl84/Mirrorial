// The small files that say how far an update is. A cut leaves the old one or the new one, never half of one.

const fs = require('node:fs/promises');
const path = require('node:path');
const { removeLeftovers, writeFileAtomic } = require('../runtime/atomicWrite');

const MARK = 'update';

//   -> null when it is not there or cannot be read
const readState = (file) => fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
const writeState = (file, content) => writeFileAtomic(file, `${JSON.stringify(content)}\n`, { mark: MARK });
const removeHalfWritten = (file) => removeLeftovers([path.dirname(file)], MARK);

module.exports = { readState, removeHalfWritten, writeState };
