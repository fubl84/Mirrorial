import './helpers/zone.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contract } from './helpers/contract.js';
import { startMirror } from './helpers/mirror.js';

// The mirror of the page tests (helpers/mirror.js) stands where the contract says, whatever the backend learns.

test('the mirror of the page tests has the settings of the contract and two earlier states', async (t) => {
  const mirror = await startMirror();
  t.after(() => mirror.close());
  const ask = async (path) => (await fetch(`${mirror.url}api${path}`)).json();
  assert.deepEqual(await ask('/settings'), contract('settings'));
  const { states } = await ask('/history');
  assert.deepEqual(states.map(({ changes }) => changes.map(({ path, kind }) => [path, kind])), [
    ['location', 'lat', 'lon'].map((name) => [`/modules/weather_1/config/${name}`, 'changed']),
    ['label', 'address'].map((name) => [`/household/members/member_3/places/school/${name}`, 'changed']),
    [],
  ]);
});
