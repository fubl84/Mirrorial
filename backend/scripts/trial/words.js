// Whether a model writes the card better than the software. Two ways are tried:
//   join   the model puts the finished clauses of one line together and may only add joining words
//   write  the model gets the finished card and may write it anew, in three lines at most
// A person compares both with the text of the software without knowing which is which (page.js).

const { randomInt } = require('node:crypto');
const { cards } = require('./cards');
const { compareCards } = require('./compare');
const { costOf, hasAnswers } = require('./model');

const LINES_PER_CALL = 10;
const MOST_PAIRS = 35; // of each way, so that a person gets to the end
const NEEDED_PAIRS = 30;
const NEEDED_SHARE = 60; // per cent

// ---- join ----

const JOIN_SYSTEM = `You join the finished clauses of one line on a family's hallway mirror. People read it in one second from two metres.

You get lines. Each line has slots. A slot is a finished clause that the software fills in, for example {leave} becomes "Los gegen 14:30".
Write one short text per line that puts the slots together.

- Use every slot of the line exactly once, written as {name}.
- Write no names, no places, no numbers and no times. They are in the slots.
- Add nothing that the slots do not say: no advice, no reason, no feeling. Do not say that one slot causes another.
- Never say that something is missing or not known.
- At most 8 words besides the slots, in the language given in "language".
- If you cannot make it better than the draft, return an empty text. That is a good answer.

Answer with JSON only, in this shape:
{"lines":[{"key":"line1","text":""}]}`;

const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const text = { type: 'string' };
const JOIN_SCHEMA = object({ lines: { type: 'array', items: object({ key: text, text }) } });

// What a clause of the German card is about: [how it is written, slot, what the model is told].
const SLOTS = [
  [/^(?:Los |Jetzt los)/, 'leave', 'when to leave'],
  [/^Treffen um /, 'meet', 'when people meet'],
  [/^Mitnehmen: /, 'bring', 'what to take along'],
  [/^(?:Regen|Schnee)/, 'rain', 'when it rains or snows'],
  [/^Neu: \d/, 'moved', 'the new time of the entry'],
  [/statt/, 'delay', 'how late the train is'],
  [/Gleis/, 'platform', 'the platform'],
  [/^Wer /, 'question', 'the question who can do it'],
  [/^Überschneidet/, 'clash', 'what happens at the same time'],
  [/^\p{Lu}\p{L}+: .* bis /u, 'busy', 'until when somebody is busy'],
  [/^Bis /, 'end', 'until when it lasts'],
  [/ um \d\d:\d\d$/, 'connection', 'which bus or train'],
  [/^(?:Glätte|Glatteis|Nebel|Gewitter|Sturm|Wind)/, 'road', 'what the weather does to the roads'],
  [/./, 'more', 'one more thing that is true'],
];

const slotsOf = (clauses) => {
  const slots = {};
  clauses.forEach((clause) => {
    const [, name, what] = SLOTS.find(([pattern]) => pattern.test(clause));
    const count = Object.keys(slots).filter((other) => other.startsWith(name)).length;
    slots[count ? `${name}${count + 1}` : name] = { clause, what };
  });
  return slots;
};

const asOnTheMirror = (clauses) => clauses.join(' · ').replaceAll('? · ', '? ');

const JOINING = new Set(['und', 'dann', 'ab', 'um', 'noch', 'dazu', 'außerdem', 'and', 'then', 'also', 'plus']);
const LONGEST = 90; // characters

// -> { filled } or { why }
const checkJoined = (joined, slots) => {
  const used = [...joined.matchAll(/\{([^{}]*)\}/g)].map(([, name]) => name);
  const between = joined.replace(/\{[^{}]*\}/g, ' ');
  if (used.length !== new Set(used).size || Object.keys(slots).some((name) => !used.includes(name)) || used.some((name) => !slots[name])) return { why: 'not every slot exactly once' };
  if (/\d/.test(between)) return { why: 'a number of its own' };
  const word = between.toLowerCase().match(/[\p{L}]+/gu)?.find((each) => !JOINING.has(each));
  if (word) return { why: `the word "${word}"` };
  if (/[^\p{L}\s.,;:·–-]/u.test(between)) return { why: 'a sign that nobody asked for' };
  const filled = joined.replace(/\{([^{}]*)\}/g, (_, name) => slots[name].clause).trim();
  return filled.length > LONGEST ? { why: `${filled.length} characters` } : { filled };
};

