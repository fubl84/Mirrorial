import './helpers/zone.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { DARK, LIGHT, MAIN, PAIRS } from '../phone/colors.js';
import { now, setByRelay } from '../phone/clock.js';
import { LASTS, endOf } from '../phone/times.js';
import { contrastBetween } from '../src/modules/homeassistant/tileColors.js';

// What the page for the phones has twice, because the phone is somewhere else than the mirror. The page itself is in pages/phone.test.js.

const { LASTS: LASTS_AT_HOME, endsFrom } = createRequire(import.meta.url)('../../backend/src/notes/times.js');

test('a note from outside lasts as long as one from home', () => {
  assert.deepEqual([...LASTS].sort(), [...LASTS_AT_HOME].sort());
  // An evening, just before midnight, and the two nights in which the clocks are changed.
  for (const time of ['2026-03-18T18:12:00Z', '2026-03-18T22:59:00Z', '2026-03-28T20:00:00Z', '2026-10-24T20:00:00Z', '2026-10-25T00:30:00Z'].map(Date.parse)) {
    assert.deepEqual(Object.fromEntries(LASTS.map((lasts) => [lasts, endOf(lasts, time)])), Object.fromEntries(LASTS.map((lasts) => [lasts, endsFrom(time, 'Europe/Berlin')[lasts]])), new Date(time).toISOString());
  }
});

test('every colour of the phone page can be read by day and in the dark', () => {
  for (const [name, colors] of Object.entries({ LIGHT, DARK })) {
    const weak = PAIRS.map(([color, behind, least]) => [`${name}: ${color} on ${behind}`, contrastBetween(colors[color], colors[behind]), least]).filter(([, contrast, least]) => contrast < least);
    assert.deepEqual(weak, []);
  }
  assert.ok(contrastBetween(MAIN.ink, MAIN.behind) >= 4.5);
});

test('the clock of the relay counts when the one of the phone is wrong', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T12:00:00Z') });
  setByRelay('Wed, 18 Mar 2026 12:00:20 GMT');
  assert.equal(now(), Date.now(), 'a slow answer is no wrong clock');
  setByRelay('Wed, 18 Mar 2026 15:00:00 GMT');
  assert.equal(new Date(now()).toISOString(), '2026-03-18T15:00:00.000Z');
  setByRelay(null);
  setByRelay('rubbish');
  assert.equal(new Date(now()).toISOString(), '2026-03-18T15:00:00.000Z');
});

test('phone and mirror have the same encryption, to the last digit of the version', () => {
  const versionIn = (folder) => {
    const [{ dependencies, devDependencies }, { packages }] = ['package.json', 'package-lock.json'].map((name) => JSON.parse(readFileSync(new URL(`../../${folder}/${name}`, import.meta.url), 'utf8')));
    return [{ ...dependencies, ...devDependencies }.hpke, packages['node_modules/hpke'].integrity];
  };
  assert.deepEqual(versionIn('remote_ui'), versionIn('backend'));
  assert.match(versionIn('backend')[0], /^\d+\.\d+\.\d+$/);
});
