const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');

const { testConnection } = require('../src/llm/diagnostics');
const { resetLearnedCapabilities } = require('../src/llm/providers');
const { effectiveModel } = require('../src/llm/retirement');
const {
  call, fakeHttp, httpError, openAiAnswer,
} = require('./helpers/fakeLlm');
const { startServer } = require('./helpers/server');

const at = (iso) => Date.parse(iso);
const DEC_22 = at('2026-12-22T12:00:00Z');
const HOUR = 3600000;

const missingModel = () => {
  const error = httpError(404, 'The model does not exist or you do not have access to it.');
  error.response.data.error.code = 'model_not_found';
  return error;
};

// The models that were really asked, in order.
const askedModels = (http) => http.requests.map((request) => request.body.model);

const askOnce = async (options) => {
  const http = fakeHttp([openAiAnswer()]);
  await call({ provider: 'openai', ...options }, http);
  return askedModels(http);
};

test.beforeEach(() => resetLearnedCapabilities());

test('a model is used until the day before it goes and replaced from its last day on', async () => {
  const model = 'gpt-4.1-mini';
  assert.deepEqual(await askOnce({ model, now: at('2027-01-13T23:59:00Z') }), ['gpt-4.1-mini']);
  assert.deepEqual(await askOnce({ model, now: at('2027-01-14T00:00:00Z') }), ['gpt-6-luna']);
});

test('models that are already gone are replaced today, also with their date suffix', async () => {
  for (const model of ['gpt-5-mini', 'gpt-5-nano', 'gpt-5-mini-2025-08-07']) {
    assert.deepEqual(await askOnce({ model, now: DEC_22 }), ['gpt-6-luna'], model);
  }
});

test('every model goes on the day OpenAI announced', () => {
  const lastDays = {
    'gpt-4.1-nano': '2026-10-23',
    'gpt-4.1-nano-2025-04-14': '2026-10-23',
    'o4-mini': '2026-10-23',
    'o4-mini-2025-04-16': '2026-10-23',
    'gpt-5': '2026-12-11',
    'gpt-5-2025-08-07': '2026-12-11',
    'gpt-5-mini': '2026-12-11',
    'gpt-5-nano': '2026-12-11',
    'o3': '2026-12-11',
    'o3-2025-04-16': '2026-12-11',
    'gpt-4.1': '2027-01-14',
    'gpt-4.1-2025-04-14': '2027-01-14',
    'gpt-4.1-mini': '2027-01-14',
    'gpt-4o': '2027-01-14',
    'gpt-4o-mini': '2027-01-14',
    'gpt-4o-mini-2024-07-18': '2027-01-14',
    'gpt-5.1': '2027-04-01',
    'gpt-5.1-2025-11-13': '2027-04-01',
    'gpt-5.4-nano': '2027-04-01',
  };
  for (const [model, lastDay] of Object.entries(lastDays)) {
    const switchOff = at(`${lastDay}T00:00:00Z`);
    assert.equal(effectiveModel({ provider: 'openai', model }, switchOff - 1).model, model, model);
    assert.equal(effectiveModel({ provider: 'openai', model }, switchOff).model, 'gpt-6-luna', model);
  }
});

test('a model that is not in the table is left alone, however similar its name is', async () => {
  for (const model of ['gpt-6-astra', 'gpt-5.4-mini', 'gpt-4o-search']) {
    assert.deepEqual(await askOnce({ model, now: at('2030-01-01T00:00:00Z') }), [model]);
  }
});

