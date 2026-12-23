const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');

// What is kept beside the settings, over HTTP: the settings from before the update and damaged files. They hold keys.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const { secrets } = contract('after').secrets;
const put = (name, content) => {
  const place = path.join(mirror.dir, name);
  fs.mkdirSync(path.dirname(place), { recursive: true });
  fs.writeFileSync(place, typeof content === 'string' ? content : JSON.stringify(content));
  return place;
};
const inData = (name) => path.relative(mirror.dir, mirror.dataFile(name));
const names = async () => (await mirror.ask('GET', '/api/settings/old-copies')).json.oldCopies.map(({ name, kind }) => [name, kind]);
const removeKey = async (name) => (await mirror.ask('DELETE', `/api/secrets/${encodeURIComponent(name)}`)).json.oldCopies;

test('a key that is removed: the answer names every copy that still holds it', async () => {
  assert.deepEqual(await names(), []);
  put(inData('before-admin/config.json'), { gridLayout: { modules: [{ config: { token: secrets.homeAssistant.value } }] } });
  put(inData('before-admin/calendar-sources.json'), { sources: [{ url: secrets['calendar.calendar_source_1'].address }] });
  put(inData('after-admin-2026-12-24T09-30-00/secrets.json'), { secrets });
  put('config.json.damaged-2026-12-25T07-00-00', `{"token":"${secrets.homeAssistant.value}","the`);
  assert.deepEqual(await names(), [['after-admin-2026-12-24T09-30-00', 'after'], ['before-admin', 'before'], ['config.json.damaged-2026-12-25T07-00-00', 'damaged']]);

  assert.deepEqual(await removeKey('homeAssistant'), ['after-admin-2026-12-24T09-30-00', 'before-admin', 'config.json.damaged-2026-12-25T07-00-00']);
  assert.deepEqual(await removeKey('calendar.calendar_source_1'), ['after-admin-2026-12-24T09-30-00', 'before-admin']);
  assert.deepEqual(await removeKey('routes.google'), ['after-admin-2026-12-24T09-30-00']);
  assert.deepEqual(await removeKey('routes.google'), [], 'there was none any more');
});

test('only a copy can be deleted, and it is gone from the disk', async () => {
  const folder = path.dirname(put(inData('before-admin/secrets.json'), { secrets }));
  const damaged = put(inData('secrets.json.damaged-2026-12-25T07-00-00'), '{');
  const other = put(inData('before-admin-by-hand/secrets.json'), { secrets });
  const before = await mirror.readSettings();
  for (const name of ['secrets.json', '..', '../before-admin', 'before-admin-by-hand', 'before-admin/secrets.json', 'history']) {
    const { status, json } = await mirror.ask('DELETE', `/api/settings/old-copies/${encodeURIComponent(name)}`);
    assert.deepEqual([status, json.code], [404, 'no_such_copy'], name);
  }
  assert.ok([folder, damaged, other].every((place) => fs.existsSync(place)));
  assert.equal((await mirror.ask('DELETE', '/api/settings/old-copies/before-admin')).status, 200);
  assert.equal((await mirror.ask('DELETE', '/api/settings/old-copies/secrets.json.damaged-2026-12-25T07-00-00')).status, 200);
  assert.deepEqual([folder, damaged, other].map((place) => fs.existsSync(place)), [false, false, true]);
  assert.deepEqual(await mirror.readSettings(), before);

  const script = spawnSync('bash', [path.join(__dirname, '../../scripts/settings-from-before.sh'), '--yes'], {
    encoding: 'utf8', env: { ...process.env, MIRRORIAL_CONFIG_PATH: path.join(mirror.dir, 'config.json'), MIRRORIAL_DATA_DIR: path.dirname(folder) },
  });
  assert.equal(script.status, 1);
  assert.match(script.stderr, /There are no settings from before .* Nothing was changed\./);
});

test('the copies are only for somebody who is logged in', async () => {
  put(inData('before-admin/secrets.json'), { secrets });
  assert.equal((await mirror.request('GET', '/api/settings/old-copies', {})).status, 401);
  assert.equal((await mirror.request('DELETE', '/api/settings/old-copies/before-admin', {})).status, 401);
  assert.equal((await names()).length, 1);
});