// ---- write ----

const WRITE_SYSTEM = `You write the card on a family's hallway mirror. People read it in two seconds from two metres.

You get the finished card. Everything on it is checked and true. You may write it anew so that it reads better: put lines together, change their order, use other words.

- At most 3 lines. A line has a "text" of at most 50 characters, and "more", a second row in small letters of at most 80 characters. "more" may be empty.
- "note" is one quiet sentence below the lines, or empty.
- Keep every time, name, place and number, and everything that somebody has to do or to take along. A time stays with the thing it belongs to.
- "gegen" and "etwa" say that a time is only roughly known, "statt" names the old time. Keep that.
- Add nothing: no advice, no reason, no feeling, no greeting. Do not say that one thing causes another.
- Never say that something is missing or not known.
- Write in the language given in "language".
- If you cannot make it better, return the card as it is. That is a good answer.

Answer with JSON only, in this shape:
{"lines":[{"text":"","more":""}],"note":""}`;

const WRITE_SCHEMA = object({ lines: { type: 'array', items: object({ text, more: text }) }, note: text });

const drawn = ({ lines, note }) => ({ lines: lines.map((line) => ({ text: line.text, more: asOnTheMirror(line.more) })), note });

// ---- the runs ----

const parse = (answer, isRight) => {
  try {
    const value = JSON.parse(answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    return isRight(value) ? value : null;
  } catch (error) {
    return null;
  }
};
const isText = (value) => typeof value === 'string';
const isJoined = (value) => Array.isArray(value?.lines) && value.lines.every((line) => isText(line?.key) && isText(line?.text));
const isWritten = (value) => Array.isArray(value?.lines) && value.lines.every((line) => isText(line?.text) && isText(line?.more)) && isText(value.note);

const NONE = { dropped: [], added: [], changed: [] };

// Every way: { pairs: [{ way, name, software, model, differences }], same, empty, refused: [{ name, text, why }], failed: [why], cost, calls }
const newResult = () => ({ pairs: [], same: 0, empty: 0, refused: [], failed: [], cost: 0, calls: 0, isStopped: false });

const asking = (model, result) => async (question, isRight) => {
  try {
    const answer = await model.ask(question);
    const cost = costOf(answer.model, answer.usage);
    result.calls += 1;
    result.cost = cost === null || result.cost === null ? null : result.cost + cost;
    const value = parse(answer.text, isRight);
    if (!value) result.failed.push('an answer in another shape');
    return value;
  } catch (error) {
    // What was answered until then is paid and worth a look.
    if (error.isFinal && !hasAnswers(model)) throw error;
    result.isStopped = error.isFinal;
    result.failed.push(error.message);
    return null;
  }
};

const joinTrial = async ({ model, say, all }) => {
  const result = newResult();
  const ask = asking(model, result);
  const lines = all.flatMap(({ name, lines: own }) => own.filter(({ more }) => more.length > 1).map((line) => ({ name, line, slots: slotsOf(line.more) })))
    .filter(({ line }, index, list) => list.findIndex((other) => JSON.stringify(other.line) === JSON.stringify(line)) === index);
  for (let from = 0; from < lines.length && !result.isStopped; from += LINES_PER_CALL) {
    const part = lines.slice(from, from + LINES_PER_CALL);
    const question = part.map(({ slots }, index) => ({
      key: `line${index + 1}`,
      slots: Object.fromEntries(Object.entries(slots).map(([name, { what }]) => [name, what])),
      draft: Object.keys(slots).map((name) => `{${name}}`).join(' · ').replace('{question} · ', '{question} '),
    }));
    const answer = await ask({ system: JOIN_SYSTEM, prompt: JSON.stringify({ language: 'de', lines: question }), schema: JOIN_SCHEMA }, isJoined);
    part.forEach(({ name, line, slots }, index) => {
      if (!answer) return;
      const joined = answer.lines.find(({ key }) => key === `line${index + 1}`)?.text.trim() ?? '';
      if (!joined) {
        result.empty += 1;
        return;
      }
      const { filled, why } = checkJoined(joined, slots);
      const software = asOnTheMirror(line.more);
      if (why) result.refused.push({ name, text: joined, why });
      else if (filled === software) result.same += 1;
      else result.pairs.push({ way: 'join', name, software: { lines: [{ text: line.text, more: software }], note: '' }, model: { lines: [{ text: line.text, more: filled }], note: '' }, differences: NONE });
    });
  }
  say(`join: ${result.isStopped ? 'stopped early' : `${lines.length} lines asked`}, ${result.pairs.length} pairs`);
  return result;
};

const writeTrial = async ({ model, say, all }) => {
  const result = newResult();
  const ask = asking(model, result);
  for (const [index, card] of all.entries()) {
    if (result.isStopped) break;
    if (index && index % 20 === 0) say(`write: ${index} of ${all.length} cards`);
    const software = drawn(card);
    const answer = await ask({ system: WRITE_SYSTEM, prompt: JSON.stringify({ language: 'de', ...software }), schema: WRITE_SCHEMA }, isWritten);
    if (!answer) continue;
    const written = { lines: answer.lines.map(({ text: first, more }) => ({ text: first.trim(), more: more.trim() })).filter((line) => line.text || line.more), note: answer.note.trim() };
    if (written.lines.length > 3) result.refused.push({ name: card.name, text: JSON.stringify(written.lines), why: `${written.lines.length} lines` });
    else if (JSON.stringify(written) === JSON.stringify(software)) result.same += 1;
    else result.pairs.push({ way: 'write', name: card.name, software, model: written, differences: compareCards(card, written) });
  }
  say(`write: ${result.isStopped ? 'stopped early' : `${all.length} cards asked`}, ${result.pairs.length} pairs`);
  return result;
};

const shuffled = (list) => {
  const rest = [...list];
  return list.map(() => rest.splice(randomInt(rest.length), 1)[0]);
};

// -> { join, write, pairs }. pairs: in the order in which a person sees them, each with isModelA
const wordsTrial = async ({ model, say }) => {
  const all = cards();
  const join = await joinTrial({ model, say, all });
  const write = await writeTrial({ model, say, all });
  const pairs = shuffled([join, write].flatMap((result) => shuffled(result.pairs).slice(0, MOST_PAIRS))).map((pair, index) => ({ id: index + 1, isModelA: randomInt(2) === 1, ...pair }));
  return { join, write, pairs };
};

const hasDifference = ({ differences }) => Object.values(differences).some((list) => list.length);

const printWords = ({ join, write }, say) => {
  [['join', join], ['write', write]].forEach(([name, { pairs, same, empty, refused, failed, calls, cost }]) => {
    say(`\n${name}: ${pairs.length} texts of the model differ from the software, ${same} are the same${name === 'join' ? `, ${empty} times it kept the draft` : ''}, ${refused.length} refused by the checks. ${calls} questions, ${cost === null ? 'price not known' : `$${cost.toFixed(5)}`}`);
    if (pairs.length < NEEDED_PAIRS) say(`  ${NEEDED_PAIRS} pairs are needed for a verdict.`);
    refused.forEach(({ name: card, text: said, why }) => say(`  refused  ${card}: ${why}: ${said}`));
    failed.forEach((why) => say(`  failed   ${why}`));
  });
  const other = write.pairs.filter(hasDifference);
  say(`\nIn ${other.length} of ${write.pairs.length} freely written cards a word, a name or a time is not that of the software. New words can be harmless, please read them:`);
  other.forEach(({ name, model, differences }) => {
    say(`  ${name}: ${[...model.lines.map(({ text: first, more }) => [first, more].filter(Boolean).join(' / ')), model.note && `~ ${model.note}`].filter(Boolean).join(' || ')}`);
    Object.entries(differences).filter(([, list]) => list.length).forEach(([kind, list]) => say(`    ${kind}: ${list.join(', ')}`));
  });
};

module.exports = { NEEDED_PAIRS, NEEDED_SHARE, checkJoined, printWords, slotsOf, wordsTrial };
