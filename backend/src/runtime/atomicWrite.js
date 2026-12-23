const fs = require('fs');
const path = require('path');

// Real atomic file replacement.
//
// The previous helper used fs-extra's move({ overwrite: true }), which DELETES the destination first and then
// renames: for a moment the file does not exist. A reader (the display app, the next request) that looks at
// that moment sees "no file" or a half-written one. rename(2) on the same filesystem replaces the target in one
// step, so readers see either the complete old file or the complete new one, never nothing.
//
// Order: write temp file in the SAME directory -> fsync -> rename over target -> fsync directory (best effort).

//   mark  a word for the name, by which removeLeftovers() knows who wrote it
const tempNameFor = (targetPath, mark) => path.join(
  path.dirname(targetPath),
  `.${path.basename(targetPath)}.${mark ? `${mark}.` : ''}${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`,
);

const isRunning = (pid) => {
  if (pid === process.pid) return false; // it asks before it writes, so this number is from before a restart
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

// Removes what a power cut or a kill left of files with this mark. A second program that is just writing keeps its files: after
// a restart its number can belong to anybody, so only fresh ones count.
const removeLeftovers = async (folders, mark) => {
  const pattern = new RegExp(`^\\..+\\.${mark}\\.(\\d+)\\.\\d+\\.[a-z0-9]*\\.tmp$`);
  for (const folder of folders) {
    const names = await fs.promises.readdir(folder).catch(() => []);
    for (const [name, pid] of names.map((each) => pattern.exec(each)).filter(Boolean)) {
      const place = path.join(folder, name);
      const age = await fs.promises.stat(place).then(({ mtimeMs }) => Math.abs(Date.now() - mtimeMs), () => 0);
      if (age > 60000 || !isRunning(Number(pid))) await fs.promises.unlink(place).catch(() => {});
    }
  }
};

const fsyncPath = async (filePath, flags) => {
  let handle;
  try {
    handle = await fs.promises.open(filePath, flags);
    await handle.sync();
  } catch (error) {
    // Directories cannot be opened/synced on every platform; durability is best effort there.
  } finally {
    await handle?.close().catch(() => {});
  }
};

// The first half: the new file lies complete on the disk, beside the old one.
//   -> { put(), drop() }: it takes the place of the old one, or goes away again
const prepareFile = async (targetPath, data, { mode, mark } = {}) => {
  await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
  const tempPath = tempNameFor(targetPath, mark);
  const drop = () => fs.promises.unlink(tempPath).catch(() => {});
  let handle;
  try {
    handle = await fs.promises.open(tempPath, 'w', mode);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = null;
    if (mode !== undefined) {
      await fs.promises.chmod(tempPath, mode).catch(() => {});
    }
  } catch (error) {
    await handle?.close().catch(() => {});
    await drop();
    throw error;
  }
  return { put: () => fs.promises.rename(tempPath, targetPath), drop };
};

// Files that belong together. All of them are complete on the disk before the first one takes its place: a full disk changes
// none of them, and a power cut would have to hit the moment between two renames.
//   files  [[path, data]], in the order in which they take their places
const writeFilesTogether = async (files, options) => {
  const ready = [];
  try {
    for (const [targetPath, data] of files) ready.push(await prepareFile(targetPath, data, options));
    for (const { put } of ready) await put();
  } catch (error) {
    await Promise.all(ready.map(({ drop }) => drop()));
    throw error;
  }
  for (const folder of new Set(files.map(([targetPath]) => path.dirname(targetPath)))) await fsyncPath(folder, 'r');
};

const writeFileAtomic = (targetPath, data, options) => writeFilesTogether([[targetPath, data]], options);

// async on purpose: a payload that cannot be serialised must reject the returned promise like every other
// failure, not throw synchronously past a caller's .catch().
const writeJsonFileAtomic = async (targetPath, payload, { spaces = 2, mode } = {}) => {
  const text = `${JSON.stringify(payload, null, spaces)}\n`;
  await writeFileAtomic(targetPath, text, { mode });
};

module.exports = {
  removeLeftovers,
  writeFileAtomic,
  writeFilesTogether,
  writeJsonFileAtomic,
};
