// The change from one version to another. The power can go at any moment, so where it stands is in the file `unfinished`:
//
//   { kind, from, to, phase, hasDisplay, isDisplayNew, code, config, dataRoot }
//     from, to       the folders of the two versions
//     hasDisplay     whether the mirror has a display to wait for
//     isDisplayNew   the display may have been started with the new version
//     code           why it goes back
//     config, dataRoot   where the settings are that were kept
//
//   keeping     the backend stops, its settings are kept, and the way back is rehearsed   -> changing, or returned when that fails
//   changing    the link leads to the new version, which has to show that it runs         -> confirmed, or returning when it does not
//   returning   the settings and the link go back                                         -> returned
//   confirmed, returned   it is decided. The rest is tidied up, and the file goes last
//
// Each phase can be done again from its start, wherever it was cut off. Whatever ends the updater, it starts once more: systemd does
// that after a crash and at every boot, as long as the file is there. From `confirmed` on it can be the updater of the other version
// that goes on, so what this file says has to stay readable from one version to the next.
//
// No way out of here leaves a service stopped. The card can get full or read-only at any moment, so what goes wrong never waits for a
// note: the services run first, and what could not be done or noted, the next start of the updater does again.

const fs = require('node:fs/promises');
const { drawnAt, hasCard } = require('./ask');
const { sync } = require('./commands');
const { UpdateError, codeOf } = require('./errors');
const {
  BACKEND, DISPLAY, isWanted, restart, start, stop, waitUntil, watch,
} = require('./services');
const settingsCopy = require('./settingsCopy');
const { writeState } = require('./stateFile');

const DECIDED = ['confirmed', 'returned'];

//   unfinished  what the file says, or null
//   -> whether the settings of now can still be replaced by those of before
const isUndecided = (unfinished) => Boolean(unfinished) && !DECIDED.includes(unfinished.phase);

