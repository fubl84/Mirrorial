// Brings the mirror to another version, or back to the one before. A systemd unit of its own runs it (scripts/register_services.sh),
// with the code of the last version that was confirmed. The backend asks for it with `wanted.json`: { kind: 'update' | 'back', version }
//
// It believes nothing that the backend says. What is offered it reads from the update server itself.

const fs = require('node:fs/promises');
const path = require('node:path');
const { readPaths } = require('./src/runtime/paths');
const { createChange } = require('./src/updates/change');
const { createDownload } = require('./src/updates/download');
const { UpdateError, codeOf } = require('./src/updates/errors');
const { about, createFolders } = require('./src/updates/folders');
const { createJob } = require('./src/updates/job');
const { isHigher, readLatest } = require('./src/updates/latest');
const { hindranceOf } = require('./src/updates/offer');
const { askLatest } = require('./src/updates/server');
const settingsCopy = require('./src/updates/settingsCopy');
const { readState, removeHalfWritten } = require('./src/updates/stateFile');
const { clear, tryOut } = require('./src/updates/trial');
const trust = require('./src/updates/trust');
const { unpack } = require('./src/updates/unpack');
const { readVariables } = require('./src/updates/variables');
const waits = require('./src/updates/waits');

const takeWanted = async (file) => {
  const wanted = await readState(file);
  await fs.rm(file, { force: true }); // first: what goes wrong must not begin again at every start
  return wanted;
};

const run = async ({
  server = trust.SERVER, keys = trust.KEYS, seconds = waits, log = console.log,
} = {}) => {
  const variables = await readVariables().catch(() => null);
  const env = { ...process.env, ...variables };
  const paths = readPaths(env);
  const folders = createFolders(paths);
  const job = createJob(paths.updateJob);
  const token = async () => env.MIRRORIAL_ACCESS_TOKEN || (await fs.readFile(path.join(paths.dataRoot, 'access-token'), 'utf8').catch(() => '')).trim();
  const change = createChange({ paths, folders, job, mirror: { where: { port: env.PORT || 3000 }, token }, seconds, log });

  // For what must not stop the rest.
  const quietly = (work) => work().catch((error) => log(error.message));

  //   -> the folder of the new version, unpacked and checked
  const fetchNew = async (version, running) => {
    const latest = readLatest(await askLatest(server), keys);
    const hindrance = await hindranceOf(latest, { running: running.version, paths });
    if (latest.version !== version || !isHigher(version, running.version)) throw new UpdateError('no_offer', `The offer is ${latest.version}, and ${running.version} runs.`);
    if (hindrance) throw new UpdateError(hindrance === 'no_room' ? 'no_room' : 'no_offer', `The offer does not fit here: ${hindrance}`);

    const wanted = { version, arch: process.arch, settings: latest.settings, ...latest.packages[process.arch] };
    const file = await createDownload({ server, folder: paths.download, waits: seconds.tries })(wanted, job.share);
    await job.phase('checking');
    return unpack(file, wanted, paths.versions);
  };
  const findBefore = async (version, running) => {
    const folder = await folders.behind('before');
    const before = folder && await about(folder);
    if (!before?.isWhole || before.version !== version || before.settings !== running.settings) throw new UpdateError('no_offer', 'There is no such version to go back to.');
    return folder;
  };

  const carryOut = async ({ kind, version }) => {
    const from = await folders.behind('current');
    const running = from && await about(from);
    await job.take({ kind, from: running?.version ?? '', to: version });
    let to;
    try {
      if (!running || !variables) throw new UpdateError('not_set_up', running ? 'Nobody can see where the backend keeps its settings.' : 'There is no version that runs.');
      if (kind !== 'back') await job.phase('loading');
      to = await (kind === 'back' ? findBefore : fetchNew)(version, running);
      await job.phase('trying');
      await tryOut(to, paths, seconds, env.MIRRORIAL_TRUST_LOCAL);
      await change.begin({ kind, from, to });
    } catch (error) {
      log(`The mirror stays as it is: ${error.message}`);
      const code = codeOf(error);
      await clear(paths);
      await folders.tidy();
      // Last, because then somebody can press the button again. Without an updater that still runs, systemd starts the next one.
      await job.end(code === 'unreadable' ? 'network' : code); // somebody else than the update server has answered, for example a hotel
      return;
    }
    await change.goThrough();
  };

  const unfinished = await readState(paths.updateUnfinished);
  const isGoingOn = change.knows(unfinished);
  if (isGoingOn) {
    change.pickUp(unfinished);
    // The new version is running already, and what is wrong with it does not wait. So a card that takes nothing any more stops none of this.
    const [from, to] = await Promise.all([unfinished.from, unfinished.to].map(async (folder) => (await about(folder))?.version ?? ''));
    await clear(paths);
    await quietly(() => removeHalfWritten(paths.updateUnfinished));
    await quietly(() => takeWanted(paths.updateWanted));
    await quietly(() => job.take({ kind: unfinished.kind, from, to }, { isGoingOn }));
    await change.goThrough();
    return;
  }

  await clear(paths);
  await removeHalfWritten(paths.updateUnfinished);
  const wanted = await takeWanted(paths.updateWanted);
  await fs.rm(paths.updateUnfinished, { force: true }); // it says nothing that can be read
  await settingsCopy.drop(paths);
  // A wish from before a power cut is over. Somebody who switches the mirror on the next morning does not expect it to go dark.
  const isAskedNow = (await job.read())?.phase === 'waiting' && !await job.isLost();
  if (isAskedNow && ['update', 'back'].includes(wanted?.kind)) {
    await carryOut(wanted);
  } else if (await job.isLost()) {
    await folders.tidy();
    await job.end('cut_off');
  }
};

if (require.main === module) {
  run().catch((error) => {
    console.error(`The updater stops: ${error.stack}`);
    process.exitCode = 1; // systemd starts it again when a change is not finished
  });
}

module.exports = { run };
