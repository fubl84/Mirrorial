// The one update that is under way, or the last one. In a file, because the backend that shows it to the page is replaced meanwhile.
//
//   { kind: 'update' | 'back', from, to, phase, share, startedAt, endedAt, code }
//     phase   waiting loading checking trying changing watching, and at the end done or failed
//     share   of the download that is here, null in every other phase
//     code    why it failed, see errors.js
//
// `by` in the file says who works on it. A power cut leaves a job behind that nobody works on any more.

const fs = require('node:fs/promises');
const os = require('node:os');
const { readState, writeState } = require('./stateFile');

const ENDED = ['done', 'failed'];
const TAKEN_WITHIN = 120; // seconds until the updater has started
const SHARE_STEP = 0.02; // each write wears the card

const bootId = () => fs.readFile('/proc/sys/kernel/random/boot_id', 'utf8').then((text) => text.trim(), () => '');
const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

const isOver = (job) => !job || ENDED.includes(job.phase);
const forPage = (job) => {
  if (!job) return null;
  const { by, ...rest } = job;
  return rest;
};

const createJob = (file) => {
  const read = () => readState(file);
  const change = async (changes) => writeState(file, { ...await read(), ...changes });
  const by = async (pid) => ({ boot: await bootId(), pid, uptime: os.uptime() });

  // For the backend: it only asks for the work.
  const ask = async ({ kind, from, to }) => writeState(file, {
    kind, from, to, phase: 'waiting', share: null, startedAt: new Date().toISOString(), endedAt: null, code: null, by: await by(null),
  });
  // For the updater. When it goes on after a cut, the job can be over already.
  const take = async (names, { isGoingOn = false } = {}) => {
    const job = await read();
    if (!job || (isOver(job) && !isGoingOn)) await ask(names);
    if (!isOver(await read())) await change({ ...(!isGoingOn && names), by: await by(process.pid) });
  };
  const isLost = async () => {
    const job = await read();
    if (isOver(job)) return false;
    const { boot, pid, uptime } = job.by ?? {};
    if (boot !== await bootId()) return true;
    return pid ? !isRunning(pid) : os.uptime() - uptime > TAKEN_WITHIN;
  };

  let shown = 0;
  return {
    ask,
    read,
    take,
    isLost,
    phase: (phase) => { shown = 0; return change({ phase, share: phase === 'loading' ? 0 : null }); },
    share: async (share) => {
      if (share - shown < SHARE_STEP) return;
      shown = share;
      await change({ share: Math.round(share * 100) / 100 });
    },
    //   code  null when it worked
    end: async (code) => {
      if (!isOver(await read())) await change({ phase: code ? 'failed' : 'done', share: null, endedAt: new Date().toISOString(), code });
    },
  };
};

module.exports = { createJob, forPage, isOver };
