const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { account, startGoogle } = require('./helpers/fakeGoogle');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { eventually } = require('./helpers/weekMirror');

// Signing in to Google, how the account is doing, and "Test now", with an invented Google.

let mirror;
let google;
//   stored   the account, null for none
const start = async (t, { stored = null, source = null } = {}) => {
  google = await startGoogle();
  mirror = await startFamilyMirror((files) => {
    files.config.services.google.selectedCalendarIds = ['jonas@example.com'];
    Object.assign(files.calendarCache, { syncedAt: '2026-03-18T05:55:00.000Z', calendars: [{ id: 'jonas@example.com', summary: 'Jonas', primary: true }], events: [], sources: source ? [{ id: 'google', ...source }] : [] });
    files.sources.sources = [];
    return files;
  });
  if (stored) {
    fs.mkdirSync(path.dirname(mirror.dataFile('accounts/x')), { recursive: true });
    fs.writeFileSync(mirror.dataFile('accounts/google-account.json'), JSON.stringify(stored));
  }
  t.after(async () => {
    await mirror.close();
    await google.close();
  });
};
const stateOf = async () => {
  const { connections } = (await mirror.ask('GET', '/api/state')).json;
  const { id, ...state } = connections.find((one) => one.id === 'googleCalendar');
  return state;
};
const press = async () => (await mirror.ask('POST', '/api/connections/googleCalendar/test')).json;
const isThere = () => fs.existsSync(mirror.dataFile('accounts/google-account.json'));
const READY = { status: 'ready', lastSuccessAt: '2026-03-18T05:55:00.000Z' };

