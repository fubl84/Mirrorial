import { createStore } from '../settings/createStore.js';

// The access token of the mirror: where it comes from, and what happens when the mirror refuses it.

const KEPT = 'mirrorial.accessToken';

const read = () => {
  try { return window.localStorage.getItem(KEPT) || ''; } catch { return ''; }
};
const write = (token) => {
  try {
    if (token) window.localStorage.setItem(KEPT, token);
    else window.localStorage.removeItem(KEPT);
  } catch { /* without storage it only counts until the page is closed */ }
};

//   isAsking  the login is open
//   isOut     the mirror wants the token, and somebody closed the login
export const access = createStore({ token: read(), isAsking: false, isOut: false });

let waiting = [];
const answerAll = (isIn) => {
  waiting.forEach((answer) => answer(isIn));
  waiting = [];
};

export const signIn = (token) => {
  write(token);
  access.set({ token, isAsking: false, isOut: false });
  answerAll(true);
};
export const postponeLogin = () => {
  access.set({ isAsking: false, isOut: true });
  answerAll(false);
};
// Asks for the token. A question that the page asks by itself does not open the login again after somebody closed it.
//   used  the token that was refused
// -> whether there is another one now
export const wantLogin = (used, isByItself) => {
  if (used !== access.get().token) return Promise.resolve(true);
  // Another tab may have the new one already.
  const kept = read();
  if (kept && kept !== used) {
    signIn(kept);
    return Promise.resolve(true);
  }
  if (isByItself && access.get().isOut) return Promise.resolve(false);
  write('');
  access.set({ token: '', isAsking: true });
  return new Promise((resolve) => { waiting.push(resolve); });
};

// A phone gets the token through a QR code. It stands behind the "#", because a browser never sends that part. The page keeps
// it and takes it out of the address line.
export const addressWithToken = (token) => `${window.location.origin}/#access=${encodeURIComponent(token)}`;
export const takeTokenFromAddress = () => {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('access');
  if (!token) return;
  window.history.replaceState(null, '', `${window.location.pathname}#/home`);
  signIn(token);
};
