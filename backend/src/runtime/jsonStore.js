const fs = require('fs');
const { writeJsonFileAtomic } = require('./atomicWrite');

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// The records of a part of a file: { [key]: object }. A file is only memory, so what is no record is left out instead of
// stopping everything that reads it.
const recordsIn = (part) => Object.fromEntries(Object.entries(isObject(part) ? part : {}).filter(([, record]) => isObject(record)));

// Keeps one object in a file. It is read once at the start: a missing or a broken file is an empty one. One write at a
// time, so the last one stays.
const createJsonStore = (filePath) => {
  let written = Promise.resolve();
  return {
    read: () => {
      try {
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return isObject(data) ? data : null;
      } catch (error) {
        return null;
      }
    },
    write: (data) => {
      const write = written.then(() => writeJsonFileAtomic(filePath, data, { spaces: 0, mode: 0o600 }));
      written = write.catch(() => {});
      return write;
    },
  };
};

module.exports = { createJsonStore, isObject, recordsIn };