test('another server may still have the model: a custom base URL and other providers are never changed', async () => {
  const model = 'gpt-5-mini';
  assert.deepEqual(await askOnce({ model, now: DEC_22, provider: 'custom', baseUrl: 'http://192.168.1.5:11434/v1' }), [model]);
  assert.deepEqual(await askOnce({ model, now: DEC_22, baseUrl: 'https://gateway.example/v1' }), [model]);
  assert.deepEqual(await askOnce({ model, now: DEC_22, baseUrl: 'https://api.openai.com/v1/' }), ['gpt-6-luna'], 'the official URL typed in is still OpenAI');
  assert.deepEqual(await askOnce({ model, now: DEC_22, baseUrl: 'Https://API.openai.com/v1' }), ['gpt-6-luna'], 'a host name has no upper or lower case');

  const http = fakeHttp([missingModel()]);
  await assert.rejects(call({ provider: 'custom', model: 'llama', now: DEC_22 }, http), /HTTP 404/);
  assert.equal(http.requests.length, 1);

  const gateway = fakeHttp([missingModel()]);
  await assert.rejects(call({ provider: 'openai', model: 'gpt-only-here', baseUrl: 'https://gateway.example/v1', now: DEC_22 }, gateway), /HTTP 404/);
  assert.deepEqual(await askOnce({ model: 'gpt-only-here', now: DEC_22 }), ['gpt-only-here'], 'what another server lacks says nothing about OpenAI');
});

test('the notice starts 60 days before the last day', () => {
  const stateAt = (iso) => effectiveModel({ provider: 'openai', model: 'gpt-4o', baseUrl: '' }, at(iso)).state;
  assert.equal(stateAt('2026-11-14T00:00:00Z'), 'ok');
  assert.equal(stateAt('2026-11-15T00:00:00Z'), 'retires');
  assert.equal(stateAt('2027-01-14T00:00:00Z'), 'retired');
  assert.deepEqual(
    effectiveModel({ provider: 'openai', model: 'gpt-4o', baseUrl: '' }, DEC_22),
    { model: 'gpt-4o', asked: 'gpt-4o', state: 'retires', lastDay: '2027-01-14', replacement: 'gpt-6-luna' },
  );
});

test('a model OpenAI does not know leads to one more call, and is remembered for 24 hours', async () => {
  const model = 'gpt-surprise';
  const http = fakeHttp([missingModel(), openAiAnswer()]);
  const result = await call({ provider: 'openai', model, now: DEC_22 }, http);
  assert.deepEqual(askedModels(http), [model, 'gpt-6-luna']);
  assert.equal(result.model, 'gpt-6-luna');
  assert.equal(result.attempts, 2);
  assert.equal(effectiveModel({ provider: 'openai', model, baseUrl: '', apiKey: 'k' }, DEC_22).state, 'not_found');

  assert.deepEqual(await askOnce({ model, now: DEC_22 + 23 * HOUR }), ['gpt-6-luna']);
  assert.deepEqual(await askOnce({ model, now: DEC_22 + 24 * HOUR }), [model], 'then the wanted model gets another chance');
});

test('a model one API key cannot use is still asked with another key', async () => {
  const model = 'gpt-project-only';
  await call({ provider: 'openai', model, apiKey: 'first', now: DEC_22 }, fakeHttp([missingModel(), openAiAnswer()]));
  assert.deepEqual(await askOnce({ model, apiKey: 'first', now: DEC_22 }), ['gpt-6-luna']);
  assert.deepEqual(await askOnce({ model, apiKey: 'second', now: DEC_22 }), [model]);
});

test('no endless replacing: an unknown replacement is an error, and so is a 404 that is not about the model', async () => {
  const both = fakeHttp([missingModel(), missingModel()]);
  await assert.rejects(call({ provider: 'openai', model: 'gpt-gone', now: DEC_22 }, both), /HTTP 404/);
  assert.equal(both.requests.length, 2);

  const luna = fakeHttp([missingModel()]);
  await assert.rejects(call({ provider: 'openai', model: 'gpt-6-luna', now: DEC_22 }, luna), /HTTP 404/);
  assert.equal(luna.requests.length, 1);
  assert.equal(effectiveModel({ provider: 'openai', model: 'gpt-6-luna', baseUrl: '', apiKey: 'k' }, DEC_22).state, 'ok');

  const endpoint = fakeHttp([httpError(404, 'Not found')]);
  await assert.rejects(call({ provider: 'openai', model: 'gpt-6-astra', now: DEC_22 }, endpoint), /HTTP 404/);
  assert.equal(endpoint.requests.length, 1);
});

