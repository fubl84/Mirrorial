// Stops, starts and watches the services of the mirror.

const { run, sudo } = require('./commands');

const BACKEND = 'mirror-backend';
const DISPLAY = 'mirror-display';

const MOST_RESTARTS = 3;

const pause = (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });

const ask = async (unit, ...names) => {
  const { stdout } = await run('systemctl', ['show', unit, ...names.map((name) => `--property=${name}`)]);
  return Object.fromEntries(stdout.trim().split('\n').map((line) => line.split('=')));
};
//   -> { state: 'active' | 'inactive' | 'failed' | ..., restarts }. `restarts` counts those that systemd made by itself
const look = async (unit) => {
  const { ActiveState: state, NRestarts } = await ask(unit, 'ActiveState', 'NRestarts');
  return { state, restarts: Number(NRestarts) || 0 };
};
// Whether it should run here. One that has crashed should, and the new version may be the one that helps it. One that is not registered,
// that somebody has switched off, or that somebody has stopped by hand should not.
const isWanted = async (unit) => {
  const { ActiveState: state, LoadState: file, UnitFileState: atStart } = await ask(unit, 'ActiveState', 'LoadState', 'UnitFileState');
  return state === 'active' || (file === 'loaded' && state !== 'inactive' && !['disabled', 'masked'].includes(atStart));
};

const stop = (unit) => sudo('systemctl', 'stop', unit);
// systemd does not start a service again that ended several times within seconds, until it has forgotten that.
const start = async (unit) => {
  await sudo('systemctl', 'reset-failed', unit).catch(() => {});
  await sudo('systemctl', 'start', unit);
};
const restart = async (unit) => {
  await sudo('systemctl', 'reset-failed', unit).catch(() => {});
  await sudo('systemctl', 'restart', unit);
};

// Waits until `check` is true. A service that ends again and again is given up earlier, so the mirror is not dark for long.
//   -> whether it became true
const waitUntil = async (check, { unit, seconds, every }) => {
  const end = performance.now() + seconds * 1000;
  const { restarts: before } = await look(unit);
  while (performance.now() < end) {
    if (await check()) return true;
    const { state, restarts } = await look(unit);
    if (['failed', 'inactive'].includes(state) || restarts >= before + MOST_RESTARTS) return false;
    await pause(every);
  }
  return false;
};

// Whether none of the services ends for this long. A person may restart one, that does not count.
//   -> null, or the unit that did not stay
const watch = async (units, { seconds, every }) => {
  const end = performance.now() + seconds * 1000;
  const before = await Promise.all(units.map(look));
  while (performance.now() < end) {
    await pause(every);
    for (const [index, unit] of units.entries()) {
      const { state, restarts } = await look(unit);
      if (['failed', 'inactive'].includes(state) || restarts > before[index].restarts) return unit;
    }
  }
  return null;
};

module.exports = {
  BACKEND, DISPLAY, isWanted, restart, start, stop, waitUntil, watch,
};
