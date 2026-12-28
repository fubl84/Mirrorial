// Asks the update server. It is a plain folder on the web, so it learns nothing but the version and the type of the device.

const axios = require('axios');
const { version } = require('../../package.json');
const { UpdateError } = require('./errors');
const { MOST_BYTES } = require('./latest');

const SILENT_MS = 30000;
const MOST_MS = 50000; // for the whole answer. Somebody waits for it on the page, which gives up after a minute
const HEADERS = { 'User-Agent': `Mirrorial/${version} (${process.arch})`, Accept: false, 'Accept-Encoding': false };

// Only a test has its server on this computer.
const addressAt = (server, name) => {
  const address = new URL(name, server);
  if (address.protocol !== 'https:' && address.origin !== `http://127.0.0.1:${address.port}`) throw new UpdateError('failed', 'The update server needs https.');
  return address.toString();
};

// Never to another address: what is asked here lies in this folder or nowhere.
const get = (address, options) => axios.get(address, {
  timeout: SILENT_MS, maxRedirects: 0, ...options, headers: { ...HEADERS, ...options.headers },
}).catch((error) => {
  const isTooLong = error.code === 'ERR_BAD_RESPONSE' && /maxContentLength/.test(error.message);
  const hasRefused = error.response?.status >= 400; // the network works. A hotel would send somebody to its own page
  throw new UpdateError(isTooLong || hasRefused ? 'unreadable' : 'network', `The update server: ${error.message}`);
});

//   -> the text of latest.json. Throws `network` or `unreadable`
const askLatest = async (server, { mostMs = MOST_MS } = {}) => {
  const { data } = await get(addressAt(server, 'latest.json'), {
    responseType: 'text', transformResponse: (text) => text, maxContentLength: MOST_BYTES, signal: AbortSignal.timeout(mostMs),
  });
  return data;
};

//   from  how many bytes of it are here already
//   -> { from, stream }. `from` is 0 when the server begins at the start all the same
const openPackage = async (server, { version: wanted, arch }, from) => {
  const { status, headers, data: stream } = await get(addressAt(server, `${wanted}/mirrorial-${wanted}-${arch}.tar.gz`), {
    responseType: 'stream', decompress: false, headers: from ? { Range: `bytes=${from}-` } : {},
  });
  if (status !== 206) return { from: 0, stream };
  if (headers['content-range']?.startsWith(`bytes ${from}-`)) return { from, stream };
  stream.destroy();
  throw new UpdateError('network', 'The update server sent another part than the one that was asked for.');
};

module.exports = { SILENT_MS, askLatest, openPackage };
