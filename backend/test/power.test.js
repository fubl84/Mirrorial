const test = require('node:test');
const assert = require('node:assert/strict');
const { startPowerManager } = require('../src/system/power');

// The commands of one hour on this kind of computer.
//   from  the first minute, 22:30 of the device itself when nobody says another one
//   runs  how long the device is on by then, in seconds
const commandsOf = async (t, { isPi, power, scenes, timezone = '', from = new Date(2026, 11, 24, 22, 30), runs = 3600 }) => {
  const commands = [];
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: from });
  const uptime = () => runs + (Date.now() - from) / 1000;
  startPowerManager({ readConfig: async () => ({ system: { power, timezone }, scenes }) }, { detect: async () => ({ isPi }), run: (command) => commands.push(command), uptime });
  for (let minute = 0; minute < 60; minute += 1) {
    t.mock.timers.tick(60000);
    await new Promise((resolve) => { setImmediate(resolve); });
  }
  t.mock.timers.reset();
  return commands;
};

test('the mirror switches itself off at its time, once', async (t) => {
  assert.deepEqual(await commandsOf(t, { isPi: true, power: { autoShutdownEnabled: true, autoShutdownTime: '23:00' } }), ['sudo shutdown -h now']);
  assert.deepEqual(await commandsOf(t, { isPi: true, power: { autoShutdownEnabled: false, autoShutdownTime: '23:00' } }), []);
});

test('it does so also while a time of day is shown for one hour', async (t) => {
  const scenes = { enabled: true, now: { scene: 'day', until: new Date(2026, 11, 24, 23, 25).toISOString() } };
  assert.deepEqual(await commandsOf(t, { isPi: true, power: { autoShutdownEnabled: true, autoShutdownTime: '23:00' }, scenes }), ['sudo shutdown -h now']);
});

test('a computer that is no Pi is never switched off, whatever the settings say', async (t) => {
  assert.deepEqual(await commandsOf(t, { isPi: false, power: { autoShutdownEnabled: true, autoShutdownTime: '23:00' } }), []);
});

test('the time is the one on the wall, also when the device stands in another zone', async (t) => {
  const power = { autoShutdownEnabled: true, autoShutdownTime: '23:00' };
  const elevenIn = { 'Europe/Berlin': '2026-12-24T22:00Z', 'America/New_York': '2026-12-25T04:00Z' };
  for (const [timezone, eleven] of Object.entries(elevenIn)) {
    const before = (minutes) => new Date(Date.parse(eleven) - minutes * 60000);
    assert.deepEqual(await commandsOf(t, { isPi: true, power, timezone, from: before(30) }), ['sudo shutdown -h now'], timezone);
    assert.deepEqual(await commandsOf(t, { isPi: true, power, timezone, from: before(120) }), [], timezone);
  }
});

test('a timer that comes late steps over no evening', async (t) => {
  const commands = [];
  let look;
  t.mock.method(globalThis, 'setInterval', (action, every) => { look = { action, every }; });
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 24, 22, 20) });
  const power = { autoShutdownEnabled: true, autoShutdownTime: '23:00' };
  startPowerManager({ readConfig: async () => ({ system: { power, timezone: '' } }) }, { detect: async () => ({ isPi: true }), run: (command) => commands.push(command), uptime: () => 3600 });
  // On a busy device every look comes a second and a half late. Once a minute would be 22:59:58 and then 23:01:00.
  for (let time = 0; time < 3600_000; time += look.every + 1500) {
    t.mock.timers.tick(look.every + 1500);
    await look.action();
  }
  assert.equal(commands.length, 1);
});

test('a mirror that was just switched on stays on, although its clock still says when it was switched off', async (t) => {
  const power = { autoShutdownEnabled: true, autoShutdownTime: '23:00' };
  for (const seconds of [0, 20, 50]) {
    assert.deepEqual(await commandsOf(t, { isPi: true, power, from: new Date(2026, 11, 24, 23, 0, seconds - 20), runs: 25 }), []);
  }
});
