const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./helpers/server');

test('the log says which path was asked for, and nothing of what stands behind the "?"', async (t) => {
  const mirror = await startServer();
  t.after(mirror.close);
  const lines = [];
  t.mock.method(process.stdout, 'write', (text) => { lines.push(`${text}`); return true; });
  await mirror.ask('GET', '/api/brief/places?q=Lindenweg%204');
  await mirror.ask('GET', '/api/auth/google/callback?code=4%2Fgeheim&state=geheim');
  await mirror.ask('GET', '/api/display/weather?lat=53.0793&lon=8.8017');
  t.mock.reset();
  const log = lines.join('').split('\n').filter((line) => line.includes('GET ')).join('\n'); // the test run writes there too
  for (const path of ['/api/brief/places', '/api/auth/google/callback', '/api/display/weather']) assert.ok(log.includes(`GET ${path} `), path);
  assert.doesNotMatch(log, /\?|Lindenweg|geheim|53\.0793/);
});
