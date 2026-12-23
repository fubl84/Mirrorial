// Reads and writes the JSON files of the backend.

const fs = require('fs-extra');
const path = require('path');
const { writeJsonFileAtomic } = require('./atomicWrite');

const readJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return structuredClone(fallbackValue);
  }
  return fs.readJson(targetPath);
};

const readRuntimeJsonIfExists = async (targetPath, fallbackValue) => {
  if (!await fs.pathExists(targetPath)) {
    return structuredClone(fallbackValue);
  }

  try {
    return await fs.readJson(targetPath);
  } catch (error) {
    const backupPath = `${targetPath}.corrupt-${Date.now()}`;
    await fs.move(targetPath, backupPath, { overwrite: true }).catch(() => {});
    console.error(`Runtime JSON cache was corrupt and has been reset: ${targetPath} (${error.message})`);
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

module.exports = { createFiles, readJsonIfExists, readRuntimeJsonIfExists };
