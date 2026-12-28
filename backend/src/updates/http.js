// Which version runs, which one there could be, and how far an update is. The work itself is done by updater.js.
// test/fixtures/contract/README.md says what the page can rely on.

const fs = require('node:fs/promises');
const path = require('node:path');
const { version } = require('../../package.json');
const { PublicError, answerWithError } = require('../security/errors');
const { isUndecided } = require('./change');
const { sudo } = require('./commands');
const { about, createFolders, removeAll } = require('./folders');
const { createJob, forPage, isOver } = require('./job');
const { isHigher } = require('./latest');
const { readNews } = require('./news');
const { hindranceOf } = require('./offer');
const { createQuestion } = require('./question');
const { readState, removeHalfWritten, writeState } = require('./stateFile');
const trust = require('./trust');
const { readVariables } = require('./variables');

const NO_OFFER = 'There is no such version for this mirror.';

//   isAllowed   () -> Promise, the setting for the daily question
//   the others  only a test has its own
const createUpdates = ({
  paths, isAllowed, server = trust.SERVER, keys = trust.KEYS, running = version, folder = paths.projectRoot, startedAs = process.argv[1], seeVariables = readVariables,
}) => {
  const folders = createFolders(paths);
  const job = createJob(paths.updateJob);
  const question = createQuestion({ file: paths.updateQuestion, server, keys, isAllowed });
  // It does not change while this version runs.
  const own = Promise.all([about(folder), readNews(folder), fs.realpath(folder)])
    .then(([found, news, place]) => ({ settings: found?.settings, place, news: news.filter((entry) => entry.version === running) }));

  // Once. A backend that runs keeps the variables with which it was started.
  let asking = null;
  const areVariablesSeen = () => {
    asking ??= seeVariables().then(Boolean, () => { asking = null; return false; });
    return asking;
  };
  // Only a mirror whose services start what the links say can change its version (scripts/register_services.sh). The updater also has to
  // know where the backend keeps the settings.
  const isSetUp = async () => {
    if (startedAs !== path.join(paths.apps, 'current', 'backend', 'index.js') || !await areVariablesSeen()) return false;
    const [current, updater] = await Promise.all(['current', 'updater'].map(folders.behind));
    return current === (await own).place && updater !== null;
  };

  // A job that nobody works on any more was cut off before anything had changed. What it left behind goes, above all its copy of the
  // settings. The download stays for the next try.
  let tidying = Promise.resolve();
  const endLost = async () => {
    if (!await job.isLost() || await readState(paths.updateUnfinished)) return;
    await fs.rm(paths.updateWanted, { force: true });
    await removeAll([paths.updateTrial]);
    await removeHalfWritten(paths.updateJob);
    await job.end('cut_off');
    // To delete a version takes seconds on a slow card. The page does not wait for that, only the next update does.
    tidying = folders.tidy().catch((error) => console.error(`[updates] ${error.message}`));
  };
  // One at a time, or it would end the job that somebody has just asked for.
  let settling = null;
  const settle = () => {
    settling ??= endLost().finally(() => { settling = null; });
    return settling;
  };

  const readOffer = (latest) => (latest && isHigher(latest.version, running) ? {
    version: latest.version,
    releasedAt: latest.releasedAt,
    size: latest.packages[process.arch]?.size ?? null,
    news: latest.news.filter((entry) => isHigher(entry.version, running) && !isHigher(entry.version, latest.version)).sort((a, b) => (isHigher(a.version, b.version) ? -1 : 1)),
  } : null);
  // The version before, when it can read the settings of now.
  const readBefore = async () => {
    const place = await folders.behind('before');
    const found = place && place !== (await own).place && await about(place);
    return found?.isWhole && found.settings === (await own).settings && await isSetUp() ? { version: found.version } : null;
  };

  const read = async () => {
    await settle();
    const { askedAt, problem, latest } = await question.read();
    const offer = readOffer(latest);
    const readHindrance = async () => (await isSetUp() ? hindranceOf(latest, { running, paths }) : 'not_set_up');
    return {
      version: running,
      news: (await own).news,
      askedAt,
      problem,
      offer,
      hindrance: offer && await readHindrance(),
      job: forPage(await job.read()),
      before: await readBefore(),
    };
  };

  // Between two versions. It reads one small file, which is there only then.
  const isChanging = async () => isUndecided(await readState(paths.updateUnfinished));
  const isBusy = async () => !isOver(await job.read()) || await readState(paths.updateUnfinished) !== null;
  // Two phones can press at the same time.
  let isStarting = false;
  //   kind, wanted   'update' or 'back', and the version
  const begin = async (kind, wanted) => {
    if (isStarting) throw new PublicError('An update is under way.', 409, 'busy');
    isStarting = true;
    try {
      const { offer, hindrance, before } = await read();
      await tidying;
      if (await isBusy()) throw new PublicError('An update is under way.', 409, 'busy');
      if (kind === 'update') {
        if (!offer || offer.version !== wanted) throw new PublicError(NO_OFFER, 409, 'no_offer');
        if (hindrance) throw new PublicError('This mirror cannot take the update.', 400, hindrance);
      } else if (!await isSetUp()) {
        throw new PublicError('This mirror cannot change its version.', 400, 'not_set_up');
      } else if (!before) {
        throw new PublicError(NO_OFFER, 409, 'no_offer');
      }
      const to = kind === 'back' ? before.version : wanted;
      await job.ask({ kind, from: running, to });
      await writeState(paths.updateWanted, { kind, version: to });
      try {
        await sudo('systemctl', 'start', '--no-block', 'mirror-update');
      } catch (error) {
        await fs.rm(paths.updateWanted, { force: true });
        await job.end('failed');
        throw error;
      }
    } finally {
      isStarting = false;
    }
  };

  const start = () => {
    settle().catch((error) => console.error(`[updates] ${error.message}`));
    question.start();
  };

  return {
    ask: question.ask, begin, isChanging, look: question.look, read, start,
  };
};

const registerUpdateRoutes = (app, { limitExpensive, updates }) => {
  const answer = (failure, status, work = async () => {}) => async (req, res) => {
    try {
      await work(req);
      res.status(status).json(await updates.read());
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };
  app.get('/api/updates', answer('The versions could not be read', 200));
  // It answers 200 also when the server is silent. `problem` says so.
  app.post('/api/updates/ask', limitExpensive, answer('The update server was not asked', 200, () => updates.ask()));
  app.post('/api/updates/install', limitExpensive, answer('The update was not started', 202, (req) => updates.begin('update', req.body?.version)));
  app.post('/api/updates/back', limitExpensive, answer('The mirror stays with this version', 202, () => updates.begin('back')));
};

module.exports = { createUpdates, registerUpdateRoutes };
