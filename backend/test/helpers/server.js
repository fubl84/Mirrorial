const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const axios = require('axios');

// Starts the real Express app on a random port with its OWN data directory and config file, so a test can never
// touch the owner's config.json or ~/.config/mirrorial.
//
// The app reads its settings from the environment when index.js is first required, so call this once per test
// file (node --test runs every file in its own process) and before anything requires index.js.
//
//   const server = await startServer({ trustLocal: false });
//   const res = await server.request('GET', '/api/settings', { headers });   -> as a stranger, or with { token: server.token }
//                                                                               `from` is another address, for example 127.0.0.9
//   const res = await server.ask('GET', '/api/settings');                    -> with the access token
//   await server.save('system', ({ system }) => { system.rotation = 90; });  -> one section, as the page saves it
//   await server.close();
//
// No test reaches the internet. What the app asks another host is answered by server.network:
//   server.network.answer = (url, params, body) => object   -> an Error or nothing is a host that cannot be reached,
//                                                               refusal(401) is a host that answers with this status
//   server.network.requests                                 -> what was asked: [{ url, params, body, headers }], body is a text
const TOKEN = 'test-token-0123456789abcdef';

class Refusal {
  constructor(status) { this.status = status; }
}
const refusal = (status) => new Refusal(status);

const replaceNetwork = () => {
  const network = { answer: () => null, requests: [] };
  const overHttp = axios.getAdapter('http');
  axios.defaults.adapter = async (config) => {
    if (new URL(config.url).hostname === '127.0.0.1') return overHttp(config);
    network.requests.push({ url: config.url, params: config.params, body: config.data, headers: { ...config.headers } });
    const data = await network.answer(config.url, config.params, config.data);
    if (data instanceof Refusal) {
      const response = { status: data.status, data: {}, headers: {}, config };
      throw new axios.AxiosError(`Request failed with status code ${data.status}`, 'ERR_BAD_REQUEST', config, null, response);
    }
    if (!data || data instanceof Error) throw new axios.AxiosError('no network', 'ENOTFOUND', config);
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  return network;
};

// What the app still does in the background when a test closes it makes the folder again.
const folders = [];
process.on('exit', () => folders.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

const startServer = async ({ trustLocal = true, allowedOrigins = '' } = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-http-'));
  folders.push(dir);
  process.env.MIRRORIAL_DATA_DIR = path.join(dir, 'data');
  process.env.MIRRORIAL_CONFIG_PATH = path.join(dir, 'config.json');
  process.env.MIRRORIAL_APPS_DIR = path.join(dir, 'apps');
  process.env.MIRRORIAL_ACCESS_TOKEN = TOKEN;
  process.env.MIRRORIAL_TRUST_LOCAL = trustLocal ? 'true' : 'false';
  process.env.MIRRORIAL_ALLOWED_ORIGINS = allowedOrigins;

  const network = replaceNetwork();
  let server;
  const listen = async () => {
    // eslint-disable-next-line global-require
    server = http.createServer(require('../../index').app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  };
  await listen();
  const stop = () => new Promise((resolve) => server.close(resolve));

  // http.request instead of fetch: fetch does not let a test choose the Host header, which is exactly what the
  // DNS-rebinding checks need to vary.
  const request = (method, urlPath, { token = '', headers = {}, body = undefined, from = undefined } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1',
      localAddress: from,
      port: server.address().port,
      method,
      path: urlPath,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(payload !== null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (error) { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload !== null) {
      req.write(payload);
    }
    req.end();
  });

  const ask = (method, urlPath, body) => request(method, urlPath, { token: TOKEN, body });
  const readSettings = async () => (await ask('GET', '/api/settings')).json;
  // Saves one section. `edit` changes its value in place, or gives a new one.
  const save = async (section, edit) => {
    const { [section]: { revision, value } } = (await readSettings()).sections;
    return ask('PUT', '/api/settings', { [section]: { revision, value: edit(value) ?? value } });
  };
  // The calendars by link that this mirror has from now on, each { id, url, type, user, password, enabled }. The page lets the
  // mirror choose the number, a test chooses one that it can read.
  const setCalendars = async (list) => {
    const saved = await save('calendars', (calendars) => ({
      ...calendars, sources: list.map(({ id, type = 'ics', enabled = true }) => ({ id, type, name: '', enabled, ownerEmails: [] })),
    }));
    assert.equal(saved.status, 200, saved.text);
    for (const { id, url, user = '', password = '' } of list) {
      const stored = await ask('PUT', `/api/secrets/calendar.${id}`, { address: url, user, value: password, untested: true });
      assert.equal(stored.status, 200, stored.text);
    }
    return ask('POST', '/api/calendars/read');
  };

  const close = async () => {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  };

  // The app starts anew with the files it has written.
  const restart = async () => {
    await stop();
    delete require.cache[require.resolve('../../index')];
    await listen();
  };

  return {
    port: server.address().port,
    token: TOKEN,
    dir,
    network,
    request,
    ask,
    readSettings,
    save,
    setCalendars,
    restart,
    close,
    readFile: (relative) => fs.readFileSync(path.join(dir, relative), 'utf8'),
    dataFile: (relative) => path.join(dir, 'data', relative),
  };
};

module.exports = { startServer, refusal, TOKEN };