//   mirror   { where, token() }, how the backend can be asked
//   seconds  see waits.js
const createChange = ({ paths, folders, job, mirror, seconds, log = console.log }) => {
  let state;
  const decide = (changes) => { state = { ...state, ...changes }; };
  const note = async (changes) => {
    decide(changes);
    await writeState(paths.updateUnfinished, state);
  };
  const placesOfSettings = () => ({ ...paths, config: state.config, dataRoot: state.dataRoot });

  // Both, also when the first one cannot be started. One that runs goes on.
  const startServices = async () => {
    const failed = [];
    for (const unit of state.hasDisplay ? [BACKEND, DISPLAY] : [BACKEND]) await start(unit).catch((error) => failed.push(error));
    if (failed.length) throw failed[0];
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
      decide({ isDisplayNew: true });
      if (!await restartDisplay()) throw new UpdateError('display_failed', 'The display of the new version draws nothing.');
    }
    await job.phase('watching');
    const ended = await watch(state.hasDisplay ? [BACKEND, DISPLAY] : [BACKEND], { seconds: seconds.quiet, every: seconds.look });
    if (ended) throw new UpdateError(ended === DISPLAY ? 'display_failed' : 'backend_failed', `${ended} does not stay.`);
    if (!await isUp()) throw new UpdateError('backend_failed', 'The backend of the new version gives no card any more.');
  };

  // On a full card the package makes room for the way back.
  const makingRoom = (work) => work().catch(async (error) => {
    if (codeOf(error) !== 'no_room') throw error;
    await fs.rm(paths.download, { recursive: true, force: true });
    return work();
  });
  const goBack = async () => {
    const problems = [];
    const attempt = async (work) => {
      try {
        return await work();
      } catch (error) {
        log(`The way back: ${error.message}`);
        problems.push(error);
        return null;
      }
    };
    // First all that needs room or can be refused. Nothing is stopped for something that cannot be done, or the mirror would get dark
    // again and again.
    const isBack = await folders.behind('current') === state.from;
    const putLink = isBack ? async () => {} : await attempt(() => makingRoom(() => folders.prepareLink('current', state.from)));
    const putSettings = putLink && await attempt(async () => {
      await makingRoom(note);
      return makingRoom(() => settingsCopy.prepareBack(placesOfSettings()));
    });
    if (putLink && (putSettings || !isBack)) {
      const isDisplayOld = !state.hasDisplay || !state.isDisplayNew;
      // The display too, and first: after a cut it runs already, and it may be what hangs the mirror.
      if (!isDisplayOld) await attempt(() => stop(DISPLAY));
      await attempt(() => stop(BACKEND));
      if (putSettings) await attempt(putSettings);
      await attempt(putLink);
      if (!await startBackend().catch(() => false)) log('The backend of the version before gives no card yet.');
      if (!isDisplayOld && !await restartDisplay().catch(() => false)) log('The display of the version before has not drawn yet.');
    }
    if (!problems.length) return;
    await folders.tidy(); // the new version takes most of the room
    throw problems[0];
  };

  const PHASES = {
    keeping: async () => {
      try {
        await stop(BACKEND);
        await settingsCopy.keep(placesOfSettings());
        await settingsCopy.rehearse(placesOfSettings());
        await note({ phase: 'changing' });
        await sync();
      } catch (error) {
        log(`Nothing was changed: ${error.message}`);
        await settingsCopy.drop(placesOfSettings());
        decide({ phase: 'returned', code: codeOf(error) });
      }
    },
    changing: async () => {
      try {
        await folders.link('current', state.to);
        await showThatItRuns();
        await note({ phase: 'confirmed' });
      } catch (error) {
        log(`Going back: ${error.message}`);
        decide({ phase: 'returning', code: codeOf(error) });
      }
    },
    returning: async () => {
      await goBack();
      // On a full card there may be no room for the note yet. Then the next phase writes it.
      await note({ phase: 'returned' }).catch((error) => log(error.message));
    },
    returned: async () => {
      await startServices();
      await folders.tidy();
      await note();
      await finish(state.code);
    },
    confirmed: async () => {
      await folders.link('updater', state.to);
      // After going back somebody has said that the other version is no good.
      await (state.kind === 'back' ? folders.unlink('before') : folders.link('before', state.from));
      await fs.rm(paths.download, { recursive: true, force: true });
      await folders.tidy();
      await finish(null);
    },
  };
  // The page can ask for the next update as soon as the job is over and the file is gone. So nothing comes after them.
  const finish = async (code) => {
    await settingsCopy.drop(placesOfSettings());
    await job.end(code);
    await fs.rm(paths.updateUnfinished, { force: true });
    state = null;
  };

  const goThrough = async () => {
    try {
      while (state) {
        log(`${state.kind}: ${state.phase}`);
        await PHASES[state.phase]();
      }
    } catch (error) {
      await startServices().catch((problem) => log(problem.message));
      throw error;
    }
  };

  // Notes what is going to happen. Nothing was stopped yet.
  const begin = async ({ kind, from, to }) => {
    await job.phase('changing');
    await note({
      kind, from, to, phase: 'keeping', hasDisplay: await isWanted(DISPLAY), isDisplayNew: false, code: null, config: paths.config, dataRoot: paths.dataRoot,
    });
  };

  // After a cut: what is decided goes on. A new version that has not shown yet that it runs goes back at once and gets no second try,
  // because it can be the reason for the cut. The page tells people to pull the plug when the mirror is silent for too long, and
  // that it then starts with a version that works.
  const pickUp = (unfinished) => {
    state = unfinished;
    if (!isUndecided(state)) return;
    const code = state.code ?? 'cut_off';
    // At the start of the mirror the display took the version that was there, whatever it had before.
    decide(state.phase === 'keeping' ? { phase: 'returned', code } : { phase: 'returning', code, isDisplayNew: true });
  };

  //   knows  whether this is a file that it has written
  return { begin, goThrough, knows: (unfinished) => Object.hasOwn(PHASES, unfinished?.phase ?? ''), pickUp };
};

module.exports = { createChange, isUndecided };
