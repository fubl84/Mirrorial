// Asks each source that needs no key once, for a public place, and prints one line each. Run by hand to see whether
// the sources still answer in the format the mirror reads:  node backend/scripts/liveCheck.js

const { createHttp, createProviders } = require('../src/live');
const { createPoller } = require('../src/live/poller');
const { getSystemTimeZone } = require('../src/time/zone');

const providers = createProviders({ http: createHttp(), secrets: () => ({}), services: () => ({}) })
  .filter((provider) => !provider.secret);
const poller = createPoller({
  providers,
  store: { read: () => null, write: async () => {} },
  now: Date.now,
  timeZone: getSystemTimeZone,
  log: console.error,
});

const main = async () => {
  for (const { id } of providers) {
    const startedAt = Date.now();
    const { works, error, answer } = await poller.test(id);
    console.log(`${works ? 'ok  ' : 'FAIL'} ${id.padEnd(13)} ${Date.now() - startedAt} ms  ${error ?? JSON.stringify(answer).slice(0, 160)}`);
    if (!works) {
      process.exitCode = 1;
    }
  }
};

main();
