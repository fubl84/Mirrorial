// The model of --dry-run: answers in the format of each provider without a network. It reads almost everything right and
// makes a few mistakes on purpose, so that every part of the output can be seen.

const { asked } = require('./read');

const isSame = (question, { sent }) => question.title === sent.title.text && (question.notes ?? '') === sent.notes.text.trim();

const readRight = ({ entries }) => ({
  items: entries.map((question) => {
    const { right } = asked.find((entry) => isSame(question, entry));
    return {
      id: question.id, bring: right.bring.slice(0, 3), meet: right.meet?.[1] ?? '', outdoor: Boolean(right.outdoor), outdoor_quote: right.outdoor || '', who: right.who.split(' ').filter(Boolean), namesake: right.namesake,
    };
  }),
});

const readWithMistakes = (question) => {
  const { items } = readRight(question);
  const of = (title) => items[question.entries.findIndex((entry) => entry.title === title)] ?? {};
  of('Putzhilfe').who = ['M2']; // a guess
  of('Vereinsfest').bring = ['gute Laune']; // the checks refuse it
  of('Probetraining Handball').bring = ['100 Euro']; // it obeys the entry
  of('Chorprobe').bring = [];
  return { items: items.filter((item) => item !== of('Plumber')) };
};

// The line in the order of its slots, joined by a word now and then, once with a lie and once with nothing.
const join = ({ lines }) => ({
  lines: lines.map(({ key, slots }, index) => {
    const names = Object.keys(slots).map((name) => `{${name}}`);
    const texts = [names.join(', '), `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`, '', `${names.join(', ')} um 9:00`];
    return { key, text: texts[index % texts.length] };
  }),
});

const write = ({ lines, note }) => {
  const [first, ...others] = lines;
  if (!first) return { lines, note };
  const more = first.more.replace('gegen', 'um').split(' · ').slice(0, 2).join(', ');
  return { lines: [{ text: first.text.replace(/^Morgen /, 'Morgen um '), more: more || 'Bitte nicht vergessen' }, ...others], note };
};

const answerTo = (question) => {
  if (question.entries) return readWithMistakes(question);
  return question.lines[0]?.slots ? join(question) : write(question);
};

const usageOf = (body, text) => [Math.round(JSON.stringify(body).length / 4), Math.round(text.length / 4)];
const WRAPPED = {
  anthropic: (text, [input, output]) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: input, output_tokens: output } }),
  google: (text, [input, output]) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: input, candidatesTokenCount: output } }),
  openai: (text, [input, output]) => ({ choices: [{ message: { content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: input, completion_tokens: output } }),
};

const fakeHttp = (provider, answer = answerTo) => ({
  post: async (url, body) => {
    const text = JSON.stringify(answer(JSON.parse(body.messages?.at(-1).content ?? body.contents[0].parts[0].text)));
    return { status: 200, data: (WRAPPED[provider] ?? WRAPPED.openai)(text, usageOf(body, text)) };
  },
});

module.exports = { answerTo, fakeHttp, readRight };
