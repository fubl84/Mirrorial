// What is new in each version, for people at home. It stands in CHANGELOG.md and, in German, in CHANGELOG.de.md:
//
//   ## 2.3.0 (30 December 2026)
//   **Title.** text              one paragraph for each thing
//
//   -> [{ version, date: '2026-12-30', de: [{ title, text }], en: [...] }], the newest first. Plain texts, without the marks of Markdown

const fs = require('node:fs/promises');
const path = require('node:path');

const FILES = { de: 'CHANGELOG.de.md', en: 'CHANGELOG.md' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const HEADING = /^## (\d+\.\d+\.\d+) \((\d{1,2}) ([A-Z][a-z]+) (\d{4})\)$/;
const TITLE = /^\*\*([^*]+?)[.:]?\*\*\s*/;

const plain = (text) => text.replace(/\*\*?([^*]+)\*\*?/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\s*\n\s*/g, ' ').trim();
const thingOf = (paragraph) => ({ title: plain(TITLE.exec(paragraph)?.[1] ?? ''), text: plain(paragraph.replace(TITLE, '')) });

//   -> [{ version, date, things: [{ title, text }] }]
const readChangelog = (text) => text.split(/^(?=## )/m).flatMap((part) => {
  const [heading, ...paragraphs] = part.split(/\n\s*\n/).map((each) => each.trim()).filter(Boolean);
  const [, version, day, month, year] = HEADING.exec(heading ?? '') ?? [];
  if (!version) return [];
  const date = [year, MONTHS.indexOf(month) + 1, day].map((each) => `${each}`.padStart(2, '0')).join('-');
  return [{ version, date, things: paragraphs.map(thingOf) }];
});

//   folder  of a version. A language whose file is missing has nothing to say
const readNews = async (folder) => {
  const [de, en] = await Promise.all([FILES.de, FILES.en].map(async (name) => readChangelog(await fs.readFile(path.join(folder, name), 'utf8').catch(() => ''))));
  const thingsIn = (list, wanted) => list.find(({ version }) => version === wanted)?.things ?? [];
  return en.map(({ version, date, things }) => ({ version, date, de: thingsIn(de, version), en: things }));
};

module.exports = { FILES, readChangelog, readNews };
