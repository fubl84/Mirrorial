// The change from one version to another. The power can go at any moment, so where it stands is in the file `unfinished`:
//
//   { kind, from, to, phase, hasDisplay, isDisplayNew, code }
//     from, to       the folders of the two versions
//     hasDisplay     whether the display ran before. A mirror without one does not wait for it
//     isDisplayNew   the display may have been started with the new version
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
      // The display too, and first: after a cut it runs already, and it may be what hangs the mirror.
      if (state.hasDisplay && state.isDisplayNew) await stop(DISPLAY);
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
    await note({ kind, from, to, phase: 'keeping', hasDisplay: await isActive(DISPLAY), isDisplayNew: false, code: null });
    await goThrough();
  };

  // After a cut: what is decided goes on. A new version that has not shown yet that it runs goes back at once and gets no second try,
  // because it can be the reason for the cut. The page tells people to pull the plug when the mirror is silent for too long, and
  // that it then starts with a version that works. This only writes down what is to be done, and goThrough() does it.
  const pickUp = async (unfinished) => {
    state = unfinished;
    if (['confirmed', 'returned'].includes(state.phase)) return;
    const isThere = state.phase !== 'keeping' && await folders.behind('current') === state.to;
    // At the start of the mirror the display took the version that was there, whatever it had before.
    if (state.phase === 'returning' || isThere) await note({ phase: 'returning', code: state.code ?? 'cut_off', isDisplayNew: true });
    else await note({ phase: 'returned', code: 'cut_off' });
  };

  //   knows  whether this is a file that it has written
  return { begin, goThrough, knows: (unfinished) => Object.hasOwn(PHASES, unfinished?.phase ?? ''), pickUp };
};

module.exports = { createChange };
