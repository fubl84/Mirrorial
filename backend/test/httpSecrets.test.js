const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');
const { refusal, TOKEN } = require('./helpers/server');

// The keys: PUT and DELETE /api/secrets/:name. Each is tried at its service before it takes the place of the stored one.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const example = (name) => contract('answers').find((each) => each.name === name);
const play = ({ request }) => mirror.ask(request.method, request.path, request.body);
const stored = (name) => mirror.inFile('secrets').secrets[name];
const askedAt = (host) => mirror.network.requests.filter(({ url }) => url.includes(host));
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen', 'END:VCALENDAR', ''].join('\r\n');

test('a key that works is stored', async () => {
  mirror.network.answer = (url) => (url.includes('aviationstack') ? { data: [] } : null);
  const { status, answer } = example('a key that works');
  const saved = await play(example('a key that works'));
  assert.deepEqual([saved.status, saved.json], [status, answer]);
  assert.deepEqual(stored('flights.aviationstack'), { value: 'geheim-aviationstack', address: '', user: '' });
  assert.equal(askedAt('aviationstack').length, 1);
});

test('a key that the service refuses is not stored, and the old one stays', async () => {
  await mirror.ask('PUT', '/api/secrets/flights.aviationstack', { value: 'geheim-alt', untested: true });
  mirror.network.answer = () => refusal(401);
  const { status, answer } = example('a key that the service refuses');
  const saved = await play(example('a key that the service refuses'));
  assert.deepEqual([saved.status, saved.json], [status, answer]);
  assert.equal(stored('flights.aviationstack').value, 'geheim-alt');
});

test('every service says in one word why it does not take the key', async () => {
  const bodies = {
    homeAssistant: { value: 'neu', address: 'http://192.168.0.20:8123' },
    'weather.openweathermap': { value: 'neu' },
    'routes.google': { value: 'neu' },
    'routes.openrouteservice': { value: 'neu' },
    'flights.aviationstack': { value: 'neu' },
    'ai.anthropic': { value: 'neu' },
    'ai.openai': { value: 'neu' },
    'ai.google': { value: 'neu' },
    'calendar.calendar_source_2': { value: '', address: 'https://school.example.org/neu.ics' },
    'calendar.calendar_source_5': { value: 'neu' },
  };
  const before = mirror.inFile('secrets');
  const codesWhen = async (answer) => {
    mirror.network.answer = answer;
    const codes = [];
    for (const [name, body] of Object.entries(bodies)) {
      const { status, json } = await mirror.ask('PUT', `/api/secrets/${name}`, body);
      assert.equal(status, 422, name);
      codes.push(json.code);
    }
    return [...new Set(codes)];
  };
  assert.deepEqual(await codesWhen(() => refusal(401)), ['auth']);
  assert.deepEqual(await codesWhen(() => refusal(429)), ['limit']);
  assert.deepEqual(await codesWhen(() => null), ['network']);
  assert.deepEqual(mirror.inFile('secrets'), before);
});

test('another address without its key is refused, and the stored key goes nowhere', async () => {
  const { status, answer } = example('another address without its key');
  const saved = await play(example('another address without its key'));
  assert.deepEqual([saved.status, saved.json], [status, answer]);
  for (const name of ['routes.openrouteservice', 'calendar.calendar_source_5']) {
    const { json } = await mirror.ask('PUT', `/api/secrets/${name}`, { address: 'https://other.example.org', untested: true });
    assert.equal(json.code, 'key_missing', name);
  }
  // The mirror may read its calendars at the same time, with their own keys.
  assert.deepEqual([...askedAt('192.168.0.20'), ...askedAt('other.example.org')], []);
});

test('Home Assistant moves with a new key: the wall gets both, and the old key never leaves', async () => {
  mirror.network.answer = (url) => (url === 'http://192.168.0.20:8123/api/' ? { message: 'API running.' } : null);
  const saved = await mirror.ask('PUT', '/api/secrets/homeAssistant', { address: 'http://192.168.0.20:8123/', value: 'geheim-neu' });
  assert.deepEqual(saved.json, { secrets: { homeAssistant: { host: 'http://192.168.0.20:8123', user: '' } } });
  assert.deepEqual(askedAt('192.168.0.20').map(({ headers }) => headers.Authorization), ['Bearer geheim-neu']);
  const [, , homeAssistant] = mirror.inFile('config').gridLayouts.portrait.modules;
  assert.deepEqual([homeAssistant.config.url, homeAssistant.config.token], ['http://192.168.0.20:8123', 'geheim-neu']);
  // The same address again: only the key is new.
  mirror.network.answer = () => ({ message: 'API running.' });
  assert.equal((await mirror.ask('PUT', '/api/secrets/homeAssistant', { value: 'geheim-neuer' })).status, 200);
  assert.deepEqual(stored('homeAssistant'), { value: 'geheim-neuer', address: 'http://192.168.0.20:8123', user: '' });
});