test('gpt-6-luna is asked without reasoning and without a temperature', async () => {
  const http = fakeHttp([openAiAnswer(), openAiAnswer()]);
  await call({ provider: 'openai', model: 'gpt-6-luna' }, http);
  assert.equal(http.requests[0].body.reasoning_effort, 'none');
  assert.equal('temperature' in http.requests[0].body, false);

  await call({ provider: 'openai', model: 'gpt-6-astra' }, http);
  assert.equal('reasoning_effort' in http.requests[1].body, false, 'other models may not know "none"');
});

test('a refused reasoning_effort leads to one call without it, and is remembered', async () => {
  const http = fakeHttp([httpError(400, "Unsupported value: 'reasoning_effort' does not support 'none'"), openAiAnswer(), openAiAnswer()]);
  const result = await call({ provider: 'openai', model: 'gpt-6-luna' }, http);
  assert.equal(http.requests.length, 2);
  assert.equal('reasoning_effort' in http.requests[1].body, false);
  assert.equal(result.mode, 'json_schema', 'the strict format is kept');
  await call({ provider: 'openai', model: 'gpt-6-luna' }, http);
  assert.equal('reasoning_effort' in http.requests[2].body, false);
});

test('the connection test says which model answered when it is not the one in the settings', async () => {
  const run = (model) => testConnection({
    provider: 'openai', apiKey: 'k', model, now: DEC_22, http: fakeHttp([openAiAnswer('{"ok": true}')]),
  });
  const replaced = await run('gpt-5-mini');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.message, 'Connection works. gpt-6-luna answered, because gpt-5-mini is not available.');
  assert.equal((await run('gpt-6-luna')).message, 'Connection works.');
});

test('GET /api/llm/notice compares the saved model with the one in use and leaves config.json alone', async (t) => {
  const server = await startServer({ trustLocal: false });
  try {
    const auth = { token: server.token };
    const notice = async () => (await server.request('GET', '/api/llm/notice', auth)).json;
    assert.deepEqual(await notice(), { model: 'gpt-6-luna', used: 'gpt-6-luna', state: 'ok', lastDay: null, replacement: null }, 'a new installation');

    const config = (await server.request('GET', '/api/config', auth)).json;
    config.services.llm.model = 'gpt-5-mini';
    assert.equal((await server.request('POST', '/api/config', { ...auth, body: config })).status, 200);
    assert.deepEqual(await notice(), { model: 'gpt-5-mini', used: 'gpt-6-luna', state: 'retired', lastDay: '2026-12-11', replacement: 'gpt-6-luna' });
    assert.equal(JSON.parse(server.readFile('config.json')).services.llm.model, 'gpt-5-mini');

    const saveWithKey = async (apiKey) => {
      config.services.llm = { ...config.services.llm, model: 'gpt-surprise', apiKey };
      assert.equal((await server.request('POST', '/api/config', { ...auth, body: config })).status, 200);
    };
    const { post } = fakeHttp([missingModel(), openAiAnswer('{"ok": true}')]);
    t.mock.method(axios, 'post', post);
    await saveWithKey('first-key');
    await server.request('POST', '/api/llm/test', { ...auth, body: { llm: { provider: 'openai', model: 'gpt-surprise' } } });
    assert.deepEqual(await notice(), { model: 'gpt-surprise', used: 'gpt-6-luna', state: 'not_found', lastDay: null, replacement: 'gpt-6-luna' });
    await saveWithKey('second-key');
    assert.equal((await notice()).state, 'ok', 'nothing is known about the new key yet');

    assert.equal((await server.request('GET', '/api/llm/notice')).status, 401);
  } finally {
    await server.close();
  }
});
