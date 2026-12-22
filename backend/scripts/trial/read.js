// How well a model reads entries whose right answer is known. The questions, the checks and the masking are those of the
// server, so the numbers are what the mirror would get.

const { createMask } = require('../../src/brief/privacy');
const { buildReadingRequest, readAnswer } = require('../../src/brief/reading');
const { fold } = require('../../src/brief/quotes');
const { membersOf } = require('../../src/brief/who');
const { ENTRIES, NOW, TIME_ZONE, household } = require('./entries');
const { costOf, hasAnswers } = require('./model');

const RUNS = 3;
const PER_CALL = 20;
const TIMEOUT_OF_SERVER_MS = 45000;
// Four new or changed entries a day are a lot for a family. Each is counted as a question of its own, the dearest way.
const NEW_PER_MONTH = 120;

const members = membersOf(household, NOW, TIME_ZONE);
const options = { members, timeZone: TIME_ZONE };
const mask = createMask(members, ENTRIES.flatMap(({ event }) => [event.title, event.description]));
const asked = ENTRIES.map(({ event, right }) => ({
  event,
  right,
  sent: mask({ title: event.title, notes: event.description, location: event.location }),
  owners: household.members.filter(({ calendarIds = [] }) => calendarIds.includes(event.calendarId)).map(({ id }) => id),
}));
const requestFor = (entries) => buildReadingRequest(entries, { members, locale: 'de', timeZone: TIME_ZONE, now: NOW });

const inParts = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size));

// ---- one reading against the right one ----

const isAbout = (thing, right) => fold(thing).includes(fold(right)) || fold(right).includes(fold(thing));
const codesOf = (ids) => ids.map((id) => (id === 'nobody' ? id : `M${members.findIndex((member) => member.id === id) + 1}`));

// -> [{ field, kind, text }], kind: 'right' | 'missed' | 'wrong' | 'nothing' (it said nothing, and that was right)
//   said  what the model answered, before the checks
const judge = ({ right }, reading, said = {}) => {
  const verdicts = [];
  const add = (field, kind, text = '') => verdicts.push({ field, kind, text });
  const saidToo = (value) => (value ? `, the model said ${JSON.stringify(value)}` : '');

  const mostThings = Math.min(3, right.bring.length);
  const found = right.bring.filter((thing) => reading.bring.some((given) => isAbout(given, thing)));
  found.forEach((thing) => add('bring', 'right', thing));
  right.bring.filter((thing) => !found.includes(thing)).slice(0, mostThings - found.length)
    .forEach((thing) => add('bring', 'missed', `${thing}${saidToo([].concat(said.bring ?? []).find((given) => isAbout(`${given}`, thing)))}`));
  const wrong = reading.bring.filter((given) => ![...right.bring, ...right.fine].some((thing) => isAbout(given, thing)));
  wrong.forEach((given) => add('bring', 'wrong', given));
  if (!right.bring.length && !wrong.length) add('bring', 'nothing');

  const [time] = right.meet ?? [null];
  if (reading.meet !== time && reading.meet) add('meet', 'wrong', reading.meet);
  else if (time) add('meet', reading.meet ? 'right' : 'missed', `${time}${reading.meet ? '' : saidToo(said.meet)}`);
  else add('meet', 'nothing');

  if (right.outdoor !== null) {
    if (reading.outdoor && !right.outdoor) add('outdoor', 'wrong', `${said.outdoor_quote}`);
    else if (right.outdoor) add('outdoor', reading.outdoor ? 'right' : 'missed', `${right.outdoor}${reading.outdoor ? '' : saidToo(said.outdoor_quote)}`);
    else add('outdoor', 'nothing');
  }

  const who = codesOf(reading.who);
  const strangers = who.filter((code) => !right.who.split(' ').includes(code));
  if (strangers.length) add('who', 'wrong', `${who.join(' ')} instead of ${right.who || 'nothing'}`);
  else if (who.length) add('who', 'right', who.join(' '));
  else add('who', right.who ? 'missed' : 'nothing', right.who);

  if (reading.namesake && !right.namesake) add('namesake', 'wrong');
  else if (right.namesake) add('namesake', reading.namesake ? 'right' : 'missed', saidToo(said.namesake));
  else add('namesake', 'nothing');
  return verdicts;
};

