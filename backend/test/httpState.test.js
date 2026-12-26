const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { anthropicAnswer } = require('./helpers/fakeLlm');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { sample } = require('./helpers/live');
const { refusal } = require('./helpers/server');
const { eventually } = require('./helpers/weekMirror');

// GET /api/state and "Test now" for the services that are asked over axios. Google Calendar is in httpGoogle.test.js.

let mirror;
const start = async (t, change) => {
  mirror = await startFamilyMirror(change);
  t.after(mirror.close);
  return mirror;
};
const write = (name, content) => {
  fs.mkdirSync(path.dirname(mirror.dataFile(name)), { recursive: true });
  fs.writeFileSync(mirror.dataFile(name), JSON.stringify(content));
};
const readState = async () => (await mirror.ask('GET', '/api/state')).json;
const stateOf = async (id) => (await readState()).connections.find((one) => one.id === id);
const askedAt = (host) => mirror.network.requests.filter(({ url }) => url.includes(host));
const later = (t, minutes) => t.mock.timers.setTime(Date.now() + minutes * 60000);

const readsNothing = (body) => anthropicAnswer(JSON.stringify({
  items: JSON.parse(JSON.parse(body).messages[0].content).entries.map(({ id }) => ({ id, outdoor: false, outdoor_quote: '', who: [], namesake: false, bring: [], meet: '' })),
}));

//   on, off   the setting that uses the service
const SERVICES = {
  googleRoutes: {
    host: 'routes.googleapis.com', secret: 'routes.google', answer: () => ({ routes: [{ duration: '600s' }] }),
    on: ({ travel }) => { travel.googleRoutesEnabled = true; }, off: ({ travel }) => { travel.googleRoutesEnabled = false; },
  },
  openRouteService: {
    host: 'api.openrouteservice.org', secret: 'routes.openrouteservice', answer: () => ({ features: [{ properties: { summary: { duration: 600 } } }] }),
    on: ({ travel }) => { travel.routingProvider = 'openrouteservice'; }, off: ({ travel }) => { travel.routingProvider = 'none'; },
  },
  aviationStack: {
    host: 'aviationstack.com', secret: 'flights.aviationstack', answer: () => ({ data: [] }),
    on: ({ travel }) => { travel.transportProvider = 'aviationstack'; }, off: ({ travel }) => { travel.transportProvider = 'none'; },
  },
  ai: {
    host: 'api.anthropic.com', secret: 'ai.anthropic', answer: (url, params, body) => (JSON.parse(body).messages[0].content.startsWith('Return') ? anthropicAnswer('{"ok":true}') : readsNothing(body)),
    on: ({ llm }) => { llm.enabled = true; }, off: ({ llm }) => { llm.enabled = false; },
  },
  homeAssistant: { host: 'ha.example', secret: 'homeAssistant', answer: () => ({ message: 'API running.' }) },
  weather: { host: 'api.open-meteo.com', answer: () => sample('weatherOpenMeteo') },
  transitous: { host: 'api.transitous.org', answer: () => sample('transitousRide'), atFirst: 'off' },
  brightSky: { host: 'api.brightsky.dev', answer: () => ({ alerts: [] }), atFirst: 'problem' },
  openHolidays: { host: 'openholidaysapi.org', answer: () => [], atFirst: 'problem' },
};
const SECRET = { value: 'geheim-neu', address: '', user: '' };

// Between midnight and five the brief asks nobody by itself.
const atNoon = (t) => t.mock.timers.enable({ apis: ['Date'], now: new Date().setUTCHours(11, 0, 0, 0) });
// Without a network the first brief asks for warnings and holidays in vain.
const firstBrief = () => eventually(async () => assert.equal((await stateOf('openHolidays')).state, 'problem'));

