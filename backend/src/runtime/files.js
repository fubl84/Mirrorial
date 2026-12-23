// Reads and writes the JSON files of the backend.

const fs = require('fs-extra');
const path = require('path');
const { writeJsonFileAtomic } = require('./atomicWrite');

// What JSON.parse says about a damaged file shows a piece of it, and that can be a key or the title of an entry. So it is not
// said here, and does not get into the log.
const parseFile = (text, targetPath) => {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${path.basename(targetPath)} is damaged and cannot be read.`);
  }
};
const readJson = async (targetPath) => parseFile(await fs.readFile(targetPath, 'utf8'), targetPath);

const readJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return structuredClone(fallbackValue);
  }
  return readJson(targetPath);
};

const readRuntimeJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return structuredClone(fallbackValue);
  }

  try {
    return await readJson(targetPath);
  } catch (error) {
    const backupPath = `${targetPath}.corrupt-${Date.now()}`;
    await fs.move(targetPath, backupPath, { overwrite: true }).catch(() => {});
    console.error(`Runtime JSON cache was corrupt and has been reset: ${targetPath}`);
    return structuredClone(fallbackValue);
  }
};

const createFiles = (paths) => {
  const ensureRuntimePaths = async () => {
    await fs.ensureDir(paths.dataRoot);
    await fs.ensureDir(path.dirname(paths.secrets));
    await fs.ensureDir(path.dirname(paths.household));
    await fs.ensureDir(path.dirname(paths.googleAccount));
    await fs.ensureDir(path.dirname(paths.calendarSources));
    await fs.ensureDir(path.dirname(paths.calendarCache));
    await fs.ensureDir(path.dirname(paths.geocodeCache));
    await fs.ensureDir(path.dirname(paths.routingCache));
    await fs.ensureDir(path.dirname(paths.displayStatus));
  };

  const writeJsonAtomic = async (targetPath, payload, options = {}) => {
    await ensureRuntimePaths();
    await fs.ensureDir(path.dirname(targetPath));
    await writeJsonFileAtomic(targetPath, payload, { spaces: options.spaces ?? 2, mode: options.mode });
  };

  return { ensureRuntimePaths, writeJsonAtomic };
};

module.exports = {
  createFiles, parseFile, readJson, readJsonIfExists, readRuntimeJsonIfExists,
};
