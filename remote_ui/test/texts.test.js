import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeFormat } from '../src/texts/format.js';
import { TEXTS } from '../src/texts/index.js';

// Where a language needs no shorter word, there is none. The label counts then.
const IS_OPTIONAL = /^\w+\.short$/;
const shapeOf = (value, path = '') => {
  if (typeof value === 'function') return [`${path}(${value.length})`];
  if (typeof value !== 'object') return [path];
  return IS_OPTIONAL.test(path) ? [] : Object.entries(value).flatMap(([key, item]) => shapeOf(item, path ? `${path}.${key}` : key));
};

test('T1: both languages have the same texts with the same number of values in them', () => {
  assert.deepEqual(shapeOf(TEXTS.de).sort(), shapeOf(TEXTS.en).sort());
});

test('no text is empty, and a short word belongs to a label', () => {
  for (const pages of Object.values(TEXTS)) {
    for (const [name, page] of Object.entries(pages)) {
      if (name === 'format') continue;
      for (const [label, words] of Object.entries(page.settings ?? {})) assert.ok(words.trim(), `${name}.${label}`);
      for (const label of Object.keys(page.short ?? {})) assert.ok(page.settings[label], `${name}.short.${label}`);
    }
  }
});

test('a day is written as people say it', () => {
  const now = new Date(2026, 2, 18, 7, 4);
  const [en, de] = [makeFormat('en'), makeFormat('de')];
  assert.equal(en.when(new Date(2026, 2, 17, 19, 20), now), 'Yesterday, 19:20');
  assert.equal(de.when(new Date(2026, 2, 17, 19, 20), now), 'Gestern, 19:20');
  assert.equal(en.when(new Date(2026, 2, 16, 17, 11), now), 'Monday, 17:11');
  assert.equal(de.when(new Date(2026, 1, 3, 9, 5), now), '3. Februar, 09:05');
  assert.equal(en.day('2021-05-04'), '4 May 2021');
  assert.equal(de.list(['Mia', 'Ben']), 'Mia und Ben');
});

test('a label in the middle of a sentence is small in English and stays in German', () => {
  assert.equal(makeFormat('en').inSentence('Birthday'), 'birthday');
  assert.equal(makeFormat('en').inSentence('AI'), 'AI');
  assert.equal(makeFormat('de').inSentence('Geburtstag'), 'Geburtstag');
});
