import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { qrOf } from '../src/pages/system/qr.js';

// Codes of all thirteen sizes. Two other programs (jsQR and ZBar) have read exactly these, each from a picture of it, and jsQR has
// read every length from 1 to 331. [length of the text, squares on one side, fingerprint]
const READ = [
  [14, 21, '1dcb79c4b9be'], [26, 25, '22e1a96f806b'], [42, 29, '314d485fb2b8'], [62, 33, 'b9b9714db6fd'], [84, 37, 'aff00384317a'],
  [106, 41, '84dde3502467'], [122, 45, 'd10f2db11b78'], [152, 49, 'e02c27827897'], [180, 53, '823a45ec752a'], [213, 57, 'b3f2ae24b162'],
  [214, 61, '3fc91f8085a9'], [251, 61, 'cf0976ccc054'], [252, 65, '0b768c0d63e6'], [287, 65, 'a397b762970f'], [288, 69, '6cfd673708e9'], [331, 69, 'cf81b72b8ee8'],
];
const LETTERS = 'ABCDEFabcdef0123456789-_.~%/:#=&?';
const textOf = (length) => Array.from({ length }, (_, index) => LETTERS[(index * 7 + length * 13) % LETTERS.length]).join('');
const fingerprint = (rows) => createHash('sha1').update(rows.map((row) => row.map(Number).join('')).join('\n')).digest('hex').slice(0, 12);

test('the code for a phone is one that other programs can read, in every size', () => {
  for (const [length, size, expected] of READ) {
    const rows = qrOf(textOf(length));
    assert.equal(rows.length, size, `${length} letters`);
    assert.equal(fingerprint(rows), expected, `${length} letters`);
  }
});

test('an address that is too long for a code gives none', () => {
  assert.equal(qrOf(textOf(332)), null);
});

test('the link for a phone outside has room, also with a long name and a long address', async () => {
  const { linkOf } = await import('../../backend/src/phones/letters.mjs');
  const [secret, key, to] = [43, 87, 22].map((length) => 'a'.repeat(length));
  assert.ok(qrOf(linkOf({ relay: `https://${'a'.repeat(30)}.${'b'.repeat(20)}.example.org`, to, secret, sealKey: key, name: 'ä'.repeat(24), color: '#7cc8f5', isNamed: true })));
});

test('the address of a mirror with a generated access token has room', () => {
  assert.ok(qrOf(`http://192.168.178.123:3000/#access=${'a'.repeat(64)}`));
});
