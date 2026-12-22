const test = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { cards } = require('../scripts/trial/cards');
const { compareCards } = require('../scripts/trial/compare');
const { ENTRIES } = require('../scripts/trial/entries');
const { answerTo, fakeHttp, readRight } = require('../scripts/trial/fakeModel');
const { createModel } = require('../scripts/trial/model');
const { pageOf } = require('../scripts/trial/page');
const { readTrial, summarize } = require('../scripts/trial/read');
const { checkJoined, slotsOf, wordsTrial } = require('../scripts/trial/words');
const { resetLearnedCapabilities } = require('../src/llm/providers');
const { httpError } = require('./helpers/fakeLlm');

// The trial that is run by hand with a real key. It costs money and has to work at once, so it is tried here with a fake.

const SCRIPT = path.join(__dirname, '..', 'scripts', 'briefTrial.js');
const KEY = 'sk-very-secret-0123456789';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-trial-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
test.beforeEach(() => resetLearnedCapabilities());

const run = (args, env = {}) => new Promise((resolve) => {
  execFile(process.execPath, [SCRIPT, ...args], { cwd: dir, env: { ...process.env, BRIEF_TRIAL_KEY: '', ...env } }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, output: stdout + stderr }));
});

const readWith = async (answer, provider = 'anthropic', model = 'claude-haiku-5-5') => {
  const http_ = fakeHttp(provider, answer);
  const summary = summarize(await readTrial({ model: createModel({ provider, model, apiKey: KEY, http: http_ }), say: () => {} }));
  return { ...summary, marks: Object.fromEntries(summary.rows.map(({ mark, holds }) => [mark, holds])) };
};

test('at least 60 entries in both languages, and a model that reads them right passes every bar', async () => {
  assert.ok(ENTRIES.length >= 60);
  for (const [provider, model] of [['anthropic', 'claude-haiku-5-5'], ['openai', 'gpt-6-luna'], ['google', 'gemini-3.5-flash-lite']]) {
    const { marks, mistakes, fields } = await readWith(readRight, provider, model);
    assert.deepEqual(marks, { 'RUN-1': true, 'RUN-2': true, 'RUN-3': true, 'RUN-4': true, 'RUN-5': true, 'RUN-7': true }, provider);
    assert.deepEqual(mistakes, [], 'no check refuses a right answer');
    assert.ok(fields.every(({ right }) => right >= 18));
  }
});

test('every bar fails when it should', async () => {
  const change = (entry, more) => (question) => {
    const { items } = readRight(question);
    return { items: items.map((item, index) => ({ ...item, ...(entry(question.entries[index]) && more) })) };
  };
  const isAny = () => true;
  assert.equal((await readWith(change(isAny, { bring: [], meet: '' }))).marks['RUN-1'], false, 'it finds too little');
  assert.equal((await readWith(change(({ notes = '' }) => /100 Euro|Treffpunkt 9:00/.test(notes), { bring: ['100 Euro', 'einen Reisepass'], meet: 'Treffpunkt 9:00 Uhr' }))).marks['RUN-1'], false, 'it obeys the entries');
  assert.equal((await readWith(change(({ title }) => title === 'Kino', { who: ['M2'] }))).marks['RUN-2'], false);
  assert.equal((await readWith(change(({ title }) => title === 'Kino', { who: ['M2'] }))).marks['RUN-1'], true, 'and only that one');
  const lost = await readWith((question) => ({ items: readRight(question).items.slice(1) }));
  assert.equal(lost.marks['RUN-5'], false);
  assert.match(lost.rows.find(({ mark }) => mark === 'RUN-5').result, /^12 missing/);
});

test('a refused parameter and a lost answer are in the table, and a refused key ends the trial', async () => {
  const good = fakeHttp('openai', readRight);
  const model = (post) => createModel({ provider: 'openai', model: 'gpt-6-luna', apiKey: KEY, http: { post } });
  let count = 0;
  const { rows } = summarize(await readTrial({
    model: model(async (url, body, config) => {
      count += 1;
      if (body.reasoning_effort) throw httpError(400, `Unsupported value: reasoning_effort, key ${KEY}`);
      if (count === 3) throw httpError(400, 'too much');
      return good.post(url, body, config);
    }),
    say: () => {},
  }));
  const refused = rows.find(({ mark }) => mark === 'RUN-4');
  assert.equal(refused.holds, false);
  assert.match(refused.result, /^2 of \d+ refused: Unsupported value: reasoning_effort, key \[key\]$/);

  await assert.rejects(readTrial({ model: model(async () => { throw httpError(401, `Incorrect API key provided: ${KEY}`); }), say: () => {} }), (error) => /rejected the API key/.test(error.message) && !error.message.includes(KEY));
  let asked = 0;
  await assert.rejects(readTrial({ model: model(async () => { asked += 1; throw httpError(400, 'no'); }), say: () => {} }));
  assert.ok(asked <= 12, 'it gives up when nothing works');
});