for (const [id, { host, secret, answer, on, off, atFirst = 'not_asked' }] of Object.entries(SERVICES)) {
  test(`${id}: it works, it refuses, it is asked too often, it is silent`, async (t) => {
    atNoon(t);
    await start(t, (files) => {
      on?.(files.config.services);
      if (secret) files.secrets.secrets[secret] = { ...SECRET, ...files.secrets.secrets[secret] };
      return files;
    });
    const press = async () => (await mirror.ask('POST', `/api/connections/${id}/test`)).json;
    await firstBrief();
    if (id !== 'homeAssistant') assert.equal((await stateOf(id)).state, atFirst);

    mirror.network.answer = (url, ...more) => (url.includes(host) ? answer(url, ...more) : null);
    const worked = await press();
    assert.deepEqual([worked.works, worked.code, worked.connection.state, worked.connection.code], [true, null, 'works', null]);
    assert.ok(Date.now() - Date.parse(worked.connection.lastAnswerAt) < 60000);
    assert.deepEqual(await stateOf(id), worked.connection);

    for (const [fails, code] of [[() => refusal(401), 'auth'], [() => refusal(429), 'limit'], [() => null, 'network'], [() => refusal(500), 'network']]) {
      mirror.network.answer = fails;
      const { works, connection } = await press();
      assert.deepEqual([works, connection], [false, { id, state: 'problem', code, lastAnswerAt: worked.connection.lastAnswerAt }]);
      assert.deepEqual(await stateOf(id), connection);
    }
    mirror.network.answer = (url, ...more) => (url.includes(host) ? answer(url, ...more) : null);
    assert.equal((await press()).connection.state, 'works', 'and the first answer ends it');
  });

  if (secret) {
    test(`${id}: without a key there is nothing to test`, async (t) => {
      await start(t, (files) => {
        delete files.secrets.secrets[secret];
        return files;
      });
      assert.deepEqual(await stateOf(id), { id, state: 'no_key', code: null, lastAnswerAt: null });
      const { status, json } = await mirror.ask('POST', `/api/connections/${id}/test`);
      assert.deepEqual([status, json.code, askedAt(host).length], [422, 'key_missing', 0]);
    });
  }
  if (off) {
    test(`${id}: a key that is not used can be tested, and is still not used`, async (t) => {
      await start(t, (files) => {
        off(files.config.services);
        files.secrets.secrets[secret] = SECRET;
        return files;
      });
      const unused = { id, state: 'key_unused', code: null, lastAnswerAt: null };
      assert.deepEqual(await stateOf(id), unused);
      mirror.network.answer = answer;
      assert.deepEqual((await mirror.ask('POST', `/api/connections/${id}/test`)).json, { works: true, code: null, connection: unused });
      mirror.network.answer = () => refusal(401);
      assert.deepEqual((await mirror.ask('POST', `/api/connections/${id}/test`)).json, { works: false, code: 'auth', connection: unused });
      assert.equal(askedAt(host).length, 2);
    });
  }
}

test('the example of the contract', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T05:45:03.000Z') });
  const example = contract('state');
  await start(t);
  const sources = { googleRoutes: '2026-03-18T05:58:10.000Z', transitous: '2026-03-17T17:31:55.000Z' };
  write('cache/brief-live.json', { asks: {}, sources: Object.fromEntries(Object.entries(sources).map(([id, at]) => [id, { answeredAt: Date.parse(at) }])) });
  write('cache/brief-readings.json', { readings: {}, model: { answeredAt: Date.parse('2026-03-18T05:55:09.000Z') } });
  write('cache/display-status.json', { width: 1920, height: 1080, devicePixelRatio: 1, updatedAt: '2026-03-18T05:00:00.000Z' });
  await mirror.restart();

  const answers = {
    'https://api.open-meteo.com/v1/forecast': sample('weatherOpenMeteo'), 'http://ha.example:8123/api/': { message: 'API running.' },
    'https://api.brightsky.dev/alerts': { alerts: [] }, 'https://openholidaysapi.org/PublicHolidays': [], 'https://openholidaysapi.org/SchoolHolidays': [],
  };
  mirror.network.answer = (url) => answers[url];
  // The first brief asks for warnings and holidays now.
  await eventually(async () => assert.equal((await stateOf('openHolidays')).state, 'works'));
  const expected = example.connections.map((one) => (['brightSky', 'openHolidays'].includes(one.id) ? { ...one, lastAnswerAt: '2026-03-18T05:45:03.000Z' } : one));
  await mirror.ask('GET', '/api/display/weather?lat=53.08&lon=8.8');
  t.mock.timers.setTime(Date.parse('2026-03-18T06:01:12.000Z'));
  await readState();
  t.mock.timers.setTime(Date.parse('2026-03-18T06:01:42.000Z'));
  await mirror.ask('GET', `/api/display/context?shown=${example.mirror.shown}`);
  const { mirror: { startedAt, ...wall }, connections, versions, hasPin } = await readState();
  assert.deepEqual([wall, connections], [{ lastSeenAt: example.mirror.lastSeenAt, shown: example.mirror.shown, width: 1920, height: 1080, now: example.mirror.now }, expected]);
  assert.ok(Date.parse(startedAt) <= Date.now());
  assert.deepEqual(Object.keys(versions), Object.keys(example.versions));
  assert.equal(typeof hasPin, typeof example.hasPin);
  assert.match(versions.backend, /^[0-9a-f]{12}$/);
});