test('an address that somebody typed without http:// gets it', async () => {
  mirror.network.answer = () => ({ message: 'API running.' });
  const addressFor = async (typed) => {
    const { status, json } = await mirror.ask('PUT', '/api/secrets/homeAssistant', { address: typed, value: 'geheim-neu', untested: true });
    return status === 200 ? json.secrets.homeAssistant.host : json.code;
  };
  assert.equal(await addressFor('192.168.0.20:8123'), 'http://192.168.0.20:8123');
  assert.equal(await addressFor(' homeassistant.local:8123/ '), 'http://homeassistant.local:8123');
  assert.equal(await addressFor('homeassistant'), 'http://homeassistant');
  assert.equal(await addressFor('zuhause.example.org'), 'https://zuhause.example.org');
  assert.equal(await addressFor('169.254.169.254/latest'), 'address');
  assert.equal(await addressFor('mailto:lena@example.org'), 'address');
  const { json } = await mirror.ask('PUT', '/api/secrets/calendar.calendar_source_1', { address: 'kalender.example.org/geheim.ics', value: '', untested: true });
  assert.equal(json.secrets['calendar.calendar_source_1'].host, 'kalender.example.org');
  assert.equal(stored('calendar.calendar_source_1').address, 'https://kalender.example.org/geheim.ics');
});

test('an address inside the mirror or of another kind is refused', async () => {
  const codes = await Promise.all([
    ['homeAssistant', 'http://169.254.169.254/latest'], ['homeAssistant', 'file:///etc/passwd'], ['homeAssistant', ''],
    ['calendar.calendar_source_1', 'http://'], ['calendar.calendar_source_1', ''],
  ].map(async ([name, address]) => (await mirror.ask('PUT', `/api/secrets/${name}`, { address, value: 'neu' })).json.code));
  assert.deepEqual(codes, Array(5).fill('address'));
  assert.equal((await mirror.ask('PUT', '/api/secrets/routes.google', { address: 'https://example.org', value: 'neu' })).json.code, 'unknown');
  assert.equal((await mirror.ask('PUT', '/api/secrets/routes.google', { value: 7 })).json.code, 'wrong_type');
  assert.equal((await mirror.ask('PUT', '/api/secrets/routes.google', { value: ' ' })).json.code, 'key_missing');
  assert.equal(mirror.network.requests.length, 0);
});

test('what comes along with a copied key is left out, so that the wall sends the key that was tried', async () => {
  mirror.network.answer = () => ({ message: 'API running.' });
  const copied = await mirror.ask('PUT', '/api/secrets/homeAssistant', { address: 'http://192.168.0.20:8123', value: ' geheim-\r\nneu\u200b \n' });
  assert.equal(copied.status, 200);
  assert.deepEqual(askedAt('192.168.0.20').map(({ headers }) => headers.Authorization), ['Bearer geheim-neu']);
  assert.equal(stored('homeAssistant').value, 'geheim-neu');
  const [, , homeAssistant] = mirror.inFile('config').gridLayouts.portrait.modules;
  assert.equal(homeAssistant.config.token, 'geheim-neu');
  await mirror.ask('PUT', '/api/secrets/calendar.calendar_source_5', { value: ' pässwort mit platz ', untested: true });
  assert.equal(stored('calendar.calendar_source_5').value, 'pässwort mit platz', 'a password can have any character');
});

test('"save anyway" asks nobody, for a service that is down', async () => {
  const saved = await mirror.ask('PUT', '/api/secrets/weather.openweathermap', { value: 'geheim-wetter', untested: true });
  assert.equal(saved.status, 200);
  assert.equal(stored('weather.openweathermap').value, 'geheim-wetter');
  assert.equal(askedAt('openweathermap').length, 0);
});

test('a calendar gets another link and is read again', async () => {
  mirror.network.answer = (url) => (url === 'https://school.example.org/neu.ics' ? ICS : null);
  const saved = await mirror.ask('PUT', '/api/secrets/calendar.calendar_source_2', { value: '', address: 'webcal://school.example.org/neu.ics' });
  assert.deepEqual(saved.json, { secrets: { 'calendar.calendar_source_2': { host: 'school.example.org', user: '' } } });
  assert.equal(stored('calendar.calendar_source_2').address, 'webcal://school.example.org/neu.ics');
});

