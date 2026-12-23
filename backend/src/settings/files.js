// The files with the settings, the keys and the earlier states. Only their owner can read them, and each is written in one step.

const path = require('node:path');
const { removeLeftovers, writeFilesTogether } = require('../runtime/atomicWrite');

const MODE = 0o600;
// Stands in the name of a file while it is being written. Files without it belong to an older version or to somebody else.
const MARK = 'settings';

//   files  [[path, data]], in the order in which they take their places
const writeOwn = (files, { mode = MODE } = {}) => writeFilesTogether(files, { mode, mark: MARK });

// A power cut in the middle of a save leaves unfinished files behind, and they can hold keys.
const removeUnfinished = ({ config, household, calendarSources, secrets, calendarCache, history }) => removeLeftovers(
  [...new Set([...[config, household, calendarSources, secrets, calendarCache].map(path.dirname), history])],
  MARK,
);

module.exports = { removeUnfinished, writeOwn };
