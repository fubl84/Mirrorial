const fs = require('fs');
const path = require('path');
const { startServer } = require('./server');

// The mirror of the invented family of the contract (test/fixtures/contract/after.json), over HTTP. Its clock is the real one.

process.env.TZ = 'Europe/Berlin'; // the family lives there, whatever the zone of this computer is

const contract = (name) => structuredClone(require(`../fixtures/contract/${name}.json`));

const startFamilyMirror = async (change = (files) => files) => {
  delete require.cache[require.resolve('../../index')]; // it reads its folders when it is loaded, and every mirror has its own
  const server = await startServer({ trustLocal: false });
  const files = change(contract('after'));
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`, { mode: 0o600 });
  };
  write(path.join(server.dir, 'config.json'), files.config);
  write(server.dataFile('household.json'), files.household);
  write(server.dataFile('calendar-sources.json'), files.sources);
  write(server.dataFile('secrets.json'), files.secrets);
  write(server.dataFile('cache/calendar-events.json'), files.calendarCache);

  const inFile = (name) => JSON.parse(fs.readFileSync(name === 'config' ? path.join(server.dir, 'config.json') : server.dataFile(`${name}.json`), 'utf8'));
  return { ...server, inFile, states: async () => (await server.ask('GET', '/api/history')).json };
};

module.exports = { contract, startFamilyMirror };