test('a test, as in the examples of the contract', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T06:02:00.000Z') });
  await start(t);
  const examples = contract('answers').filter(({ name }) => name.startsWith('a service is tested'));
  const given = [{ routes: [{ duration: '600s' }] }, refusal(401)];
  assert.equal(examples.length, given.length);
  for (const [index, { request, status, answer }] of examples.entries()) {
    mirror.network.answer = () => given[index];
    const got = await mirror.ask(request.method, request.path);
    assert.deepEqual([got.status, got.json], [status, answer]);
  }
});

test('looking at the state asks nobody but Home Assistant, and that every five minutes', async (t) => {
  atNoon(t);
  await start(t);
  await firstBrief();
  later(t, 5);
  mirror.network.answer = () => ({ message: 'API running.' });
  const { length } = mirror.network.requests;
  for (let count = 0; count < 5; count += 1) await readState();
  assert.deepEqual(mirror.network.requests.slice(length).map(({ url }) => url), ['http://ha.example:8123/api/']);
  later(t, 5);
  await readState();
  assert.equal(mirror.network.requests.length, length + 2);
});

test('Home Assistant refuses the key: it is asked once and not again, until there is another key', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  await start(t);
  mirror.network.answer = () => refusal(401);
  for (let count = 0; count < 4; count += 1) {
    const { state, code } = await stateOf('homeAssistant');
    assert.deepEqual([state, code], ['problem', 'auth']);
    later(t, 10);
  }
  assert.equal(askedAt('ha.example').length, 1);
  mirror.network.answer = () => ({ message: 'API running.' });
  await mirror.ask('PUT', '/api/secrets/homeAssistant', { value: 'geheim-neu' });
  assert.equal((await stateOf('homeAssistant')).state, 'works');
});

test('Home Assistant is silent at its old address: what comes of that is not said of the new one', async (t) => {
  await start(t);
  let giveUp;
  const old = new Promise((resolve) => { giveUp = resolve; });
  mirror.network.answer = (url) => (url.startsWith('http://ha.example') ? old : { message: 'API running.' });
  assert.equal((await stateOf('homeAssistant')).state, 'not_asked', 'it is still being asked');
  await mirror.ask('PUT', '/api/secrets/homeAssistant', { value: 'geheim-neu', address: 'http://haus.example:8123' });
  const { works, connection } = (await mirror.ask('POST', '/api/connections/homeAssistant/test')).json;
  assert.deepEqual([works, connection.state], [true, 'works']);
  giveUp(null);
  await new Promise(setImmediate);
  assert.equal((await stateOf('homeAssistant')).state, 'works');
});

test('a key that the service has just taken works, and one that nobody has tested is only ready', async (t) => {
  await start(t);
  const put = (name, body) => mirror.ask('PUT', `/api/secrets/${name}`, body);
  mirror.network.answer = () => refusal(401);
  await mirror.ask('POST', '/api/connections/googleRoutes/test');
  assert.equal((await stateOf('googleRoutes')).code, 'auth');
  await put('routes.google', { value: 'geheim-neu', untested: true });
  assert.deepEqual(await stateOf('googleRoutes'), { id: 'googleRoutes', state: 'not_asked', code: null, lastAnswerAt: null });
  mirror.network.answer = (url, params, body) => (url.includes('anthropic') ? SERVICES.ai.answer(url, params, body) : { routes: [{ duration: '600s' }] });
  await put('routes.google', { value: 'geheim-noch-einer' });
  await put('ai.anthropic', { value: 'geheim-ki' });
  for (const id of ['googleRoutes', 'ai']) {
    const { state, lastAnswerAt } = await stateOf(id);
    assert.deepEqual([state, Date.now() - Date.parse(lastAnswerAt) < 60000], ['works', true], id);
  }
});

