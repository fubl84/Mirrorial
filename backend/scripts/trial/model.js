// One question to a real model, through the adapters of the server, with a protocol of what went over the wire.

const axios = require('axios');
const { describeLlmError } = require('../../src/llm/diagnostics');
const { getProviderErrorMessage } = require('../../src/llm/request');
const { generateJson } = require('../../src/llm/providers');

const TIMEOUT_MS = 120000; // longer than in the server, to see how long a slow answer takes
const MOST_FAILURES_IN_A_ROW = 4;

// US dollars per million tokens. Read on 22 December 2026. Tokens from a cache cost less, so a sum is never too low.
const PRICES = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, source: 'https://platform.claude.com/docs/en/models/haiku-5-5/overview' },
  'gpt-6-luna': { input: 0.1, output: 0.5, source: 'https://developers.openai.com/api/docs/models/gpt-6-luna' },
  'gpt-4.1-mini': { input: 0.4, output: 1.6, source: 'https://developers.openai.com/api/docs/models/gpt-4.1-mini' },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, source: 'https://aistudio.google.com/docs/pricing' },
};

const costOf = (model, { inputTokens, outputTokens }) => {
  const price = PRICES[model];
  return price ? (inputTokens * price.input + outputTokens * price.output) / 1e6 : null;
};

// -> { ask, requests }
//   ask       ({ system, prompt, schema }) -> Promise of { text, usage: { inputTokens, outputTokens }, model, ms }. Throws an Error whose
//             message holds neither the key nor a part of the answer. isFinal: there is no use in asking on
//   requests  every request that was sent: { status, ms, refusal, effort, temperature, structured }. status 0 = no answer
const createModel = ({ provider, model, baseUrl, apiKey, http = axios }) => {
  const requests = [];
  let failures = 0;
  const withoutKey = (text) => (apiKey ? text.replaceAll(apiKey, '[key]') : text);
  const recording = {
    post: async (url, body, config) => {
      const startedAt = performance.now();
      const note = (status, refusal = '') => requests.push({
        status,
        ms: Math.round(performance.now() - startedAt),
        refusal,
        effort: body.reasoning_effort ?? body.output_config?.effort ?? null,
        temperature: body.temperature ?? body.generationConfig?.temperature ?? null,
        structured: Boolean(body.output_config?.format || body.response_format?.type === 'json_schema' || body.generationConfig?.responseSchema),
      });
      try {
        const answer = await http.post(url, body, config);
        note(answer.status ?? 200);
        return answer;
      } catch (error) {
        note(error.response?.status ?? 0, withoutKey(getProviderErrorMessage(error)));
        throw error;
      }
    },
  };
  const ask = async (question) => {
    const startedAt = performance.now();
    try {
      const { text, usage, model: used } = await generateJson({ ...question, provider, model, baseUrl, apiKey, http: recording, timeoutMs: TIMEOUT_MS });
      failures = 0;
      return { text, usage: { inputTokens: usage.inputTokens ?? 0, outputTokens: usage.outputTokens ?? 0 }, model: used, ms: Math.round(performance.now() - startedAt) };
    } catch (error) {
      failures += 1;
      const isFinal = [401, 403, 404].includes(error.response?.status) || failures === MOST_FAILURES_IN_A_ROW;
      throw Object.assign(new Error(withoutKey(describeLlmError(error))), { isFinal });
    }
  };
  return { ask, requests };
};

const hasAnswers = ({ requests }) => requests.some(({ status }) => status === 200);

module.exports = { PRICES, costOf, createModel, hasAnswers };