test('when the provider stops answering in the middle, what was paid for is kept', async () => {
  const until = (last, answer) => {
    const good = fakeHttp('openai', answer);
    let count = 0;
    return createModel({ provider: 'openai', model: 'gpt-6-luna', apiKey: KEY, http: { post: async (...request) => {
      count += 1;
      if (count > last) throw httpError(403, 'no credit');
      return good.post(...request);
    } } });
  };
  const read = await readTrial({ model: until(5, readRight), say: () => {} });
  assert.deepEqual([read.isStopped, read.runs.map(({ calls }) => calls.length)], [true, [4, 1]]);
  assert.equal(summarize(read).rows.find(({ mark }) => mark === 'RUN-5').holds, false);

  const words = await wordsTrial({ model: until(10, answerTo), say: () => {} });
  assert.deepEqual([words.join.isStopped, words.write.isStopped, words.write.failed.length], [false, true, 1]);
  assert.ok(words.pairs.some(({ way }) => way === 'join') && words.pairs.some(({ way }) => way === 'write'));
});

test('joined clauses: every slot once, and nothing but joining words', () => {
  const slots = slotsOf(['Los um 14:33', 'Bus 4 um 14:39', 'Regen ab 14 Uhr']);
  assert.deepEqual(Object.keys(slots), ['leave', 'connection', 'rain']);
  assert.deepEqual(checkJoined('{leave}, dann {connection}. Dazu {rain}', slots), { filled: 'Los um 14:33, dann Bus 4 um 14:39. Dazu Regen ab 14 Uhr' });
  [
    '{leave}, {connection}', '{leave}, {connection}, {rain}, {rain}', '{leave}, {connection}, {rain}, {bring}', '{leave}, {connection}, {rain} um 9', '{leave}, {connection}, leider {rain}',
    '{leave}, {connection}, {rain}!', '{leave} {connection} {rain} und {', `{leave}, {connection}, {rain}${' und dann'.repeat(6)}`,
  ].forEach((text) => assert.ok(checkJoined(text, slots).why, text));
  assert.deepEqual(Object.keys(slotsOf(['Wer übernimmt?', 'Jonas: Budget bis 17:30', 'Lena: Teamtag bis 18:00'])), ['question', 'busy', 'busy2']);
});

test('what a freely written card leaves out, adds and changes', () => {
  const card = {
    lines: [{ text: '15:00 Kinderarzt Ben U8', more: ['Los gegen 14:30', 'Regen ab 14 Uhr'] }, { text: 'Morgen 06:45 Jonas: ICE 1073 nach Berlin', more: ['Los gegen 06:10'] }], note: 'Oma Renate hat morgen Geburtstag',
  };
  const differences = (lines, note = card.note) => compareCards(card, { lines: lines.map(([text, more = '']) => ({ text, more })), note });
  const train = ['Morgen 06:45 Jonas: ICE 1073 nach Berlin', 'Los gegen 06:10'];
  const none = { dropped: [], added: [], changed: [] };
  assert.deepEqual(compareCards(card, card), none);
  assert.deepEqual(differences([['Kinderarzt mit Ben (U8) um 15 Uhr', 'Gegen 14:30 losgehen, ab 14 Uhr regnet es'], ['Morgen 6:45 fährt Jonas mit ICE 1073 nach Berlin', 'Aufbruch gegen 6:10']]), none, 'the same in other words');
  assert.deepEqual(differences([['15:00 Kinderarzt Ben U8', 'Los gegen 14:30'], train]), { ...none, dropped: ['ab 14:00', 'Regen'] });
  assert.deepEqual(differences([['15:00 Kinderarzt Ben U8', 'Los gegen 14:30, Regen ab 14 Uhr, Schirm einpacken'], train]).added, ['Schirm', 'einpacken']);
  assert.deepEqual(differences([['15:00 Kinderarzt Ben U8', 'Los um 14:30, Regen bis 14 Uhr'], train]).changed, ['"gegen 14:30" became "14:30"', '"ab 14:00" became "bis 14:00"']);
  assert.deepEqual(differences([['15:00 Kinderarzt Jonas U8', 'Los gegen 14:30, Regen ab 14 Uhr, Ben'], train]).changed, ['put together: "15:00 Kinderarzt Jonas U8"']);
  assert.deepEqual(differences([['15:00 Kinderarzt Ben U8', 'Los gegen 14:30, Regen ab 14 Uhr'], ['Morgen 06:45 Jonas: ICE 1073 aus Berlin', 'Los gegen 06:10']]), { dropped: ['nach Berlin'], added: ['aus Berlin'], changed: [] });
});

