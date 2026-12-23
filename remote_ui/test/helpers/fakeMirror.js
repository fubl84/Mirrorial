import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { differences, typeAt } from '../../src/settings/changes.js';
import { getAt, isObject } from '../../src/settings/paths.js';
import { sectionOf, treeOf } from '../../src/settings/sections.js';

// A mirror that answers as the contract says (backend/test/fixtures/contract), until the tests can run against the backend
// itself. It keeps everything in memory.

const CONTRACT = new URL('../../../backend/test/fixtures/contract/', import.meta.url);
export const contract = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, CONTRACT)));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const MOST_STATES = 20;

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  return isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value;
};
export const revisionOf = (value) => createHash('sha256').update(JSON.stringify(sorted(value))).digest('hex').slice(0, 16);
const withRevisions = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { revision: revisionOf(value), value }]));

const nameAt = (tree, path) => {
  const parts = path.split('/');
  const things = parts.map((part, index) => getAt(tree, parts.slice(0, index + 1).join('/'))).filter(isObject);
  return things.map(({ name, label, entityId }) => (entityId ? name || entityId : name ?? label)).findLast((name) => typeof name === 'string') ?? '';
};
// What the tests need of the rules of the backend.
const refusedIn = (tree) => [
  ...tree.household.members.flatMap(({ id, name, birthdate }) => [
    ...(name.trim() ? [] : [{ path: `/household/members/${id}/name`, code: 'missing' }]),
    ...(birthdate === '' || /^\d{4}-\d{2}-\d{2}$/.test(birthdate) ? [] : [{ path: `/household/members/${id}/birthdate`, code: 'unreadable' }]),
  ]),
  ...(Number.isInteger(tree.theme.fontSizeBase) ? [] : [{ path: '/theme/fontSizeBase', code: 'wrong_type' }]),
];

const PLACES = ['Bremen', 'Delmenhorst'].map((name, index) => ({
  label: `${name}, Deutschland`, address: `Lindenweg 4, ${name}`, name, admin1: '', country: 'Deutschland', ...[{ latitude: 53.0758, longitude: 8.8072 }, { latitude: 53.0508, longitude: 8.6316 }][index], timezone: 'Europe/Berlin', picked: true,
}));

