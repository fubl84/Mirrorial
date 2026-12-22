const fs = require('fs');
const path = require('path');

const { createProviders } = require('../../src/live');

// Recorded answers of public places (Hamburg Hbf, Rathausmarkt, Berlin Hbf), shortened. See test/liveSamples.
const sample = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'liveSamples', `${name}.json`), 'utf8'));

// A stand-in for createHttp(). `answer` is an answer, an Error, or a function (url, { params, body }) of these.
const fakeHttp = (answer) => {
  const requests = [];
  const send = async (url, { params, headers, body }) => {
    requests.push({ url, params, headers, body });
    const result = typeof answer === 'function' ? await answer(url, { params, body }) : answer;
    if (result instanceof Error) {
      throw result;
    }
    return result;
  };
  return {
    requests,
    getJson: (url, options) => send(url, options),
    postJson: (url, body, options) => send(url, { ...options, body }),
  };
};

// Keeps what was written the way a file does: as text.
const fakeStore = (initial = null) => {
  const store = { text: JSON.stringify(initial), read: () => JSON.parse(store.text), write: async (data) => { store.text = JSON.stringify(data); } };
  return store;
};

// What one source answers to one lookup.
const askSource = (id, lookup, { http, now = lookup.eventAt, secrets = {}, services = {} }) => {
  const provider = createProviders({ http, secrets: () => secrets, services: () => services }).find((candidate) => candidate.id === id);
  return provider.fetch(lookup, { now, onRequest: () => {} });
};

module.exports = { askSource, fakeHttp, fakeStore, sample };