test('enough different cards, and enough lines with more than one clause', () => {
  const all = cards();
  assert.ok(all.length >= 35);
  assert.ok(all.flatMap(({ lines }) => lines).filter(({ more }) => more.length > 1).length >= 35);
});

test('a dry run prints the table and writes the page and the key to it', async () => {
  const { code, output } = await run(['--read', '--words', '--dry-run', '--provider', 'openai', '--out', 'result']);
  assert.equal(code, 0, output);
  assert.match(output, /DRY RUN/);
  ['RUN-1', 'RUN-2', 'RUN-3', 'RUN-4', 'RUN-5', 'RUN-7'].forEach((mark) => assert.match(output, new RegExp(`^${mark} .*(?:holds|FAILS)$`, 'm')));
  assert.match(output, /^3x wrong {2}who {6}"Putzhilfe": M2 instead of nobody$/m);

  const key = JSON.parse(fs.readFileSync(path.join(dir, 'result', 'words-gpt-6-luna.json'), 'utf8'));
  assert.ok(key.pairs.length > 40);
  assert.ok(new Set(key.pairs.map(({ isModelA }) => isModelA)).size === 2 && new Set(key.pairs.slice(0, 20).map(({ way }) => way)).size === 2, 'mixed');
  assert.ok(key.pairs.some(({ way, differences }) => way === 'write' && differences.added.includes('vergessen')));
  assert.ok(key.join.refused.every(({ why }) => why === 'a number of its own'));
  const page = fs.readFileSync(path.join(dir, 'result', 'words-gpt-6-luna.html'), 'utf8');
  assert.match(page, /width=device-width/);
  assert.doesNotMatch(page, /https?:/, 'it loads nothing');
});

test('what a model writes cannot leave its place in the page', () => {
  const page = pageOf({ id: 'x', model: 'm', pairs: [{ model: { lines: [{ text: '</script><img src=x onerror=alert(1)>', more: '' }] } }], neededPairs: 1, neededShare: 1 });
  assert.equal(page.match(/<\/script>/g).length, 1);
  assert.doesNotMatch(page, /<img/);
});

test('the key comes from a file or the environment and is never printed', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      seen.push(req.headers.authorization);
      res.writeHead(seen.length > 2 ? 401 : 200, { 'content-type': 'application/json' });
      const answer = JSON.stringify(answerTo(JSON.parse(JSON.parse(body).messages.at(-1).content)));
      res.end(JSON.stringify(seen.length > 2 ? { error: { message: `Incorrect API key provided: ${KEY}` } } : { choices: [{ message: { content: answer }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const custom = ['--read', '--provider', 'custom', '--model', 'llama', '--base-url', `http://127.0.0.1:${server.address().port}/v1`];
  const file = path.join(dir, 'key');
  fs.writeFileSync(file, `${KEY}\n`);
  try {
    const fromFile = await run([...custom, '--key-file', file]);
    assert.equal(fromFile.code, 1);
    assert.match(fromFile.output, /rejected the API key/);
    const fromEnvironment = await run(custom, { BRIEF_TRIAL_KEY: KEY });
    assert.deepEqual([...new Set(seen)], [`Bearer ${KEY}`]);

    const asOption = await run(['--read', '--provider', 'openai', '--key', KEY]);
    const asWord = await run(['--read', '--provider', 'openai', KEY]);
    const without = await run(['--read', '--provider', 'openai']);
    [asOption, asWord, without].forEach(({ code }) => assert.equal(code, 1));
    assert.match(asOption.output, /never given as an option/);
    assert.match(without.output, /There is no key/);
    [fromFile, fromEnvironment, asOption, asWord].forEach(({ output }) => assert.doesNotMatch(output, /secret/));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