//   folder  of the built page
//   token   the access token, '' = none is needed
export const startMirror = async ({ folder, token = '' }) => {
  const settings = contract('settings');
  const start = contract('answers').find(({ request }) => request.path === '/api/history').answer;
  const mirror = {
    token,
    settings,
    history: start.states.map((state) => ({ ...state, sections: null })),
    questions: ['q1', 'q2', 'q3'].map((id) => ({ id })),
    state: contract('state'),
    requests: [],
    // { losesAnswers: count, isDown: true, waits: milliseconds, refusesKeys: code }
    trouble: {},
  };
  // Every answer is from now, so that the picture does not stand still.
  mirror.sign = () => ({ ...mirror.state, mirror: { ...mirror.state.mirror, lastSeenAt: mirror.lastSeenAt ?? new Date().toISOString() } });
  const keep = (changes) => {
    mirror.history = [{ id: mirror.history[0].id + 1, at: new Date().toISOString(), changes, secrets: [], sections: structuredClone(mirror.settings.sections) }, ...mirror.history].slice(0, MOST_STATES);
  };
  mirror.history[0].sections = structuredClone(settings.sections);
  // The earlier states of the contract have no values. They get the present ones, but for the place of the weather.
  mirror.history.slice(1).forEach((state) => {
    state.sections = structuredClone(settings.sections);
    Object.assign(state.sections.mirror.value.modules.weather_1.config, { location: 'Delmenhorst, Deutschland', lat: 53.0508, lon: 8.6316 });
    state.sections.mirror.revision = revisionOf(state.sections.mirror.value);
  });

  const pick = (names) => Object.fromEntries(names.map((name) => [name, mirror.settings.sections[name]]));
  const tree = () => treeOf(mirror.settings.sections);
  const store = (sections) => {
    const before = tree();
    Object.assign(mirror.settings.sections, sections);
    const now = tree();
    keep(differences(before, now).map(({ path }) => ({ path, name: nameAt(now, path) || nameAt(before, path), module: typeAt(now, path) ?? typeAt(before, path) ?? '' })));
  };
  const historyAnswer = () => ({ newest: mirror.history[0].id, states: mirror.history.map(({ sections, ...state }) => state) });

  const routes = {
    'GET /settings': () => [200, mirror.settings],
    'PUT /settings': (body) => {
      const names = Object.keys(body);
      const newest = () => mirror.history[0].id;
      if (names.some((name) => body[name].revision !== mirror.settings.sections[name].revision)) return [409, { sections: pick(names), newest: newest() }];
      const next = withRevisions(Object.fromEntries(names.map((name) => [name, body[name].value])));
      const refused = refusedIn(treeOf({ ...mirror.settings.sections, ...next }));
      if (refused.length) return [422, refused];
      if (names.some((name) => next[name].revision !== mirror.settings.sections[name].revision)) store(next);
      return [200, { sections: pick(names), newest: newest() }];
    },
    'GET /history': () => [200, historyAnswer()],
    'GET /state': () => [200, mirror.sign()],
    'GET /brief/questions': () => [200, { questions: mirror.questions }],
    'GET /brief/places': (body, query) => [200, { places: PLACES.filter(({ label }) => label.toLowerCase().includes(query.get('q').toLowerCase())) }],
    'GET /security/status': () => [200, { authenticated: true, authRequired: Boolean(mirror.token) }],
    'POST /system/restart-display': () => [200, { ok: true }],
  };
  const answerTo = (method, path, query, body) => {
    const [, restored] = path.match(/^\/history\/(\d+)\/restore$/) ?? [];
    if (method === 'POST' && restored) {
      if (body.newest !== mirror.history[0].id) return [409, historyAnswer()];
      const { sections } = mirror.history.find(({ id }) => id === Number(restored));
      const names = Object.keys(sections).filter((name) => sections[name].revision !== mirror.settings.sections[name].revision);
      store(structuredClone(sections));
      return [200, { sections: pick(names), newest: mirror.history[0].id }];
    }
    const [, secret] = path.match(/^\/secrets\/(.+)$/) ?? [];
    if (secret) {
      const name = decodeURIComponent(secret);
      if (method === 'PUT' && mirror.trouble.refusesKeys && !body.untested) return [422, { error: 'The key was not saved', details: 'The service refuses the key.', code: mirror.trouble.refusesKeys }];
      mirror.settings.secrets[name] = method === 'PUT' && { host: body.address ?? '', user: body.user ?? '' };
      return [200, { secrets: { [name]: mirror.settings.secrets[name] } }];
    }
    return routes[`${method} ${path}`]?.(body, query) ?? [404, { error: 'There is nothing at this address', details: '', code: 'no_such_address' }];
  };

  const send = (response, status, data) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(data));
  };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://mirror');
    if (mirror.trouble.isDown) return request.socket.destroy();
    if (!url.pathname.startsWith('/api/')) {
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      try {
        const content = readFileSync(join(folder, file));
        response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
        return response.end(content);
      } catch {
        response.writeHead(404);
        return response.end();
      }
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
    const path = url.pathname.slice('/api'.length);
    mirror.requests.push({ method: request.method, path, body });
    if (mirror.trouble.waits && request.method !== 'GET') await new Promise((resolve) => { setTimeout(resolve, mirror.trouble.waits); });
    if (mirror.token && request.headers.authorization !== `Bearer ${mirror.token}`) {
      return path === '/security/status'
        ? send(response, 200, { authenticated: false, authRequired: true })
        : send(response, 401, { error: 'Authentication required.', authRequired: true });
    }
    const [status, data] = answerTo(request.method, path, url.searchParams, body);
    // It has done what it was asked for, and the page never hears about it.
    if (mirror.trouble.losesAnswers && request.method !== 'GET') {
      mirror.trouble.losesAnswers -= 1;
      return request.socket.destroy();
    }
    return send(response, status, data);
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();

  return Object.assign(mirror, {
    port,
    url: `http://127.0.0.1:${port}/`,
    tree,
    // Somebody saves on another device.
    save: (change) => {
      const next = change(tree());
      store(withRevisions(Object.fromEntries(Object.keys(mirror.settings.sections).map((name) => [name, sectionOf(mirror.settings.sections, name, next)]))));
    },
    stop: () => {
      server.closeAllConnections();
      return new Promise((resolve) => { server.close(resolve); });
    },
  });
};
