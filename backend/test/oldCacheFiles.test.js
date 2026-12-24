const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { removeOldCacheFiles } = require('../src/runtime/oldCacheFiles');

const OLD = ['context.json', 'daily-brief-debug.json', 'routing.json', 'transport-live.json', 'travel-time-debug.json'];
const IN_USE = ['brief-live.json', 'brief-seen.json', 'calendar-events.json', 'geocode.json', 'places.json'];

const cacheWith = (t, names) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-old-cache-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  names.forEach((name) => fs.writeFileSync(path.join(dir, name), '{}'));
  return dir;
};

test('the files of earlier versions go, everything else in the cache stays', async (t) => {
  const dir = cacheWith(t, [...OLD, ...IN_USE]);
  const log = [];
  await removeOldCacheFiles(dir, (text) => log.push(text));
  assert.deepEqual(fs.readdirSync(dir).sort(), IN_USE);
  await removeOldCacheFiles(dir, (text) => log.push(text));
  assert.deepEqual(log, [], 'and on the next start there is nothing to say');
});

test('a file that cannot be deleted is logged, and the others still go', async (t) => {
  const dir = cacheWith(t, OLD.slice(1));
  fs.mkdirSync(path.join(dir, OLD[0]));
  const log = [];
  await removeOldCacheFiles(dir, (text) => log.push(text));
  assert.deepEqual(fs.readdirSync(dir), [OLD[0]]);
  assert.equal(log.length, 1);
  assert.match(log[0], /context\.json/);
});
