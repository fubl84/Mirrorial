const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');

// Characterization test: normalizeConfig() and validateConfigForSave() must keep giving exactly the results
// recorded in test/fixtures/normalizeConfig.snapshot.json. It exists so the config code can be moved and cleaned
// up without changing what an existing config.json turns into.
//
// If a change is MEANT to alter the result, regenerate the snapshot on purpose and read the diff:
//   UPDATE_SNAPSHOT=1 node --test test/configCharacterization.test.js

process.env.MIRRORIAL_DATA_DIR = path.join(os.tmpdir(), 'mirrorial-characterization-data');
process.env.MIRRORIAL_CONFIG_PATH = path.join(os.tmpdir(), 'mirrorial-characterization-config.json');

const fs = require('fs');
const { normalizeConfig, validateConfigForSave } = require('../index');
const { cases } = require('./helpers/configCases');

const SNAPSHOT_PATH = path.join(__dirname, 'fixtures', 'normalizeConfig.snapshot.json');

const run = (input) => {
  const result = {};
  try {
    result.normalized = normalizeConfig(JSON.parse(JSON.stringify(input)));
  } catch (error) {
    return { throws: error.constructor.name };
  }
  result.idempotent = JSON.stringify(normalizeConfig(result.normalized)) === JSON.stringify(result.normalized);
  try {
    validateConfigForSave(result.normalized);
    result.validate = 'ok';
  } catch (error) {
    result.validate = `error: ${error.message}`;
  }
  return result;
};

if (process.env.UPDATE_SNAPSHOT === '1') {
  const fresh = Object.fromEntries(Object.entries(cases).map(([name, input]) => [name, run(input)]));
  fs.writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(fresh, null, 1)}\n`);
}
const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));

Object.keys(cases).forEach((name) => {
  test(`normalizeConfig(${name}) is unchanged`, () => {
    assert.ok(snapshot[name], `no snapshot for ${name}; run with UPDATE_SNAPSHOT=1 once`);
    assert.deepEqual(run(cases[name]), snapshot[name]);
  });
});

test('every recorded case still has an input (the snapshot has no orphans)', () => {
  assert.deepEqual(Object.keys(snapshot).sort(), Object.keys(cases).sort());
});

test('normalizing does not modify its input', () => {
  Object.entries(cases).forEach(([name, input]) => {
    const before = JSON.stringify(input);
    try { normalizeConfig(input); } catch (error) { /* recorded in the snapshot */ }
    assert.equal(JSON.stringify(input), before, name);
  });
});

test('a section that is no object counts as missing, so a hand-edited config still loads', () => {
  const { services, system, theme } = snapshot.empty.normalized;
  assert.deepEqual(snapshot.garbageServicesNull.normalized.services, services);
  assert.deepEqual(snapshot.garbageSystem.normalized.system, system);
  assert.deepEqual(snapshot.garbageTheme.normalized.theme, theme);
  [{ services: { context: null } }, { services: { llm: 7, google: null } }].forEach((broken) => {
    assert.deepEqual(normalizeConfig(broken).services, services);
  });
});
