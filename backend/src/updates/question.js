// Asks the update server once a day what the newest version is, and remembers the answer over a restart.

const { codeOf } = require('./errors');
const { readLatest } = require('./latest');
const { askLatest } = require('./server');
const { readState, writeState } = require('./stateFile');

const MINUTE = 60 * 1000;
const FIRST_LOOK = 5 * MINUTE; // after the start. By then a Pi has its Wi-Fi, and the time from the internet
const LOOKS_EVERY = 10 * MINUTE;
const A_DAY = 24 * 60 * MINUTE;
const AFTER_SILENCE = 60 * MINUTE; // a mirror that is on for some hours in the evening should not wait for the next day

//   isAllowed  () -> Promise, whether the setting says that it may ask by itself
const createQuestion = ({ file, server, keys, isAllowed, now = () => Date.now(), log = console.error }) => {
  //   askedAt   when the last answer came that counts
  //   triedAt   when it was last asked, with or without an answer
  //   problem   why the last question brought nothing
  //   text      latest.json as it came. Its signature is checked again when it is read from the disk
  let known = { askedAt: null, triedAt: null, problem: null, text: null };
  let latest = null;
  const reading = readState(file).then((stored) => {
    if (!stored || Number.isNaN(Date.parse(stored.triedAt))) return;
    known = stored;
    latest = known.text && readLatest(known.text, keys);
  }).catch((error) => log(`[updates] ${error.message}`));

  const askNow = async () => {
    await reading;
    try {
      const text = await askLatest(server);
      latest = readLatest(text, keys);
      const time = new Date(now()).toISOString();
      known = { askedAt: time, triedAt: time, problem: null, text };
    } catch (error) {
      log(`[updates] ${error.message}`);
      // The last good answer still counts.
      const problem = ['not_signed', 'unreadable'].includes(codeOf(error)) ? codeOf(error) : 'network';
      known = { ...known, triedAt: new Date(now()).toISOString(), problem };
    }
    await writeState(file, known).catch((error) => log(`[updates] The answer was not kept: ${error.message}`));
  };

  // Two that ask at the same time get one answer.
  let running = null;
  const ask = () => {
    running ??= askNow().finally(() => { running = null; });
    return running;
  };

  const look = async () => {
    await reading;
    const age = Math.abs(now() - Date.parse(known.triedAt)); // the clock can have been wrong
    const isDue = !known.triedAt || age >= (known.problem === 'network' ? AFTER_SILENCE : A_DAY);
    if (isDue && await isAllowed()) await ask();
  };
  const start = () => {
    const again = () => look().catch((error) => log(`[updates] ${error.message}`));
    setTimeout(again, FIRST_LOOK);
    setInterval(again, LOOKS_EVERY);
  };

  //   -> { askedAt, problem, latest }
  const read = async () => {
    await reading;
    return { askedAt: known.askedAt, problem: known.problem, latest };
  };

  return { ask, look, read, start };
};

module.exports = { createQuestion };
