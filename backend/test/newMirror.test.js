const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startServer } = require('./helpers/server');

test('a new mirror gets its first settings once, also when everybody asks at the same moment', async (t) => {
  const server = await startServer({ trustLocal: false });
  t.after(() => server.close());
  for (let round = 1; round <= 10; round += 1) {
    const answers = await Promise.all(Array.from({ length: 12 }, (_, index) => server.ask('GET', ['/api/settings', '/api/display/context', '/api/calendars'][index % 3])));
    assert.deepEqual([...new Set(answers.map(({ status }) => status))], [200], `round ${round}`);
    assert.equal(JSON.parse(server.readFile('config.json')).version, 2);
    fs.rmSync(path.join(server.dir, 'config.json'));
    fs.rmSync(server.dataFile('before-admin'), { recursive: true });
  }
});