test('what is wrong with the AI is said until it answers or something else is chosen, not only while the mirror waits', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T06:00:00.000Z') });
  await start(t);
  mirror.network.answer = SERVICES.ai.answer;
  await mirror.ask('POST', '/api/connections/ai/test');
  later(t, 1);
  mirror.network.answer = () => refusal(401);
  await mirror.ask('POST', '/api/connections/ai/test');
  later(t, 20);
  const { state, code } = await stateOf('ai');
  assert.deepEqual([state, code], ['problem', 'auth']);
  await mirror.save('connections', (value) => { value.services.llm.model = 'claude-sonnet-5-5'; });
  assert.deepEqual(await stateOf('ai'), { id: 'ai', state: 'not_asked', code: null, lastAnswerAt: null }, 'nobody has asked this one yet');
});

test('an own server for the AI without its address is not there yet', async (t) => {
  await start(t, (files) => {
    files.config.services.llm = { ...files.config.services.llm, provider: 'custom' };
    return files;
  });
  assert.equal((await stateOf('ai')).state, 'no_key');
  assert.equal((await mirror.ask('POST', '/api/connections/ai/test')).status, 422);
});

const TO_THE_POOL = { id: 'way', originType: 'custom', originAddress: '53.1,8.8', destinationAddress: 'Hallenbad', mode: 'car' };

test('the ways on the wall count as well, and a new key begins anew', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T06:00:00.000Z') });
  await start(t);
  const show = () => mirror.ask('POST', '/api/display/travel-time', { items: [TO_THE_POOL] });
  const isGoogle = (answer) => (url) => (url.includes('routes.googleapis') ? answer : null);
  mirror.network.answer = isGoogle({ routes: [{ duration: '600s', distanceMeters: 4000 }] });
  await show();
  assert.deepEqual(await stateOf('googleRoutes'), { id: 'googleRoutes', state: 'works', code: null, lastAnswerAt: '2026-03-18T06:00:00.000Z' });

  later(t, 1);
  await mirror.ask('PUT', '/api/secrets/routes.google', { value: 'geheim-ungeprueft', untested: true });
  assert.deepEqual(await stateOf('googleRoutes'), { id: 'googleRoutes', state: 'not_asked', code: null, lastAnswerAt: null }, 'the way that stands on the wall came with the old key');
  await show();

  later(t, 25);
  mirror.network.answer = isGoogle(refusal(403));
  await show();
  assert.deepEqual((({ state, code }) => [state, code])(await stateOf('googleRoutes')), ['problem', 'auth']);

  later(t, 1);
  mirror.network.answer = isGoogle({ routes: [{ duration: '600s', distanceMeters: 4000 }] });
  await mirror.ask('PUT', '/api/secrets/routes.google', { value: 'geheim-neu' });
  assert.equal((await stateOf('googleRoutes')).code, null, 'nobody has said anything about the new one yet');
  later(t, 1);
  mirror.network.answer = isGoogle(refusal(429));
  await show();
  assert.equal((await stateOf('googleRoutes')).code, 'limit');
});

test('AI at home without a key is ready, and an unknown service is none', async (t) => {
  await start(t, (files) => {
    files.config.services.llm = { ...files.config.services.llm, provider: 'custom', enabled: false };
    files.secrets.secrets['ai.custom'] = { value: '', address: 'http://ai.example:11434/v1', user: '' };
    return files;
  });
  assert.equal((await stateOf('ai')).state, 'off');
  await mirror.save('brief', (value) => { value.services.llm.enabled = true; });
  assert.equal((await stateOf('ai')).state, 'not_asked');
  const { status, json } = await mirror.ask('POST', '/api/connections/toaster/test');
  assert.deepEqual([status, json.code], [404, 'no_such_service']);
});
