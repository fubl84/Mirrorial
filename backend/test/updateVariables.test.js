const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');

// What the updater reads of the variables of the backend. The invented systemctl answers as the real one does (`systemctl show`).

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-variables-'));
after(() => fs.rmSync(bin, { recursive: true, force: true }));
process.env.PATH = `${bin}:${process.env.PATH}`;
const { readVariables } = require('../src/updates/variables');

const read = (...lines) => {
  fs.writeFileSync(path.join(bin, 'answer'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(bin, 'systemctl'), `#!/bin/bash\n[[ "$1 $2" == "show mirror-backend" ]] && cat ${bin}/answer\n`, { mode: 0o755 });
  return readVariables();
};
const NONE = { MIRRORIAL_CONFIG_PATH: undefined, MIRRORIAL_DATA_DIR: undefined, MIRRORIAL_ACCESS_TOKEN: undefined, MIRRORIAL_TRUST_LOCAL: undefined, PORT: undefined };

test('it knows what counts for the backend, also with spaces and signs, and says nothing about the rest', async () => {
  assert.deepEqual(await read(
    'Environment=HOME=/home/pi NODE_ENV=production PORT=8080 "MIRRORIAL_CONFIG_PATH=/home/pi/my mirror/config.json" "MIRRORIAL_ACCESS_TOKEN=a \\"b\\" \\\\ \\$c=d" MIRRORIAL_TRUST_LOCAL=false GOOGLE_CLIENT_SECRET=geheim',
    'EnvironmentFiles=',
  ), {
    ...NONE, PORT: '8080', MIRRORIAL_CONFIG_PATH: '/home/pi/my mirror/config.json', MIRRORIAL_ACCESS_TOKEN: 'a "b" \\ $c=d', MIRRORIAL_TRUST_LOCAL: 'false',
  });
  assert.deepEqual(await read('Environment=MIRRORIAL_CONFIG_PATH=/mirror/config.json'), { ...NONE, MIRRORIAL_CONFIG_PATH: '/mirror/config.json' });
});

for (const [what, ...lines] of [
  ['a file with variables', 'Environment=MIRRORIAL_CONFIG_PATH=/mirror/config.json', 'EnvironmentFiles=/etc/default/mirror (ignore_errors=yes)'],
  ['a systemctl that does not show spaces', 'Environment=PORT=3000 MIRRORIAL_CONFIG_PATH=/mirror/config.json [unprintable]'],
  ['no place of config.json', 'Environment=PORT=3000'],
  ['nothing', ''],
]) test(`what cannot be seen is said: ${what}`, async () => assert.equal(await read(...lines), null));