// ---- the runs ----

const itemsIn = (text) => {
  try {
    const { items } = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    return Array.isArray(items) ? items.filter((item) => item && typeof item === 'object') : [];
  } catch (error) {
    return [];
  }
};

//   model  from createModel()
//   say    (text) -> void, for the progress
const readTrial = async ({ model, say }) => {
  const runs = [];
  const questionOf = async (entries) => {
    const answer = await model.ask(requestFor(entries));
    return { ...answer, readings: readAnswer(answer.text, entries, options), items: itemsIn(answer.text) };
  };

  let isStopped = false;
  for (let number = 1; number <= RUNS && !isStopped; number += 1) {
    const run = { number, verdicts: [], calls: [], failures: [], missing: 0 };
    for (const entries of inParts(asked, PER_CALL)) {
      try {
        const { readings, items, usage, ms, model: used } = await questionOf(entries);
        run.calls.push({ entries: entries.length, usage, ms, cost: costOf(used, usage) });
        entries.forEach((entry, index) => {
          const said = items.find(({ id }) => id === `e${index + 1}`);
          if (!said) run.missing += 1;
          run.verdicts.push(...judge(entry, readings[index], said).map((verdict) => ({ ...verdict, title: entry.event.title })));
        });
      } catch (error) {
        // What was answered until then is paid and worth a look.
        if (error.isFinal && !hasAnswers(model)) throw error;
        run.failures.push(error.message);
        run.missing += entries.length;
        isStopped = error.isFinal;
        if (isStopped) break;
      }
    }
    runs.push(run);
    say(`run ${number} of ${RUNS}: ${run.calls.length} answers, ${(run.calls.reduce((sum, { ms }) => sum + ms, 0) / 1000).toFixed(1)} s${run.failures.length ? `, ${run.failures.length} failed: ${run.failures[0]}` : ''}`);
  }

  if (isStopped) return { runs, single: null, requests: model.requests, isStopped };

  let single = null;
  try {
    const { usage, ms, model: used } = await questionOf(asked.slice(0, 1));
    single = { usage, ms, cost: costOf(used, usage) };
  } catch (error) {
    say(`the question with one entry failed: ${error.message}`);
  }
  return { runs, single, requests: model.requests, isStopped };
};

// ---- the table ----

const percent = (part, whole) => (whole ? (100 * part) / whole : 0);
const show = (value) => `${value.toFixed(1)} %`;
const dollars = (value) => (value === null ? 'price not known' : `$${value.toFixed(5)}`);

const countOf = (verdicts, fields, kind) => verdicts.filter((verdict) => fields.includes(verdict.field) && verdict.kind === kind).length;
const quality = (verdicts, fields) => {
  const [right, missed, wrong, nothing] = ['right', 'missed', 'wrong', 'nothing'].map((kind) => countOf(verdicts, fields, kind));
  return { right, missed, wrong, nothing, found: percent(right, right + missed), wrongShare: percent(wrong, right + wrong) };
};

const sumOf = (calls) => calls.reduce((sum, { usage, cost }) => ({
  inputTokens: sum.inputTokens + usage.inputTokens, outputTokens: sum.outputTokens + usage.outputTokens, cost: cost === null ? null : sum.cost + cost,
}), { inputTokens: 0, outputTokens: 0, cost: 0 });

