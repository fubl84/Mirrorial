const http = require('node:http');
const { Gaxios } = require('gaxios');

// An invented Google on 127.0.0.1. The library of the sign-in does not use axios, so helpers/server.js does not see it: what it
// asks Google is sent here instead. Call it before the mirror asks for the first time.
//
//   const google = await startGoogle();
//   google.answer = (path, params) => object   -> null is a Google that is silent, [401, body] another status
//   google.requests                            -> [{ path, params, authorization }]
const CALENDARS = [{ id: 'jonas@example.com', summary: 'Jonas', primary: true }, { id: 'familie@group.calendar.example.com', summary: 'Familie' }];
const TOKENS = { access_token: 'geheim-zugang', refresh_token: 'geheim-dauerhaft', expires_in: 3600, token_type: 'Bearer' };

const usual = (path) => {
  if (path === '/token') return TOKENS;
  return path.endsWith('/calendarList') ? { items: CALENDARS } : { items: [] };
};

const startGoogle = async () => {
  const google = { answer: usual, usual, requests: [] };
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => { text += chunk; });
    req.on('end', () => {
      const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1');
      const params = Object.fromEntries([...searchParams, ...new URLSearchParams(text)]);
      google.requests.push({ path: pathname, params, authorization: req.headers.authorization });
      const answer = google.answer(pathname, params);
      if (!answer) return req.socket.destroy();
      const [status, body] = Array.isArray(answer) ? answer : [200, answer];
      res.writeHead(status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(body));
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });

  const { request } = Gaxios.prototype;
  Gaxios.prototype.request = function toTheInventedOne(options) {
    const { pathname, search } = new URL(options.url);
    return request.call(this, { ...options, url: `http://127.0.0.1:${server.address().port}${pathname}${search}`, retry: false });
  };
  google.close = () => {
    Gaxios.prototype.request = request;
    server.closeAllConnections();
    return new Promise((resolve) => { server.close(resolve); });
  };
  return google;
};

// What is stored after a sign-in.
const account = (more = {}) => ({ email: 'jonas@example.com', connectedAt: '2026-03-01T08:00:00.000Z', scopes: [], tokens: { access_token: 'geheim-zugang', refresh_token: 'geheim-dauerhaft', expiry_date: Date.now() + 3600000 }, ...more });

module.exports = { account, startGoogle };