// The window of the sign-in goes to Google, and Google sends it back with `answer`.
const signIn = async (answer, language) => {
  const { json: { startPath } } = await mirror.request('POST', '/api/auth/google/init', { token: mirror.token, headers: { origin: 'http://mirror.example:3000' }, body: { language } });
  const { headers: { location } } = await mirror.request('GET', startPath);
  const { hostname, searchParams } = new URL(location);
  assert.deepEqual([hostname, searchParams.get('client_id'), searchParams.get('access_type')], ['accounts.google.com', '1234567890-lindenweg.apps.example.com', 'offline']);
  assert.doesNotMatch(location, /geheim/);
  return mirror.request('GET', `/api/auth/google/callback?${new URLSearchParams({ ...answer, state: searchParams.get('state') })}`);
};
const messageIn = ({ text }) => JSON.parse(/postMessage\((.*?), targetOrigin/.exec(text)[1]);

test('nobody has signed in: there is no key, and nobody is asked to sign in again', async (t) => {
  await start(t);
  assert.deepEqual(await stateOf(), { state: 'no_key', code: null, lastAnswerAt: null });
  const { json } = await mirror.ask('GET', '/api/auth/google/status');
  assert.deepEqual([json.connected, json.needsReconnect, json.statusReason, json.clientConfigured], [false, false, 'not_connected', true]);
  const refused = await mirror.ask('POST', '/api/connections/googleCalendar/test');
  assert.deepEqual([refused.status, refused.json.code], [422, 'key_missing']);
  assert.equal(google.requests.length, 0);
});

test('signing in: the account is stored, its calendars are read, and the page hears it', async (t) => {
  await start(t);
  const window = await signIn({ code: 'one-time' });
  assert.equal(window.status, 200);
  assert.deepEqual(messageIn(window), { type: 'mirrorial-google-auth', success: true, payload: { email: 'jonas@example.com' } });
  assert.match(window.text, /"http:\/\/mirror\.example:3000"/, 'only the page that opened the window hears it');
  assert.doesNotMatch(window.text, /geheim/);
  assert.equal(google.requests.find(({ path: at }) => at === '/token').params.code, 'one-time');
  assert.equal((await stateOf()).state, 'works');
  assert.equal((await mirror.ask('GET', '/api/auth/google/status')).json.email, 'jonas@example.com');
});

test('without an address for the way back the mirror takes its own, and reads the calendars too', async (t) => {
  await start(t);
  await mirror.save('connections', (value) => { value.services.google.redirectUri = ''; });
  assert.equal((await signIn({ code: 'one-time' })).status, 200);
  assert.equal(google.requests.find(({ path: at }) => at === '/token').params.redirect_uri, `http://127.0.0.1:${mirror.port}/api/auth/google/callback`);
  assert.equal((await stateOf()).state, 'works');
});

test('a sign-in that fails says why, in the language of the page, and stores nothing', async (t) => {
  await start(t);
  const cancelled = await signIn({ error: 'access_denied' }, 'de');
  assert.deepEqual([cancelled.status, messageIn(cancelled).payload], [400, { code: 'cancelled' }]);
  assert.match(cancelled.text, /<html lang="de">[^]*Google ist nicht verbunden/);

  google.answer = (at) => (at === '/token' ? [401, { error: 'invalid_client', error_description: 'geheim' }] : google.usual(at));
  const refused = await signIn({ code: 'x' });
  assert.deepEqual([refused.status, messageIn(refused).payload], [500, { code: 'client' }]);
  assert.doesNotMatch(refused.text, /geheim/);
  google.answer = () => null;
  assert.deepEqual(messageIn(await signIn({ code: 'x' })).payload, { code: 'failed_at_google' });
  assert.equal(isThere(), false);

  await mirror.ask('DELETE', '/api/secrets/google.clientSecret');
  const { json: { startPath } } = await mirror.ask('POST', '/api/auth/google/init');
  assert.deepEqual(messageIn(await mirror.request('GET', startPath)).payload, { code: 'not_set_up' });
});

test('an account that works, that is refused, that is asked too often, and a Google that is silent', async (t) => {
  await start(t, { stored: account(), source: READY });
  assert.deepEqual(await stateOf(), { state: 'works', code: null, lastAnswerAt: READY.lastSuccessAt });
  const { works, connection } = await press();
  assert.deepEqual([works, connection.state], [true, 'works']);
  assert.deepEqual(google.requests.map(({ path: at, params }) => [at, params]), [['/calendar/v3/users/me/calendarList', { maxResults: '1' }]], 'one small question');
  for (const [answer, code] of [[[403, {}], 'auth'], [[429, {}], 'limit'], [null, 'network']]) {
    google.answer = () => answer;
    const failed = await press();
    assert.deepEqual([failed.works, failed.code, failed.connection], [false, code, { ...connection, state: 'problem', code }]);
  }
});

test('somebody has taken the permission away at Google', async (t) => {
  await start(t, { stored: account({ tokens: { access_token: 'geheim', refresh_token: 'geheim', expiry_date: 1 } }), source: READY });
  google.answer = () => [400, { error: 'invalid_grant' }];
  const { works, connection } = await press();
  assert.deepEqual([works, connection.state, connection.code], [false, 'problem', 'signed_out']);
});

test('the sign-in is over', async (t) => {
  await start(t, { stored: account({ tokens: { refresh_token: 'geheim', refresh_token_expires_in: 60 } }), source: READY });
  assert.deepEqual(await stateOf(), { state: 'problem', code: 'signed_out', lastAnswerAt: READY.lastSuccessAt });
  assert.equal((await press()).code, 'signed_out');
  assert.equal(google.requests.length, 0);
  assert.equal((await mirror.ask('GET', '/api/auth/google/status')).json.needsReconnect, true);
});

test('Google answers again: the test reads the calendars, and the row is right', async (t) => {
  await start(t, { stored: account(), source: { status: 'error', code: 'network', lastSuccessAt: '2026-03-17T05:55:00.000Z' } });
  assert.deepEqual(await stateOf(), { state: 'problem', code: 'network', lastAnswerAt: '2026-03-17T05:55:00.000Z' });
  assert.equal((await press()).works, true);
  await eventually(async () => assert.equal(mirror.inFile('cache/calendar-events').sources[0].status, 'ready'));
  assert.equal((await stateOf()).state, 'works');
});

test('looking at the page reads no calendar: the list is the stored one', async (t) => {
  await start(t, { stored: account(), source: READY });
  const { status, json } = await mirror.ask('GET', '/api/google/calendars');
  assert.deepEqual([status, json.calendars.map(({ id }) => id), json.lastSyncedAt], [200, ['jonas@example.com'], '2026-03-18T05:55:00.000Z']);
  for (const url of ['/api/state', '/api/auth/google/status', '/api/calendars']) await mirror.ask('GET', url);
  assert.equal(google.requests.length, 0);
});

test('disconnecting takes the account away, and is no problem afterwards', async (t) => {
  await start(t, { stored: account(), source: READY });
  assert.equal((await mirror.ask('POST', '/api/auth/google/disconnect')).status, 200);
  assert.equal(isThere(), false);
  assert.equal((await mirror.ask('GET', '/api/google/calendars')).status, 404);
  assert.equal((await stateOf()).state, 'no_key');
});

test('what is set on the device goes before the settings, and the page is told so', async (t) => {
  await start(t);
  const set = { GOOGLE_CLIENT_ID: 'device.apps.example.com', GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback' };
  Object.assign(process.env, set);
  t.after(() => Object.keys(set).forEach((name) => delete process.env[name]));
  const { json } = await mirror.ask('GET', '/api/auth/google/status');
  assert.deepEqual([json.onDevice, json.redirectUri], [{ clientId: true, clientSecret: false, redirectUri: true }, set.GOOGLE_REDIRECT_URI]);
});
