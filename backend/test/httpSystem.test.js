const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const express = require('express');
const { registerSystemRoutes } = require('../src/system/http');

// The commands for the mirror as a whole, on a device that only writes down what it would do.
const startDevice = async (t, { can = {}, fails = false } = {}) => {
  const commands = [];
  const app = express();
  registerSystemRoutes(app, {
    detect: async () => ({ canReboot: false, canRestartDisplay: false, ...can }),
    run: (command, done) => {
      commands.push(command);
      done(fails ? new Error('sudo: a password is required') : null);
    },
  });
  const server = http.createServer(app);
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => { server.close(resolve); }));
  const ask = async (method, path) => {
    const answer = await fetch(`http://127.0.0.1:${server.address().port}/api/system/${path}`, { method });
    return { status: answer.status, body: await answer.json() };
  };
  return { ask, commands };
};

test('a mirror can restart its picture, restart, and switch itself off', async (t) => {
  const { ask, commands } = await startDevice(t, { can: { canReboot: true, canRestartDisplay: true } });
  for (const command of ['restart-display', 'reboot', 'shutdown']) assert.equal((await ask('POST', command)).status, 200, command);
  assert.deepEqual(commands, ['sudo systemctl restart --no-block mirror-display', 'sudo reboot', 'sudo shutdown -h now']);
});

test('a computer that is no mirror is not restarted, and the page hears why', async (t) => {
  const { ask, commands } = await startDevice(t);
  for (const command of ['restart-display', 'reboot', 'shutdown']) {
    const { status, body } = await ask('POST', command);
    assert.deepEqual([status, body.code], [400, 'not_here'], command);
  }
  assert.deepEqual(commands, []);
});

test('only the three commands exist, also when a name comes from every object', async (t) => {
  const { ask, commands } = await startDevice(t, { can: { canReboot: true } });
  for (const command of ['format-disk', 'constructor', '__proto__', 'reboot;ls']) {
    const { status, body } = await ask('POST', encodeURIComponent(command));
    assert.deepEqual([status, body.code], [400, 'no_such_command'], command);
  }
  assert.deepEqual(commands, []);
});

test('a command that fails is said, and what the system wrote stays in the log', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { ask } = await startDevice(t, { can: { canReboot: true }, fails: true });
  const { status, body } = await ask('POST', 'reboot');
  assert.deepEqual([status, body.code], [500, 'failed']);
  assert.doesNotMatch(JSON.stringify(body), /sudo|password/);
});

test('the page hears which time zone the device itself has', async (t) => {
  const { ask } = await startDevice(t);
  const { body } = await ask('GET', 'capabilities');
  assert.equal(body.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
});
