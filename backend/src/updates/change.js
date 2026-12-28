// The change from one version to another. The power can go at any moment, so where it stands is in the file `unfinished`:
//
//   { kind, from, to, phase, hasDisplay, isDisplayNew, cuts, code }
//     from, to       the folders of the two versions
//     hasDisplay     whether the display ran before. A mirror without one does not wait for it
//     isDisplayNew   the display may have been started with the new version
//     cuts           how often it was cut off while the new version was there
//     code           why it goes back
//
//   keeping     the backend stops, its settings are kept                          -> changing, or returned when that fails
//   changing    the link leads to the new version, which has to show that it runs  -> confirmed, or returning when it does not
//   returning   the settings and the link go back                                 -> returned
//   confirmed, returned   it is decided. The rest is tidied up, and the file goes last
//
// Each phase can be done again from its start, wherever it was cut off. Whatever ends the updater, it starts once more: systemd does
// that after a crash and at every boot, as long as the file is there. From `confirmed` on it can be the updater of the other version
// that goes on, so what this file says has to stay readable from one version to the next.

const fs = require('node:fs/promises');
const { drawnAt, hasCard } = require('./ask');
const { sync } = require('./commands');
const { UpdateError, codeOf } = require('./errors');
const {
  BACKEND, DISPLAY, isActive, restart, start, stop, waitUntil, watch,
} = require('./services');
const settingsCopy = require('./settingsCopy');
const { writeState } = require('./stateFile');

const MOST_CUTS = 1; // a version that hangs the whole mirror would do it at every start

//   mirror   { where, token() }, how the backend can be asked
//   seconds  see waits.js
const createChange = ({ paths, folders, job, mirror, seconds, log = console.log }) => {
  let state;
  const note = async (changes) => {
    state = { ...state, ...changes };
    await writeState(paths.updateUnfinished, state);
  };

  const isUp = async () => hasCard(mirror.where, await mirror.token());
  const startBackend = async () => {
    await start(BACKEND);
    return waitUntil(isUp, { unit: BACKEND, seconds: seconds.answer, every: seconds.look });
  };
  // It says when it has drawn. The clock of a mirror can jump, so another time than before is enough.
  const restartDisplay = async () => {
    const lastTime = async () => drawnAt(mirror.where, await mirror.token());
    const before = await lastTime();
    await restart(DISPLAY);
    return waitUntil(async () => ![null, before].includes(await lastTime()), { unit: DISPLAY, seconds: seconds.picture, every: seconds.look });
  };

  const showThatItRuns = async () => {
    if (!await startBackend()) throw new UpdateError('backend_failed', 'The backend of the new version gives no card.');
    if (state.hasDisplay) {
      await note({ isDisplayNew: true });
      if (!await restartDisplay()) throw new UpdateError('display_failed', 'The display of the new version draws nothing.');
    }
    await job.phase('watching');
    const ended = await watch(state.hasDisplay ? [BACKEND, DISPLAY] : [BACKEND], { seconds: seconds.quiet, every: seconds.look });
    if (ended) throw new UpdateError(ended === DISPLAY ? 'display_failed' : 'backend_failed', `${ended} does not stay.`);
    if (!await isUp()) throw new UpdateError('backend_failed', 'The backend of the new version gives no card any more.');
  };

  const PHASES = {
    keeping: async () => {
      try {
        await stop(BACKEND);
        await settingsCopy.keep(paths);
        await note({ phase: 'changing' });
        await sync();
      } catch (error) {
        log(`Nothing was changed: ${error.message}`);
        await note({ phase: 'returned', code: codeOf(error) });
      }
    },
    changing: async () => {
      try {
        await folders.link('current', state.to);
        await showThatItRuns();
        await note({ phase: 'confirmed' });
      } catch (error) {
        log(`Going back: ${error.message}`);
        await note({ phase: 'returning', code: codeOf(error) });
      }
    },
    returning: async () => {
      await stop(BACKEND);
      await settingsCopy.putBack(paths);
      await folders.link('current', state.from);
      if (!await startBackend()) log('The backend of the version before gives no card yet.');
      if (state.hasDisplay && state.isDisplayNew && !await restartDisplay().catch(() => false)) log('The display of the version before has not drawn yet.');
      await note({ phase: 'returned' });
    },
    returned: async () => {
      // After a cut before anything had changed nobody has started them yet.
      await start(BACKEND);
      if (state.hasDisplay) await start(DISPLAY);
      await finish(state.code);
    },
    confirmed: async () => {
      await folders.link('updater', state.to);
      // After going back somebody has said that the other version is no good.
      await (state.kind === 'back' ? folders.unlink('before') : folders.link('before', state.from));
      await fs.rm(paths.download, { recursive: true, force: true });
      await finish(null);
    },
  };
  const finish = async (code) => {
    await settingsCopy.drop(paths);
    await job.end(code);
    await folders.tidy();
    await fs.rm(paths.updateUnfinished, { force: true });
    state = null;
  };

  const goThrough = async () => {
    while (state) {
      log(`${state.kind}: ${state.phase}`);
      await PHASES[state.phase]();
    }
  };

  const begin = async ({ kind, from, to }) => {
    await job.phase('changing');
    await note({ kind, from, to, phase: 'keeping', hasDisplay: await isActive(DISPLAY), isDisplayNew: false, cuts: 0, code: null });
    await goThrough();
  };

  // After a cut: a new version that is there already may still show that it runs. Everything else goes back.
  const goOn = async (unfinished) => {
    state = unfinished;
    const isThere = await folders.behind('current') === state.to;
    if (state.phase === 'keeping' || (state.phase === 'changing' && !isThere)) await note({ phase: 'returned', code: 'cut_off' });
    else if (state.phase === 'changing' && state.cuts >= MOST_CUTS) await note({ phase: 'returning', code: 'cut_off', isDisplayNew: true });
    else await note({ cuts: state.cuts + 1, isDisplayNew: true });
    await goThrough();
  };

  //   knows  whether this is a file that it has written
  return { begin, goOn, knows: (unfinished) => Object.hasOwn(PHASES, unfinished?.phase ?? '') };
};

module.exports = { createChange };
