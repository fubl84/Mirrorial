import process from 'node:process';
import { createRelay } from './server.js';

// Starts the relay with what the environment says. README.md has the list.

const {
  MIRRORIAL_RELAY_FILE: file = 'relay.sqlite', MIRRORIAL_RELAY_WORD: word = '', MIRRORIAL_RELAY_PORT: port = '8321', MIRRORIAL_RELAY_HOST: host = '127.0.0.1', MIRRORIAL_RELAY_PROXIES: proxies, MIRRORIAL_RELAY_GATE: gate,
} = process.env;

process.umask(0o077); // the file is for this user alone
try {
  const relay = createRelay({ file, word, proxies, gate });
  await relay.listen(Number(port), host);
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => relay.close().then(() => process.exit(0)));
  console.log(`The relay listens on ${host}, port ${port}.`);
} catch (error) {
  console.error(`The relay does not start: ${error.message}`);
  process.exit(1);
}
