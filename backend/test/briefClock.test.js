const test = require('node:test');
const assert = require('node:assert/strict');

const { extractClockTimes } = require('../src/brief/clock');

test('extractClockTimes understands 24h, 12h and German notations', () => {
  assert.deepEqual(extractClockTimes('um 14:30 und 9:05'), ['14:30', '09:05']);
  assert.deepEqual(extractClockTimes('2:30 pm'), ['14:30']);
  assert.deepEqual(extractClockTimes('12 am und 12 pm'), ['00:00', '12:00']);
  assert.deepEqual(extractClockTimes('um 14.30 Uhr'), ['14:30']);
  assert.deepEqual(extractClockTimes('gegen 9 Uhr'), ['09:00']);
  assert.deepEqual(extractClockTimes('Preis 14.30 Euro, Version 2.5, 25:99'), []);
});
