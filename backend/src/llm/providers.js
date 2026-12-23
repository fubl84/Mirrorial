const axios = require('axios');
const { assertSafeOutboundUrl } = require('../security/urlGuard');
const { createOpenAiAdapter } = require('./openai');
const { anthropicAdapter } = require('./anthropic');
const { googleAdapter } = require('./google');
const { effectiveModel, rememberMissing } = require('./retirement');
const {
  DEFAULT_TIMEOUT_MS,
  clampTimeoutMs,
  getProviderErrorMessage,
  postJson,
} = require('./request');

// One interface for every provider:
//   generateJson({ provider, apiKey, model, baseUrl, system, prompt, schema, timeoutMs, maxAttempts })
//     -> { text, payload, usage, mode, attempts, temperature, model }
// - a model that OpenAI has switched off is replaced here, so no caller can forget it (see retirement.js)
// - structured output is used when the provider supports it, and the layer steps down to a weaker mode if the
//   API rejects the request (400/422), e.g. for an old model or a local server without json_schema support
// - `temperature` and the effort are dropped when the API says the model does not accept them
// - 429, 5xx and timeouts are retried with backoff (see retry.js)
// The caller still validates the content: structured output guarantees the shape, not that facts are true.

const ADAPTERS = {
  openai: createOpenAiAdapter({ custom: false }),
  custom: createOpenAiAdapter({ custom: true }),
  anthropic: anthropicAdapter,
  google: googleAdapter,
};

const MAX_REQUESTS = 6;

// What this process has learned about a model: which mode works and which parameters must be left out.
// In memory only, so a server upgrade or a different model is re-probed after a restart.
const learned = new Map();
const learnedKey = ({ provider, model, baseUrl }) => `${provider}|${model}|${`${baseUrl || ''}`.toLowerCase()}`;
const resetLearnedCapabilities = () => learned.clear();

const isRejectedRequest = (error) => {
  const status = error?.response?.status;
  return status === 400 || status === 422;
};

const isMissingModel = (error) => error?.response?.status === 404 && error.response.data?.error?.code === 'model_not_found';

// Parameters that a model may refuse, and how its answer names them.
const REFUSABLE = { temperature: /temperature/i, reasoningEffort: /reasoning|effort/i };

const requestJson = async ({
  provider,
  adapter,
  apiKey,
  model,
  baseUrl,
  system = 'Return valid JSON only.',
  prompt,
  schema,
  timeoutMs,
  maxAttempts = 3,
  http = axios,
  sleep,
}) => {
  const key = learnedKey({ provider, model, baseUrl });
  const memory = learned.get(key) || {};
  const modes = schema ? adapter.modes : ['plain'];
  let modeIndex = Math.min(memory.modeIndex || 0, modes.length - 1);
  const refused = new Set(memory.refused);
  const optional = { temperature: adapter.defaultTemperature(model), reasoningEffort: adapter.defaultReasoningEffort?.(model) };
  refused.forEach((name) => { delete optional[name]; });
  const timeout = clampTimeoutMs(timeoutMs || DEFAULT_TIMEOUT_MS);
  let requests = 0;
  let lastError = null;

  while (modeIndex < modes.length && requests < MAX_REQUESTS) {
    const mode = modes[modeIndex];
    const request = adapter.build({ model, system, prompt, schema, mode, ...optional, apiKey, baseUrl });
    assertSafeOutboundUrl(request.url, 'LLM URL');

    let sent;
    try {
      sent = await postJson({
        http, url: request.url, body: request.body, headers: request.headers, timeoutMs: timeout, maxAttempts, sleep,
      });
    } catch (error) {
      requests += error.attempts || 1;
      lastError = error;
      if (!isRejectedRequest(error)) {
        break;
      }
      const refusedNow = Object.keys(REFUSABLE)
        .find((name) => optional[name] !== undefined && REFUSABLE[name].test(getProviderErrorMessage(error)));
      if (refusedNow) {
        refused.add(refusedNow);
        delete optional[refusedNow];
      } else {
        modeIndex += 1;
      }
      continue;
    }

    requests += sent.attempts;
    // A usable-looking answer that is cut off or empty is not retried in another mode: that would only cost more.
    const parsed = adapter.parse(sent.data);
    if (modeIndex > 0 || refused.size > 0) {
      learned.set(key, { modeIndex, refused });
    }
    return { text: parsed.text, payload: sent.data, usage: parsed.usage, mode, attempts: requests, temperature: optional.temperature, model };
  }

  if (lastError) {
    lastError.requests = requests;
    throw lastError;
  }
  throw new Error('llm_request_not_sent');
};

const generateJson = async ({ provider, apiKey = '', model, baseUrl = '', now = Date.now(), ...options }) => {
  const resolvedProvider = ADAPTERS[provider] ? provider : 'openai';
  const adapter = ADAPTERS[resolvedProvider];
  if (adapter.needsKey && !`${apiKey || ''}`.trim()) {
    throw new Error('no_api_key');
  }
  if (!`${model || ''}`.trim()) {
    throw new Error('no_model');
  }

  const wanted = { provider: resolvedProvider, model, baseUrl, apiKey };
  const send = (name) => requestJson({ ...options, provider: resolvedProvider, adapter, apiKey, model: name, baseUrl });
  const first = effectiveModel(wanted, now).model;
  try {
    return await send(first);
  } catch (error) {
    if (!isMissingModel(error)) {
      throw error;
    }
    rememberMissing({ ...wanted, model: first }, now);
    const second = effectiveModel(wanted, now).model;
    if (second === first) {
      throw error;
    }
    const result = await send(second);
    return { ...result, attempts: result.attempts + error.requests };
  }
};

module.exports = {
  ADAPTERS,
  generateJson,
  resetLearnedCapabilities,
};