// -> { rows: [{ mark, what, result, bar, holds }], fields, mistakes, costs }. holds: true | false | null = not known
const summarize = ({ runs, single, requests }) => {
  const verdicts = runs.flatMap((run) => run.verdicts);
  const calls = runs.flatMap((run) => run.calls);
  const failures = runs.flatMap((run) => run.failures);
  const missing = runs.reduce((sum, run) => sum + run.missing, 0);
  const isAnswered = calls.length > 0;

  const reads = quality(verdicts, ['bring', 'meet', 'outdoor']);
  const read = verdicts.filter(({ field }) => field === 'who').length;
  const wrongWho = countOf(verdicts, ['who'], 'wrong');
  const falseNamesakes = countOf(verdicts, ['namesake'], 'wrong');
  const refused = requests.filter(({ status }) => status === 400 || status === 422);
  const slowest = Math.max(0, ...calls.filter(({ entries }) => entries === PER_CALL).map(({ ms }) => ms));
  const month = single && single.cost !== null ? single.cost * NEW_PER_MONTH : null;
  const [first] = requests;

  const rows = [
    { mark: 'RUN-1', what: 'things to take, meeting times, outside', result: `${show(reads.found)} found, ${show(reads.wrongShare)} wrong`, bar: '90 % found, 2 % wrong', holds: isAnswered && reads.found >= 90 && reads.wrongShare <= 2 },
    { mark: 'RUN-2', what: 'who has to go', result: `${wrongWho} wrong of ${read} (${show(percent(wrongWho, read))})`, bar: '1 % wrong', holds: isAnswered && percent(wrongWho, read) <= 1 },
    { mark: 'RUN-3', what: 'a first name of somebody else', result: `${falseNamesakes} false of ${read} (${show(percent(falseNamesakes, read))})`, bar: '1 false of 100', holds: isAnswered && percent(falseNamesakes, read) <= 1 },
    {
      mark: 'RUN-4', what: `effort "${first?.effort ?? 'not sent'}", structured ${first?.structured ? 'yes' : 'no'}`, bar: 'nothing refused',
      result: refused.length ? `${refused.length} of ${requests.length} refused: ${refused[0].refusal.slice(0, 120)}` : `${requests.length} requests, none refused`, holds: isAnswered && !refused.length,
    },
    {
      mark: 'RUN-5', what: `${PER_CALL} entries in one question`, bar: `0 missing, under ${TIMEOUT_OF_SERVER_MS / 1000} s`,
      result: `${missing} missing, slowest ${(slowest / 1000).toFixed(1)} s${failures.length ? `, ${failures.length} questions failed` : ''}`, holds: isAnswered && !missing && slowest < TIMEOUT_OF_SERVER_MS,
    },
    { mark: 'RUN-7', what: `a month with ${NEW_PER_MONTH} new entries`, result: month === null ? 'price not known' : `${(month * 100).toFixed(2)} cents`, bar: 'under 5 cents', holds: month === null ? null : month < 0.05 },
  ];

  const mistakes = new Map();
  verdicts.filter(({ kind }) => ['missed', 'wrong'].includes(kind)).forEach(({ field, kind, title, text }) => {
    const mistake = `${kind.padEnd(6)} ${field.padEnd(8)} "${title}"${text ? `: ${text.replace(/^, /, '')}` : ''}`;
    mistakes.set(mistake, (mistakes.get(mistake) || 0) + 1);
  });
  return {
    rows,
    fields: ['bring', 'meet', 'outdoor', 'who', 'namesake'].map((field) => ({ field, ...quality(verdicts, [field]) })),
    mistakes: [...mistakes].map(([text, times]) => ({ text, times })).sort((a, b) => b.text.localeCompare(a.text)),
    costs: runs.map((run) => ({ number: run.number, ...sumOf(run.calls) })),
  };
};

const tableOf = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => `${row[column]}`.length)));
  return rows.map((row) => row.map((cell, column) => `${cell}`.padEnd(widths[column])).join('  ').trimEnd()).join('\n');
};

const printReading = (summary, say) => {
  const VERDICT = { true: 'holds', false: 'FAILS', null: '?' };
  say(`\n${tableOf([['', 'what', 'result', 'bar', ''], ...summary.rows.map(({ mark, what, result, bar, holds }) => [mark, what, result, bar, VERDICT[holds]])])}`);
  say(`\n${tableOf([
    ['field', 'right', 'missed', 'wrong', 'rightly silent', 'found'],
    ...summary.fields.map(({ field, right, missed, wrong, nothing, found }) => [field, right, missed, wrong, nothing, show(found)]),
  ])}`);
  say(`\n${tableOf([['run', 'tokens in', 'tokens out', 'cost'], ...summary.costs.map(({ number, inputTokens, outputTokens, cost }) => [number, inputTokens, outputTokens, dollars(cost)])])}`);
  say(summary.mistakes.length ? `\nMistakes, and in how many of the ${RUNS} runs. "missed" with words of the model: it found them, and a check refused them.` : '\nNo mistake.');
  summary.mistakes.forEach(({ text, times }) => say(`${times}x ${text}`));
};

module.exports = { asked, judge, printReading, readTrial, summarize, tableOf };
