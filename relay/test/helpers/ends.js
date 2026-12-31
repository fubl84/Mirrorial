import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createRelay } from '../../server.js';

// The two ends of the relay for its own tests, with nothing but Node: what they say is right in form, and what is in a closed note is
// only noise. The real ends are in way.test.js.

export const WORD = 'a-word-only-for-tests';
export const HOUR = 3600_000;
export const NOON = Date.parse('2026-03-18T11:00:00Z');

const hash = (...parts) => createHash('sha256').update(parts.join('|')).digest();
export const noise = (bytes) => randomBytes(bytes).toString('base64url');
export const letterId = () => randomBytes(8).toString('hex');

const makeKey = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
  return {
    key: point.toString('base64url'),
    sign: (purpose, body) => sign('sha256', Buffer.from(`mirrorial 1 ${purpose}\n${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url'),
  };
};
export const makePhone = () => {
  const { key, sign: write } = makeKey();
  return { key, sign: write, id: hash('phone', key).subarray(0, 12).toString('base64url') };
};

//   more  goes to createRelay()
//   -> ask(path, value, headers) -> { status, json, text, headers }, `time` can be changed
export const startRelay = async (t, more = {}) => {
  const world = { time: NOON };
  let relay;
  let port = 0;
  const start = async () => {
    relay = createRelay({ file: ':memory:', word: WORD, now: () => world.time, log: () => {}, ...more });
    port = await relay.listen(port);
  };
  await start();
  t.after(() => relay.close());
  return Object.assign(world, {
    sweep: () => relay.sweep(),
    restart: async () => {
      await relay.close();
      await new Promise((resolve) => { setTimeout(resolve, 50); }); // so that fetch() here notices that its connections are gone
      await start();
    },
    url: () => `http://127.0.0.1:${port}`,
    ask: async (path, value, { headers = {}, signal } = {}) => {
      const answer = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', body: typeof value === 'string' ? value : JSON.stringify(value), headers, signal });
      const text = await answer.text();
      return { status: answer.status, json: JSON.parse(text), text, headers: Object.fromEntries(answer.headers) };
    },
  });
};

export const joinMirror = async (relay, { word = WORD } = {}) => {
  const { key: signKey, sign: write } = makeKey();
  const sealKey = makeKey().key;
  const mirror = {
    address: hash('address', signKey, sealKey).subarray(0, 16).toString('base64url'),
    logIn: async () => {
      const { question } = (await relay.ask('/1/hello', {})).json;
      const body = JSON.stringify({ signKey, sealKey, question, word });
      mirror.said = [body, { headers: { 'x-signature': write('login', body) } }];
      const answer = await relay.ask('/1/login', ...mirror.said);
      mirror.session = answer.json.session;
      return answer;
    },
    ask: (path, value, options) => relay.ask(path, value, { headers: { authorization: `Bearer ${mirror.session}` }, ...options }),
    letIn: (phones, slot = null, slotEnds = null) => mirror.ask('/1/phones', { phones: phones.map(({ id, key }) => [id, key]), slot, slotEnds }),
    fetch: ({ got = [], receipts = [], wait = 0, ...options } = {}) => mirror.ask('/1/letters', { got, receipts, wait }, options),
    receipt: (note, phone, more = {}) => {
      const body = JSON.stringify({ to: mirror.address, id: note.id, state: 'shown' });
      return { id: note.id, phone: phone.id, until: note.until, body, signature: write('receipt', body), ...more };
    },
  };
  mirror.login = await mirror.logIn();
  return mirror;
};

// -> { id, until, send() }, a closed note of this phone
export const noteOf = (relay, mirror, phone, { signer = phone, ...more } = {}) => {
  const note = { v: 1, to: mirror.address, from: phone.id, id: letterId(), until: relay.time + HOUR, enc: noise(65), ct: noise(1040), ...more };
  const body = JSON.stringify(note);
  return { ...note, body, send: () => relay.ask('/1/note', body, { headers: { 'x-signature': signer.sign('note', body) } }) };
};
export const statusOf = (relay, mirror, phone) => {
  const body = JSON.stringify({ to: mirror.address, from: phone.id, at: relay.time });
  return relay.ask('/1/status', body, { headers: { 'x-signature': phone.sign('status', body) } });
};
