const test = require('node:test');
const assert = require('node:assert/strict');
const { startPowerManager } = require('../src/system/power');

// The commands of one hour, from 22:30 on, on this kind of computer.
const commandsOf = async (t, { isPi, power }) => {
  const commands = [];
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: new Date(2026, 11, 24, 22, 30) });
  startPowerManager({ readConfig: async () => ({ system: { power } }) }, { detect: async () => ({ isPi }), run: (command) => commands.push(command) });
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

test('a computer that is no Pi is never switched off, whatever the settings say', async (t) => {
  assert.deepEqual(await commandsOf(t, { isPi: false, power: { autoShutdownEnabled: true, autoShutdownTime: '23:00' } }), []);
});
