const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Characterization test for the secret handling: what a Save does with API keys, what the browser may see, and
// how calendar sources and their passwords are treated. The expected results are in
// test/fixtures/secrets.snapshot.json (recorded from the code BEFORE it was moved out of index.js).
//
// Besides the exact snapshot, the SECURITY properties are asserted directly below, so a regenerated snapshot
// cannot quietly accept a leak:
//   UPDATE_SNAPSHOT=1 node --test test/secretsCharacterization.test.js   (then read the diff)

process.env.MIRRORIAL_DATA_DIR = path.join(os.tmpdir(), 'mirrorial-secrets-char-data');
process.env.MIRRORIAL_CONFIG_PATH = path.join(os.tmpdir(), 'mirrorial-secrets-char-config.json');

const index = require('../index');
const { runAll } = require('./helpers/secretRun');

const SNAPSHOT_PATH = path.join(__dirname, 'fixtures', 'secrets.snapshot.json');
const actual = runAll(index);
if (process.env.UPDATE_SNAPSHOT === '1') {
  fs.writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(actual, null, 1)}\n`);
}
const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, 'utf8'));
const has = (value, needle) => JSON.stringify(value).includes(needle);

test('extract: results are unchanged', () => {
  assert.deepEqual(actual.extract, snapshot.extract);
});

test('sanitize: results are unchanged', () => {
  assert.deepEqual(actual.sanitize, snapshot.sanitize);
});

test('calendar sources: normalize, client view and sync status are unchanged', () => {
  assert.deepEqual(actual.sources, snapshot.sources);
});

// ---- security properties, asserted on the live results -------------------------------------------------------
test('nothing that goes to the browser contains a secret value', () => {
  Object.entries(actual.sanitize).forEach(([name, out]) => {
    assert.equal(has(out, 'SECRET-'), false, `sanitize.${name}`);
  });
  assert.equal(has(actual.sources.client, 'SECRET-'), false);
});

test('nothing written to config.json contains a secret value or a UI "configured" flag', () => {
  Object.entries(actual.extract).forEach(([name, out]) => {
    if (out.throws) return;
    assert.equal(has(out.config, 'SECRET-'), false, `extract.${name}: secret left in config.json`);
    ['apiKeyConfigured', 'clientSecretConfigured', 'transportApiKeyConfigured', 'routingApiKeyConfigured', 'googleRoutesApiKeyConfigured']
      .forEach((flag) => assert.equal(has(out.config, `"${flag}"`), false, `extract.${name}: ${flag} saved`));
  });
});

test('a typed key is trimmed and stored; an empty, blank or non-string field keeps what is stored', () => {
  assert.equal(actual.extract.allTyped.secrets.llm.apiKey, 'SECRET-llm-typed');
  assert.equal(actual.extract.allTyped.secrets.google.clientSecret, 'SECRET-google-typed');
  ['emptyStringsKeepStored', 'whitespaceOnlyKeepStored', 'nonStringKeysIgnored'].forEach((name) => {
    assert.equal(actual.extract[name].secrets.llm.apiKey, 'SECRET-llm-stored', name);
  });
  assert.equal(actual.extract.emptyStringsKeepStored.secrets.routing.googleRoutesApiKey, 'SECRET-gr-stored');
});

test('the "configured" flags tell the UI whether a key exists without revealing it', () => {
  assert.equal(actual.sanitize.withStoredSecrets.services.llm.apiKeyConfigured, true);
  assert.equal(actual.sanitize.withStoredSecrets.services.llm.apiKey, '');
  assert.equal(actual.sanitize.withoutSecrets.services.llm.apiKeyConfigured, false);
  assert.equal(actual.sanitize.onlyLlmStored.services.llm.apiKeyConfigured, true);
  assert.equal(actual.sanitize.onlyLlmStored.services.transport.apiKeyConfigured, false);
});

test('the Home Assistant token is stripped from what the browser gets', () => {
  assert.equal(has(actual.sanitize.homeAssistantToken, 'SECRET-ha-token'), false);
  assert.equal(actual.sanitize.homeAssistantToken.moduleSettings.home_assistant.tokenConfigured, true);
});

test('calendar source passwords are blanked for the client and dropped when a source is normalized', () => {
  assert.ok(actual.sources.client.sources.every((source) => source.password === ''));
  assert.deepEqual(actual.sources.client.sources.map((source) => source.passwordConfigured), [true, false]);
  assert.equal(has(actual.sources.normalize, 'SECRET-'), false);
});

test('known quirks stay visible: the travel-page keys share the transport and routing slots; missing secret sections throw', () => {
  const shared = actual.extract.travelKeysShareTheTransportAndRoutingSlots.secrets;
  assert.equal(shared.transport.apiKey, 'SECRET-shared-transport');
  assert.equal(shared.routing.apiKey, 'SECRET-shared-routing');
  assert.deepEqual(actual.extract.secretsMissingSections, { throws: 'TypeError' }, 'readSecrets() always fills the sections, so the app never hits this');
});

test('the snapshot has no orphans', () => {
  assert.deepEqual(Object.keys(snapshot.extract).sort(), Object.keys(actual.extract).sort());
  assert.deepEqual(Object.keys(snapshot.sanitize).sort(), Object.keys(actual.sanitize).sort());
});
