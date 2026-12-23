import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import process from 'node:process';

import { STANDARD_COLORS, contrastBetween, isColor, ownColors } from '../src/modules/homeassistant/tileColors.js';
import { GOOD_COLORS } from '../src/ui/goodColors.js';

const CHOICES = Object.values(GOOD_COLORS);
const TONES = ['on', 'off', 'value'];
const parts = ['00', '33', '66', '99', 'cc', 'ff'];
const every = parts.flatMap((red) => parts.flatMap((green) => parts.map((blue) => `#${red}${green}${blue}`)));

test('text and icons are readable on a tile of every colour', () => {
  for (const color of every) {
    for (const tone of TONES) {
      const { ink, accent, badge, top, bottom } = ownColors(color, tone);
      for (const background of [top, bottom, badge]) {
        assert.ok(contrastBetween(ink, background) >= 4.5, `${color} ${tone}: text ${ink} on ${background}`);
        assert.ok(contrastBetween(accent, background) >= 4.5, `${color} ${tone}: icon ${accent} on ${background}`);
      }
    }
  }
});

test('on and off differ clearly in every colour, also for somebody who does not see colours', () => {
  for (const color of [...every, ...CHOICES]) {
    const [on, off] = [ownColors(color, 'on'), ownColors(color, 'off')];
    assert.ok(contrastBetween(on.top, off.top) >= 3, `${color}: ${on.top} and ${off.top}`);
    assert.ok(contrastBetween(on.bottom, off.bottom) >= 2, `${color}: ${on.bottom} and ${off.bottom}`);
  }
});

test('a tile that is on has exactly the chosen colour, unless that is nearly black', () => {
  for (const color of CHOICES) assert.equal(ownColors(color, 'on').top, color);
  assert.notEqual(ownColors('#000000', 'on').top, '#000000');
});

test('only a colour as the settings know it is one', () => {
  for (const color of ['#3b82f6', '#3B82F6']) assert.equal(isColor(color), true, color);
  for (const color of ['', undefined, null, 'blue', '#fff', '#12345g', '3b82f6', ' #3b82f6', 5]) assert.equal(isColor(color), false, String(color));
});

// The display works the colours out by itself. Its test reads the same file.
//   UPDATE_SNAPSHOT=1 node --test   writes it anew. Read the difference then.
test('the display and the preview have the same colours', () => {
  const file = new URL('../../display_app/test/ha_tiles.json', import.meta.url);
  const shared = JSON.parse(fs.readFileSync(file, 'utf8'));
  const samples = ['#000000', '#ffffff', '#0a0a2a', '#808080', '#fffbeb', '#7f1d1d', '#123456', ...CHOICES];
  const now = {
    standard: STANDARD_COLORS,
    own: Object.fromEntries(samples.map((color) => [color, Object.fromEntries(TONES.map((tone) => [tone, ownColors(color, tone)]))])),
  };
  if (process.env.UPDATE_SNAPSHOT === '1') {
    fs.writeFileSync(file, `${JSON.stringify({ ...shared, ...now }, null, 2)}\n`);
  } else {
    assert.deepEqual({ standard: shared.standard, own: shared.own }, now);
  }
});
