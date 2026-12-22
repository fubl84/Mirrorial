const fs = require('fs');
const { writeJsonFileAtomic } = require('./atomicWrite');

// Keeps one object in a file. It is read once at the start: a missing or a broken file is an empty one. One write at a
// time, so the last one stays.
const createJsonStore = (filePath) => {
  let written = Promise.resolve();
  return {
    read: () => {
      try {
        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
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

module.exports = { createJsonStore };
