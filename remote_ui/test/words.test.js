import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parseAst } from 'vite';

// One word for one thing, as the household calls it. What hangs on the mirror is a tile and what takes turns in one is a slide,
// in German too. The words that the page had for them before are in the lists below, with what stands there now.

const SRC = new URL('../src/', import.meta.url);
const word = (words) => new RegExp(`(?<![\\p{L}-])(?:${words})(?!\\p{L})`, 'u');
const NOT_ANY_MORE = {
  de: [
    [word('Teile?|Teilen|Teils'), 'Tile or Slide'],
    [word('Kacheln?|Scheiben?'), 'Tile or Slide'],
    [word('Schieben'), 'Slide, for the transition'],
    [word('Einträgen?|Eintrag'), 'Termin'],
    [word('Überblick'), 'Tagesüberblick'],
    [word('(?:[Dd]er|[Dd]ie|[Ee]iner?|[Kk]einer?|[Jj]eder?|[Dd]ieser?|[Nn]euer) (?:Tile|Slide)'), 'das Tile, das Slide'],
    [/\p{L}(?:tile|slide)|(?:Tile|Slide)s?\p{Ll}{2}/u, 'a hyphen, or another sentence'],
  ],
  en: [
    [word('[Pp]arts?'), 'tile or slide'],
    [word('[Ww]ays?'), 'route'],
    [word('[Ee]ntry|[Ee]ntries|[Aa]ppointments?'), 'event'],
    [word('[Gg]oal'), 'destination'],
    [word('[Bb]rief(?<!(?:[Dd]aily) brief)'), 'daily brief'],
    [/(?<!long-lived )access token/i, 'access code'],
    [word('[Ee]arlier states?'), 'earlier settings'],
  ],
};
// The menu of a phone has no room for the whole word.
const SHORT = ['menuShort.brief'];

// Every sentence of a file, with the keys that lead to it: a text, or the fixed words of a text with values in it.
const sentencesOf = (node, path = []) => {
  if (Array.isArray(node)) return node.flatMap((each) => sentencesOf(each, path));
  if (!node || typeof node !== 'object') return [];
  if (node.type === 'Property') return sentencesOf(node.value, [...path, node.key.name ?? node.key.value]);
  if (node.type === 'Literal') return typeof node.value === 'string' ? [{ key: path.join('.'), text: node.value }] : [];
  if (node.type === 'TemplateLiteral') {
    const inside = node.quasis.map(({ value }) => value.cooked).join('0');
    return [{ key: path.join('.'), text: inside }, ...sentencesOf(node.expressions, path)];
  }
  return Object.entries(node).flatMap(([key, value]) => (key === 'type' ? [] : sentencesOf(value, path)));
};
const wrongIn = (text, language) => NOT_ANY_MORE[language].filter(([old]) => old.test(text)).map(([old, now]) => `${text.match(old)[0]} -> ${now}`);

const FILES = readdirSync(new URL('texts/', SRC)).map((name) => ({ name, language: name.match(/\.(de|en)\.js$/)?.[1] })).filter(({ language }) => language);

for (const { name, language } of FILES) {
  test(`the old words do not come back in ${name}`, () => {
    const sentences = sentencesOf(parseAst(readFileSync(new URL(`texts/${name}`, SRC), 'utf8')));
    assert.ok(sentences.length > 1, 'the sentences are found');
    const found = sentences.filter(({ key }) => !SHORT.includes(key)).flatMap(({ key, text }) => wrongIn(text, language).map((wrong) => `${key}: ${wrong}`));
    assert.deepEqual(found, []);
  });
}

// "Off: nothing leaves the house" under a switch that is on reads as if it were off.
test('the help at a switch does not sound like how it stands now', () => {
  for (const { name } of FILES) {
    const sentences = sentencesOf(parseAst(readFileSync(new URL(`texts/${name}`, SRC), 'utf8')));
    assert.deepEqual(sentences.filter(({ text }) => /(?:^|\. )(?:Aus|An|Off|On): /.test(text)).map(({ key }) => `${name} ${key}`), []);
  }
});

test('the words on the wall are the same', () => {
  const [english, german] = readFileSync(new URL('../../display_app/lib/services/display_preferences.dart', SRC), 'utf8').split("'de': {");
  const wordsOf = (part) => [...part.matchAll(/'\w+': '([^']+)'/g)].map(([, text]) => text);
  assert.ok(wordsOf(english).includes('No tiles yet'));
  assert.deepEqual(wordsOf(english).flatMap((text) => wrongIn(text, 'en')), []);
  assert.deepEqual(wordsOf(german).flatMap((text) => wrongIn(text, 'de')), []);
});

test('it finds the old words and leaves the others alone', () => {
  const old = {
    de: ['Neues Teil', 'Die Teile auf dem Bild', 'Alle Einstellungen dieses Teils', 'Zwischen den Teilen', 'Neue Kachel', 'Schieben', 'Nicht im Überblick', 'Die Tile', 'Neuer Slide', 'eine Tile', 'Smart-Home-Tilegröße', 'Kein Eintrag'],
    en: ['Add a part', 'Parts', '2 ways', 'No entry', 'Not in the brief', 'Access token', 'Earlier states'],
  };
  const right = {
    de: ['das Tile', 'ein Slide', 'kein Tile', 'Neues Tile', 'das letzte Tile', '3 Slides', 'Smart-Home-Tiles', 'Tagesüberblick', 'verschieben', 'Einen Geburtstag eintragen'],
    en: ['a tile', 'Daily brief', 'long-lived access token', 'always', 'party'],
  };
  for (const language of ['de', 'en']) {
    assert.deepEqual(old[language].filter((text) => !wrongIn(text, language).length), []);
    assert.deepEqual(right[language].flatMap((text) => wrongIn(text, language)), []);
  }
});
