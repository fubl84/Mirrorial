const test = require('node:test');
const assert = require('node:assert/strict');
const { createSigns, startedAt } = require('../src/runtime/signs');

test('nobody has seen the display before its first question, and then its last one counts', () => {
  let now = Date.parse('2026-03-18T06:01:42.000Z');
  const signs = createSigns({ now: () => now });
  assert.deepEqual(signs.last(), { lastSeenAt: null, shown: null });
  signs.note({ shown: 'ca03d16b' });
  now += 60000;
  signs.note({ shown: '11111111' });
  now += 60000;
  assert.deepEqual(signs.last(), { lastSeenAt: '2026-03-18T06:02:42.000Z', shown: '11111111' });
});

test('the start is counted back from now, because the clock of a Pi is only right some moments after it', () => {
  assert.match(startedAt(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/);
  assert.ok(Math.abs(Date.parse(startedAt()) - (Date.now() - process.uptime() * 1000)) <= 1000);
});
