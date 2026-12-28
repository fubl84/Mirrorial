// Loads a package. The Wi-Fi of a mirror is weak, so it goes on where it was cut off, also after a restart.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { UpdateError } = require('./errors');
const { SILENT_MS, openPackage } = require('./server');

const sizeOf = async (file) => (await fs.promises.stat(file).catch(() => ({ size: 0 }))).size;
const hashOf = async (file) => {
  const hash = createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
};
const pause = (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });

// One try. It ends when the connection does, and what came until then is on the disk.
const loadSome = async (server, wanted, file, { silentMs, isOver, onSize }) => {
  const { from, stream } = await openPackage(server, wanted, await sizeOf(file));
  const handle = await fs.promises.open(file, from ? 'a' : 'w');
  const giveUp = () => stream.destroy(new Error('silent'));
  isOver.addEventListener('abort', giveUp);
  let size = from;
  let timer = setTimeout(giveUp, silentMs);
  try {
    for await (const chunk of stream) {
      clearTimeout(timer);
      timer = setTimeout(giveUp, silentMs);
      await handle.writeFile(chunk);
      size += chunk.length;
      if (size > wanted.size) break;
      await onSize(size);
    }
  } catch (error) {
    if (error.syscall === 'write') throw error; // the card, and not the network
  } finally {
    clearTimeout(timer);
    isOver.removeEventListener('abort', giveUp);
    stream.destroy();
    await handle.sync().catch(() => {});
    await handle.close();
  }
};

//   folder    for the download. Another one in it is deleted
//   seconds   { tries, download }, see waits.js
//   wanted    { version, arch, size, sha256 }
//   onShare   gets how much of it is here, 0 to 1
//   -> the whole file. Throws `network` or `damaged`
const createDownload = ({ server, folder, seconds, silentMs = SILENT_MS }) => async (wanted, onShare = () => {}) => {
  const isOver = AbortSignal.timeout(seconds.download * 1000);
  const file = path.join(folder, wanted.sha256);
  await fs.promises.mkdir(folder, { recursive: true });
  for (const name of await fs.promises.readdir(folder)) {
    if (name !== wanted.sha256) await fs.promises.rm(path.join(folder, name), { recursive: true });
  }
  const onSize = (size) => onShare(size / wanted.size);

  let isAllNew = await sizeOf(file) === 0;
  for (let emptyTries = 0; ;) {
    const before = await sizeOf(file);
    if (before >= wanted.size) {
      if (before === wanted.size && await hashOf(file) === wanted.sha256) return file;
      await fs.promises.rm(file);
      // What was left of an earlier try can be damaged. It gets one more, from the start.
      if (isAllNew) throw new UpdateError('damaged', 'The package is not the one that was signed.');
      isAllNew = true;
      continue;
    }
    // Nobody waits that long, and all this time the page can start no other one.
    if (isOver.aborted) throw new UpdateError('network', 'The download took too long.');
    let problem = 'the connection ended';
    await loadSome(server, wanted, file, { silentMs, isOver, onSize }).catch((error) => {
      if (!(error instanceof UpdateError)) throw error;
      problem = error.message;
    });
    if (await sizeOf(file) > before) {
      emptyTries = 0;
    } else {
      if (emptyTries === seconds.tries.length) throw new UpdateError('network', problem);
      await pause(seconds.tries[emptyTries]);
      emptyTries += 1;
    }
  }
};

module.exports = { createDownload };
