import { access, signIn, wantLogin } from './access.js';

// The one way to the mirror.

export const API_BASE = '/api';
const PATIENCE_MS = 30_000;

//   status    0 when there was no answer
//   isSilent  the mirror did not answer
//   code      of the answer, or 'signed_out' when somebody closed the login
//   body      the whole answer
export class MirrorError extends Error {
  constructor(status, body) {
    super(body?.error || `The mirror answered ${status}`);
    Object.assign(this, { status, body, isSilent: status === 0, code: body?.code || '', details: body?.details || body?.error || '' });
  }
}

const listeners = new Set();
// Calls (isSilent, answer) after every try.
export const onAnswer = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const tell = (isSilent, answer) => listeners.forEach((listener) => listener(isSilent, answer));

const ask = async (method, path, body, token, patience) => {
  const patienceEnds = new AbortController();
  const timer = setTimeout(() => patienceEnds.abort(), patience);
  try {
    const answer = await fetch(`${API_BASE}${path}`, {
      method,
      signal: patienceEnds.signal,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // The text belongs to it: the connection can break in the middle.
    const text = await answer.text();
    let data = null;
    try { data = JSON.parse(text); } catch {
      // A page and not an answer: this version of the mirror does not know the address. Anything else was cut off on its way.
      if (answer.ok && !answer.headers.get('Content-Type')?.includes('text/html')) return { status: 0 };
    }
    return { status: answer.status, ok: answer.ok, data, date: answer.headers.get('Date') };
  } catch {
    return { status: 0 };
  } finally {
    clearTimeout(timer);
  }
};

//   code  the PIN or the access token
// -> the key for this device. Throws a MirrorError
export const logIn = async (code) => {
  const { status, ok, data } = await ask('POST', '/security/login', { code }, '', PATIENCE_MS);
  if (ok && data?.deviceKey) return data.deviceKey;
  throw new MirrorError(status, data);
};

// Changes the access token for a key as soon as the mirror has taken it. When this answer gets lost, the device stays in and the
// next question tries it again. Two tabs do no harm, because they get the same key.
let isChanging = false;
const changeToken = async () => {
  const { token, isToChange } = access.get();
  if (!isToChange || isChanging) return;
  isChanging = true;
  const { data } = await ask('GET', '/security/status', undefined, token, PATIENCE_MS);
  isChanging = false;
  if (data?.deviceKey && access.get().token === token) signIn(data.deviceKey);
};

//   params      what goes behind the "?"
//   patience    in milliseconds, for what takes long on the mirror
//   isByItself  nobody pressed anything for this
export const request = async (method, path, { body, params, patience = PATIENCE_MS, isByItself = false } = {}) => {
  const query = new URLSearchParams(Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== null)).toString();
  const { token } = access.get();
  const answer = await ask(method, `${path}${query && `?${query}`}`, body, token, patience);
  tell(answer.status === 0, answer);
  if (answer.status === 401) {
    if (await wantLogin(token, isByItself)) return request(method, path, { body, params, patience, isByItself });
    throw new MirrorError(401, { code: 'signed_out' });
  }
  // An address that this version of the mirror does not know can answer with the page itself.
  if (answer.ok && answer.data === null) throw new MirrorError(404, { code: 'no_such_address' });
  if (!answer.ok) throw new MirrorError(answer.status, answer.data);
  changeToken();
  return answer.data;
};

export const api = {
  get: (path, options) => request('GET', path, options),
  put: (path, body, options) => request('PUT', path, { ...options, body }),
  post: (path, body = {}, options = undefined) => request('POST', path, { ...options, body }),
  delete: (path, options) => request('DELETE', path, options),
};