test('a key is removed, and removing it again changes nothing', async () => {
  const { status, answer: { secrets } } = example('a key is removed');
  for (const time of ['first', 'second']) {
    const removed = await play(example('a key is removed'));
    assert.deepEqual([removed.status, removed.json], [status, { secrets, oldCopies: [] }], time);
  }
  assert.equal(stored('routes.google'), undefined);
  assert.deepEqual((await mirror.states()).states[0].secrets, ['routes.google']);
});

test('a key that somebody else changed during the test is not overwritten', async () => {
  let answerTest;
  const isAsked = new Promise((resolve) => {
    mirror.network.answer = (url) => (url.includes('openweathermap') ? new Promise((done) => { answerTest = done; resolve(); }) : null);
  });
  const slow = mirror.ask('PUT', '/api/secrets/weather.openweathermap', { value: 'geheim-langsam' });
  await isAsked;
  await mirror.ask('PUT', '/api/secrets/weather.openweathermap', { value: 'geheim-schnell', untested: true });
  answerTest({ main: {} });
  const { status, json } = await slow;
  assert.deepEqual([status, json.code], [409, 'changed']);
  assert.equal(stored('weather.openweathermap').value, 'geheim-schnell');
});

test('there is no key by another name', async () => {
  for (const name of ['nothing', '__proto__', 'constructor', 'calendar.', 'calendar.calendar_source_9']) {
    const put = await mirror.ask('PUT', `/api/secrets/${name}`, { value: 'neu', untested: true });
    const gone = await mirror.ask('DELETE', `/api/secrets/${name}`);
    assert.deepEqual([put.status, put.json.code, gone.status, gone.json.code], [404, 'no_such_key', 404, 'no_such_key'], name);
  }
});

test('a damaged file of the keys does not show a piece of a key in an answer or in the log', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.join(' ')));
  const file = mirror.dataFile('secrets.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('"value": "', '"value": '));
  const { status, text } = await mirror.ask('GET', '/api/settings');
  assert.equal(status, 500);
  assert.doesNotMatch(`${text}\n${lines.join('\n')}`, /geheim/);
  assert.match(lines.join('\n'), /secrets\.json is damaged/);
});

// Every key and link of the invented family has "geheim" in it.
test('no key and no link is in any answer, any log line or any file but the two that need them', async (t) => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...parts) => lines.push(parts.join(' ')));
  await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; });
  await mirror.ask('PUT', '/api/secrets/homeAssistant', { address: 'http://192.168.0.20:8123', value: 'geheim-neu', untested: true });
  await mirror.ask('PUT', '/api/secrets/flights.aviationstack', { value: 'geheim-falsch' });
  await mirror.ask('PUT', '/api/secrets/calendar.calendar_source_1', { value: '', address: 'https://calendar.example.com/geheim-neu.ics' });
  await mirror.ask('POST', '/api/calendars', { address: 'https://calendar.example.com/geheim-neu.ics' });
  const answers = await Promise.all([
    '/api/settings', '/api/settings/old-copies', '/api/history', '/api/backup', '/api/calendars', '/api/display/calendar/events', '/api/display/context',
    '/api/display/status', '/api/brief/explain', '/api/brief/questions', '/api/brief/rules', '/api/auth/google/status',
    '/api/llm/providers', '/api/llm/notice', '/api/ha/entities', '/api/system/capabilities', '/api/security/status', '/api/state',
  ].map(async (url) => {
    const { status, text } = await mirror.ask('GET', url);
    return [url, status, text];
  }));
  assert.deepEqual(answers.filter(([, status]) => status !== 200).map(([url, status]) => `${url} ${status}`), ['/api/ha/entities 503'], 'Home Assistant is not there');
  assert.deepEqual(answers.filter(([, , text]) => /geheim/.test(text) || text.includes(TOKEN)).map(([url]) => url), []);
  assert.doesNotMatch(lines.join('\n'), /geheim/);
  assert.ok(lines.length > 0);

  const files = fs.readdirSync(mirror.dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  assert.deepEqual(files.filter((file) => /geheim/.test(fs.readFileSync(file, 'utf8'))).map((file) => path.basename(file)).sort(), ['config.json', 'secrets.json']);
  assert.ok(files.some((file) => file.includes('/history/')));
  files.filter((file) => /history|secrets|config\.json/.test(file)).forEach((file) => assert.equal(fs.statSync(file).mode & 0o777, 0o600, file));
});
