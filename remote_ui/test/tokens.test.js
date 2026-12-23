import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastBetween } from '../src/modules/homeassistant/tileColors.js';
import { COLORS, PAIRS } from '../src/ui/tokens.js';

test('A11: every colour can be read on everything that it stands on', () => {
  const weak = PAIRS.map(([color, behind, least]) => [`${color} on ${behind}`, contrastBetween(COLORS[color], COLORS[behind]), least]).filter(([, contrast, least]) => contrast < least);
  assert.deepEqual(weak, []);
});
