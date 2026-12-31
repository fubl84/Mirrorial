import { Buffer } from 'node:buffer';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as ask } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import process from 'node:process';
import { changedSections, treeOf } from '../../src/settings/sections.js';
import { contract } from './contract.js';

// The backend itself with the invented family of the contract. Between it and the page stands a small server, which gives the
// built page to the browser, writes down what is asked, and makes the trouble that a real house makes.

const require = createRequire(import.meta.url);
const { startFamilyMirror } = require('../../../backend/test/helpers/familyMirror.js');
const { refusal } = require('../../../backend/test/helpers/server.js');
const { deviceKeyOf, extractBearerToken } = require('../../../backend/src/security/access.js');
export { refusal };

// What a device keeps for this access token.
const keys = new Map();
export const keyOf = (token) => {
  if (!keys.has(token)) keys.set(token, deviceKeyOf(token)); // it is slow to make
  return keys.get(token);
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// The buttons for a restart run real commands. In a test they reach a file that does nothing.
const commands = mkdtempSync(join(tmpdir(), 'mirrorial-commands-'));
for (const name of ['sudo', 'systemctl']) {
  writeFileSync(join(commands, name), '#!/bin/sh\nexit 0\n');
  chmodSync(join(commands, name), 0o755);
}
process.env.PATH = `${commands}:${process.env.PATH}`;
process.on('exit', () => rmSync(commands, { recursive: true, force: true }));

const TOWNS = [['Bremen', 53.0758, 8.8072], ['Delmenhorst', 53.0508, 8.6316]].map(([name, latitude, longitude]) => ({ name, admin1: '', country: 'Deutschland', latitude, longitude, timezone: 'Europe/Berlin' }));
const { row } = require('../../../backend/test/helpers/board.js');

// The stops of the family, and what leaves there in the next hours: line 6 in both directions, and in one of them some end earlier.
const STOPS = [['Am Stern', 53.0897, 8.8372], ['Kulenkampffallee', 53.0896, 8.8437], ['Lindenweg', 53.0835, 8.8305]];
const inMinutes = (minutes) => new Date(Math.floor(Date.now() / 60000 + minutes) * 60000).toISOString();
const BOARD = () => ({
  stopTimes: [
    row({ at: inMinutes(4), line: '6', to: 'Flughafen', turn: 1 }), row({ at: inMinutes(9), line: '6', to: 'Universität', turn: 0, late: 2 }), row({ at: inMinutes(19), line: '6', to: 'Riensberg', turn: 0 }),
    row({ at: inMinutes(29), line: '6', to: 'Universität', turn: 0 }), row({ at: inMinutes(12), line: '24', to: 'Neue Vahr-Nord', turn: 0, mode: 'BUS' }), row({ at: inMinutes(14), line: '24', to: 'Rablinghausen', turn: 1, mode: 'BUS' }),
  ],
});
const atTransitous = ({ text = '', type, min, center }) => {
  if (center) return BOARD();
  const stops = STOPS.map(([name, lat, lon]) => ({ name: `Bremen ${name}`, lat, lon, tz: 'Europe/Berlin' }));
  if (min) return stops;
  if (type === 'STOP') return stops.filter(({ name }) => name.includes(text)).map((stop) => ({ ...stop, type, areas: [{ name: 'Bremen', adminLevel: 6, default: true }] }));
  return [{
    type: 'ADDRESS', name: text.split(',')[0], zip: '28195', country: 'DE', lat: 53.0758, lon: 8.8072, tz: 'Europe/Berlin', areas: [{ name: 'Bremen', adminLevel: 6, matched: true, unique: true, default: true }],
  }];
};
// The birches flower and the sun is strong, today and tomorrow.
const airToday = () => {
  const midnight = new Date().setHours(0, 0, 0, 0) / 1000;
  const time = Array.from({ length: 48 }, (_, hour) => midnight + hour * 3600);
  const all = (value) => time.map(() => value);
  return {
    timezone: 'Europe/Berlin',
    hourly: { time, uv_index: all(6.8), european_aqi: all(31), alder_pollen: all(0), birch_pollen: all(120), grass_pollen: all(24), mugwort_pollen: all(0), ragweed_pollen: all(0), olive_pollen: all(0) },
  };
};

const SERVICES = {
  'api.open-meteo.com': () => ({
    utc_offset_seconds: 3600,
    current: { temperature_2m: 5.9, apparent_temperature: 3.1, weather_code: 80 },
    hourly: { time: [] },
    daily: { time: [] },
  }),
  'air-quality-api.open-meteo.com': airToday,
  'api.brightsky.dev': () => ({ alerts: [] }),
  'openholidaysapi.org': () => [],
  'geocoding-api.open-meteo.com': ({ name }) => ({ results: TOWNS.filter((town) => town.name.startsWith(name)) }),
  'api.transitous.org': atTransitous,
};

// A part as the page adds it: every key is there, also the times of day.
export const partOf = (type, config) => ({ type, config, seen: contract('settings').moduleTypes[type].seen });

// A test that looks at the page too early only fails on a slow computer. MIRRORIAL_LATE=400 makes every answer to the browser that
// late, in milliseconds, and then it fails here too.
const LATE = Number(process.env.MIRRORIAL_LATE);

//   folder  of the built page
//   token   the access token, '' = none is needed
// -> all that startFamilyMirror() gives (backend/test/helpers/familyMirror.js), and:
//   url, port    what the browser opens
//   token        can be changed: then the mirror wants another one
//   ownToken     the one of the backend, for request(), which goes past the small server
//   requests     [{ method, path, body }] of the page
//   answers      { 'GET /calendars': () => [status, body] }, given in the place of the backend
//   pretend      see below
//   atGoogle     what a person does in the window of Google: { code } or { error } to go back with, null = the window stays open
//   isGoogleApart  the window of Google has nothing to do with the page that opened it any more, as real sign-in pages can ask for
//   services     { host: (params, body) => answer or refusal(401) }, the services out in the internet. Any other one is silent
//   trouble      { losesAnswers: count, dropsSaves, isDown, holds: (method, path) -> Promise of [status, body] or of nothing }
//   tree()       the settings as the mirror has them, `edit(change)` saves like another device: (tree) -> tree
//   states()     the earlier states, the present one first
export const startMirror = async ({ folder = '', token = '' } = {}) => {
  // Two earlier states, so that Last changes has something to tell.
  const family = await startFamilyMirror((files) => {
    Object.assign(files.config.modules.weather_1.config, { location: 'Delmenhorst, Deutschland', lat: 53.0508, lon: 8.6316 });
    files.household.members.find(({ id }) => id === 'member_3').places.school = { address: '', location: null };
    return files;
  });
  const services = { ...SERVICES };
  family.network.answer = (url, params, body) => services[new URL(url).hostname]?.(params, body) ?? null;
  const wanted = contract('settings').sections;
  await family.save('people', () => wanted.people.value);
  await family.save('mirror', () => wanted.mirror.value);

  const readTree = async () => treeOf((await family.readSettings()).sections);
  const mirror = {
    ...family,
    token,
    ownToken: family.token,
    requests: [],
    trouble: {},
    services,
    tree: readTree,
    states: async () => (await family.states()).states,
    edit: async (change) => {
      const { sections } = await family.readSettings();
      const { status, text } = await family.ask('PUT', '/api/settings', changedSections(sections, change(treeOf(sections))));
      if (status !== 200) throw new Error(`The mirror did not take it: ${text}`);
    },
    // Another answer of GET /api/state from now on, for what takes too long in a test: (mirror) => what is different in it
    pretend: async (change) => {
      const { json } = await family.ask('GET', '/api/state');
      mirror.answers['GET /state'] = () => [200, { ...json, mirror: { ...json.mirror, ...change(json.mirror) } }];
    },
    answers: {},
    atGoogle: null,
    isGoogleApart: false,
  };
  // The display is on, and has just asked for its card.
  await family.ask('POST', '/api/display/status', { width: 1920, height: 1080, devicePixelRatio: 1 });
  await family.ask('GET', `/api/display/context?shown=${contract('display').shown}`);

  const sendFile = (response, pathname) => {
    try {
      const content = readFileSync(join(folder, pathname === '/' ? 'index.html' : pathname));
      response.writeHead(200, { 'Content-Type': TYPES[extname(pathname) || '.html'] ?? 'application/octet-stream' });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end();
    }
  };
  // The files of the live picture come from the backend, as bytes, and so does what the window of a sign-in sees.
  const pass = (request, response) => {
    const { method, url, headers } = request;
    const asked = ask({ host: '127.0.0.1', port: family.port, method, path: url, headers }, (answer) => {
      // The window goes to an invented Google and never to the real one: another origin, but this computer.
      const [, query] = /^https:\/\/accounts\.google\.com\/[^?]*(\?.*)$/.exec(answer.headers.location) ?? [];
      response.writeHead(answer.statusCode, { ...answer.headers, ...(query ? { location: `http://localhost:${request.socket.localPort}/google${query}` } : {}) });
      answer.pipe(response);
    }).on('error', () => response.destroy());
    // A browser that leaves in the middle of a large file. Else close() waits for the rest of it for ever.
    response.on('close', () => asked.destroy());
    asked.end();
  };
  const showGoogle = (response, params) => {
    const back = mirror.atGoogle && `${params.get('redirect_uri')}?${new URLSearchParams({ ...mirror.atGoogle, state: params.get('state') })}`;
    response.writeHead(200, { 'Content-Type': 'text/html', ...(mirror.isGoogleApart ? { 'Cross-Origin-Opener-Policy': 'same-origin' } : {}) });
    response.end(`<title>Google</title>${back ? `<script>location.replace(${JSON.stringify(back)})</script>` : ''}`);
  };
  // The backend behind it has a token of its own all the time.
  //   -> what the page has sent, in the words of the backend, or ''
  const loginOf = (request) => {
    const sent = extractBearerToken(request);
    if (!mirror.token || sent === mirror.token) return family.token;
    return sent === keyOf(mirror.token) ? keyOf(family.token) : '';
  };

  const server = createServer(async (request, response) => {
    const { pathname, search, searchParams } = new URL(request.url, 'http://mirror');
    if (mirror.trouble.isDown) return request.socket.destroy();
    if (pathname === '/google') return showGoogle(response, searchParams);
    if (pathname.startsWith('/preview') || ['/api/auth/google/start', '/api/auth/google/callback'].includes(pathname)) return pass(request, response);
    if (!pathname.startsWith('/api/')) return sendFile(response, pathname);
    const chunks = [];
    try { for await (const chunk of request) chunks.push(chunk); } catch { return undefined; } // the browser has left in the middle of it
    const text = Buffer.concat(chunks).toString();
    const [method, path] = [request.method, pathname.slice('/api'.length)];
    const body = text ? JSON.parse(text) : undefined;
    mirror.requests.push({ method, path, body });
    if (mirror.trouble.dropsSaves && method === 'PUT') return request.socket.destroy();

    // It knows only its own.
    const sent = mirror.token && body?.code?.trim?.() === mirror.token ? JSON.stringify({ ...body, code: family.token }) : text;
    if (LATE && request.headers['user-agent']?.includes('Mozilla')) await new Promise((resolve) => { setTimeout(resolve, LATE); });
    const invented = await mirror.trouble.holds?.(method, path) ?? (loginOf(request) && mirror.answers[`${method} ${path}`]?.());
    const { origin } = request.headers;
    const headers = { 'content-type': 'application/json', ...(origin ? { origin } : {}), authorization: loginOf(request) ? `Bearer ${loginOf(request)}` : request.headers.authorization ?? '' };
    const answer = invented ? { status: invented[0], text: JSON.stringify(invented[1]) }
      : await family.request(method, `${pathname}${search}`, { headers, body: sent || undefined }).catch((error) => {
        if (request.socket.destroyed) return null; // the test is over, and the browser has left
        throw error;
      });
    if (!answer) return undefined;
    // It has done what it was asked for, and the page never hears about it.
    if (mirror.trouble.losesAnswers && method !== 'GET') {
      mirror.trouble.losesAnswers -= 1;
      return request.socket.destroy();
    }
    response.writeHead(answer.status, { 'Content-Type': 'application/json' });
    return response.end(mirror.token ? answer.text.replaceAll(keyOf(family.token), keyOf(mirror.token)) : answer.text);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();

  return Object.assign(mirror, {
    port,
    url: `http://127.0.0.1:${port}/`,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => { server.close(resolve); });
      await family.close();
    },
  });
};
