const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs-extra');
const os = require('os');
const path = require('path');

const { buildGoogleTokenStatus } = require('../src/google/account');
const { buildGoogleCalendarErrorSource } = require('../src/google/calendars');
const { readRuntimeJsonIfExists } = require('../src/runtime/files');
const { estimateRouteFallback } = require('../src/travel/routes');

test('estimateRouteFallback returns duration and distance for a local commute', () => {
  const route = estimateRouteFallback(
    { latitude: 53.5511, longitude: 9.9937 },
    { latitude: 53.5586, longitude: 9.9278 },
    'bike',
  );

  assert.equal(route.source, 'estimated');
  assert.equal(route.profile, 'cycling-regular');
  assert.ok(route.distanceKm >= 1);
  assert.ok(route.durationMinutes >= 5);
});

test('buildGoogleTokenStatus marks time-limited refresh tokens as reconnect required after expiry', () => {
  const connectedAt = '2026-03-30T21:31:44.409Z';
  const status = buildGoogleTokenStatus({
    connectedAt,
    tokens: {
      refresh_token: 'redacted',
      access_token: 'redacted',
      refresh_token_expires_in: 604799,
      expiry_date: Date.parse('2026-03-30T22:31:42.713Z'),
    },
  }, Date.parse('2026-04-14T00:00:00.000Z'));

  assert.equal(status.refreshTokenExpiresAt, '2026-04-06T21:31:43.409Z');
  assert.equal(status.refreshTokenExpired, true);
  assert.equal(status.needsReconnect, true);
  assert.equal(status.statusReason, 'refresh_token_expired');
});

test('buildGoogleTokenStatus keeps production refresh tokens connected when no expiry metadata exists', () => {
  const status = buildGoogleTokenStatus({
    connectedAt: '2026-03-30T21:31:44.409Z',
    tokens: {
      refresh_token: 'redacted',
      access_token: 'redacted',
      expiry_date: Date.parse('2026-03-30T22:31:42.713Z'),
    },
  }, Date.parse('2026-04-14T00:00:00.000Z'));

  assert.equal(status.refreshTokenExpiresAt, null);
  assert.equal(status.refreshTokenExpired, false);
  assert.equal(status.needsReconnect, false);
  assert.equal(status.statusReason, 'ready');
});

test('buildGoogleCalendarErrorSource marks invalid grants as reconnect required', () => {
  const source = buildGoogleCalendarErrorSource({
    response: {
      data: {
        error: 'invalid_grant',
      },
    },
  });

  assert.equal(source.id, 'google');
  assert.equal(source.status, 'error');
  assert.equal(source.reconnectRequired, true);
  assert.match(source.error, /Reconnect Google Calendar/);
});

test('readRuntimeJsonIfExists resets corrupt runtime JSON files', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mirrorial-cache-'));
  t.after(() => fs.remove(dir));
  const targetPath = path.join(dir, 'geocode.json');
  await fs.writeFile(targetPath, '{"entries":', 'utf8');

  const value = await readRuntimeJsonIfExists(targetPath, { entries: {} });
  const remainingFiles = await fs.readdir(dir);

  assert.deepEqual(value, { entries: {} });
  assert.equal(await fs.pathExists(targetPath), false);
  assert.ok(remainingFiles.some((file) => file.startsWith('geocode.json.corrupt-')));
});
