// The address of the relay as somebody has typed it: "https://notes.example.org/#the-word-of-this-relay". The word stands behind the
// "#", so that one text is enough to hand over.

const { PublicError } = require('../security/errors');
const { assertSafeOutboundUrl, getUrlOrigin } = require('../security/urlGuard');

const IS_HERE = ['localhost', '127.0.0.1', '[::1]'];

// -> { relay, word }
const readServer = (text) => {
  const typed = typeof text === 'string' ? text.trim() : '';
  let url;
  try {
    url = assertSafeOutboundUrl(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch (error) {
    throw new PublicError('This is no address of a server.', 400, 'no_address');
  }
  const word = url.hash.slice(1);
  if (url.pathname !== '/' || url.search || !/^[\w-]{0,200}$/.test(word)) throw new PublicError('Behind the name of the server only "#" and its word can stand.', 400, 'no_address');
  // Phones give a page without https no keys. On this computer itself they do, for trying it out.
  if (url.protocol !== 'https:' && !IS_HERE.includes(url.hostname)) throw new PublicError('The address has to begin with https://.', 400, 'not_https');
  return { relay: getUrlOrigin(url.href), word };
};

module.exports = { readServer };
