const test = require('node:test');
const assert = require('node:assert/strict');

const { formatLocalTime, getLocalDateKey, zonedWallTimeToMs } = require('../src/time/zone');
const { ianaFromWindows } = require('../src/time/windowsZones');

const iso = (ms) => new Date(ms).toISOString();
const at = (year, month, day, hour, minute, zone) => zonedWallTimeToMs({ year, month, day, hour, minute }, zone);

test('winter and summer offsets are applied correctly', () => {
  assert.equal(iso(at(2026, 1, 15, 9, 0, 'Europe/Berlin')), '2026-01-15T08:00:00.000Z', 'CET is UTC+1');
  assert.equal(iso(at(2026, 7, 15, 9, 0, 'Europe/Berlin')), '2026-07-15T07:00:00.000Z', 'CEST is UTC+2');
  assert.equal(iso(at(2026, 4, 15, 9, 0, 'America/New_York')), '2026-04-15T13:00:00.000Z', 'EDT is UTC-4');
  assert.equal(iso(at(2026, 12, 15, 9, 0, 'America/New_York')), '2026-12-15T14:00:00.000Z', 'EST is UTC-5');
  assert.equal(iso(at(2026, 4, 15, 9, 0, 'Asia/Kolkata')), '2026-04-15T03:30:00.000Z', 'half-hour zone');
  assert.equal(iso(at(2026, 4, 15, 9, 0, 'UTC')), '2026-04-15T09:00:00.000Z');
});

test('the result does not depend on the zone of the machine running the code', () => {
  // The same wall time in the same zone must be the same instant everywhere; it is computed with Intl only.
  const first = at(2026, 4, 15, 9, 0, 'Europe/Berlin');
  const original = process.env.TZ;
  process.env.TZ = 'Pacific/Auckland';
  const second = at(2026, 4, 15, 9, 0, 'Europe/Berlin');
  process.env.TZ = original;
  assert.equal(first, second);
});

test('a wall time that is skipped in spring moves forward by the gap', () => {
  // Berlin, 29 March 2026: 02:00 -> 03:00. 02:30 does not exist.
  assert.equal(iso(at(2026, 3, 29, 2, 30, 'Europe/Berlin')), '2026-03-29T01:30:00.000Z', '02:30 reads as 03:30 CEST');
  assert.equal(iso(at(2026, 3, 29, 1, 59, 'Europe/Berlin')), '2026-03-29T00:59:00.000Z');
  assert.equal(iso(at(2026, 3, 29, 3, 0, 'Europe/Berlin')), '2026-03-29T01:00:00.000Z');
});

test('a wall time that happens twice in autumn takes the first occurrence', () => {
  // Berlin, 25 October 2026: 03:00 CEST -> 02:00 CET. 02:30 happens twice.
  assert.equal(iso(at(2026, 10, 25, 2, 30, 'Europe/Berlin')), '2026-10-25T00:30:00.000Z', 'the CEST one');
  assert.equal(iso(at(2026, 10, 25, 1, 30, 'Europe/Berlin')), '2026-10-24T23:30:00.000Z');
  assert.equal(iso(at(2026, 10, 25, 3, 30, 'Europe/Berlin')), '2026-10-25T02:30:00.000Z', 'after the change: CET');
});

test('the date rolls over correctly near midnight', () => {
  assert.equal(iso(at(2026, 4, 15, 0, 30, 'Europe/Berlin')), '2026-04-14T22:30:00.000Z');
  assert.equal(iso(at(2026, 4, 15, 23, 30, 'Pacific/Auckland')), '2026-04-15T11:30:00.000Z');
});

test('repeated lookups of a zone name give the same answer (the zone check is cached)', () => {
  const first = at(2026, 4, 15, 9, 0, 'Europe/Berlin');
  for (let index = 0; index < 50; index += 1) {
    assert.equal(at(2026, 4, 15, 9, 0, 'Europe/Berlin'), first);
    assert.equal(at(2026, 4, 15, 9, 0, 'Mars/Olympus'), null);
  }
  // Many different bogus names (a hostile feed) must neither throw nor change the answer for a real zone.
  for (let index = 0; index < 500; index += 1) {
    assert.equal(at(2026, 4, 15, 9, 0, `Nowhere/Zone${index}`), null);
  }
  assert.equal(at(2026, 4, 15, 9, 0, 'Europe/Berlin'), first);
});

test('an unknown or empty zone returns null instead of guessing', () => {
  assert.equal(at(2026, 4, 15, 9, 0, 'Mars/Olympus'), null);
  assert.equal(at(2026, 4, 15, 9, 0, ''), null);
  assert.equal(at(2026, 4, 15, 9, 0, undefined), null);
  // Windows names are translated by ianaFromWindows() while a feed is read; here they are no zone.
  assert.equal(at(2026, 4, 15, 9, 0, 'W. Europe Standard Time'), null);
});

test('Windows zone names lead to IANA zones, anything else to null', () => {
  assert.equal(ianaFromWindows('Eastern Standard Time'), 'America/New_York');
  assert.equal(ianaFromWindows('W. Europe Standard Time'), 'Europe/Berlin');
  assert.equal(ianaFromWindows('India Standard Time'), 'Asia/Calcutta');
  assert.equal(ianaFromWindows('Europe/Berlin'), null);
  assert.equal(ianaFromWindows('constructor'), null);
  assert.equal(ianaFromWindows(undefined), null);
});

test('formatting dates is cheap: 10,000 times and 10,000 day keys, across zones, each within 200 ms', () => {
  const start = Date.parse('2026-03-17T22:30:00Z');
  const zones = ['Europe/Berlin', 'America/New_York'];
  const elapsed = (format) => {
    const began = performance.now();
    for (let index = 0; index < 10000; index += 1) {
      format(start + (index * 60000), zones[index % zones.length]);
    }
    return performance.now() - began;
  };
  [formatLocalTime, getLocalDateKey].forEach((format) => {
    const ms = Math.min(elapsed(format), elapsed(format), elapsed(format)); // the best of three: another program may take the computer away for a moment
    assert.ok(ms < 200, `${format.name}: ${Math.round(ms)} ms`);
  });
  assert.equal(formatLocalTime(start, 'Europe/Berlin'), '23:30');
  assert.equal(formatLocalTime(start, 'America/New_York'), '18:30');
  assert.equal(getLocalDateKey(start + 3600000, 'Europe/Berlin'), '2026-03-18');
  assert.equal(getLocalDateKey(start + 3600000, 'America/New_York'), '2026-03-17');
  assert.equal(formatLocalTime(start, 'Mars/Olympus'), '22:30', 'an unknown zone is read as UTC');
});
