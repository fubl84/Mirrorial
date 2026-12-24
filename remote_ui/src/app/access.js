import { createStore } from '../settings/createStore.js';

// What this device shows the mirror to be let in: where it comes from, and what happens when the mirror refuses it.
//
// It is a key that the mirror makes from its access token. The access token itself opens more, for example the backup file with
// keys, so no device keeps it: somebody who finds a phone or a laptop could read it there.

const KEY = 'mirrorial.deviceKey';
// A device from before the key has the access token itself here. What came through the address waits here too, because it can be
// either. The mirror gives the key for it (api.js), and then this place is empty.
const TO_CHANGE = 'mirrorial.accessToken';

const read = (place) => {
  try { return window.localStorage.getItem(place) || ''; } catch { return ''; }
};
const write = (place, token) => {
  try { window.localStorage.setItem(place, token); } catch { /* without storage it only counts until the page is closed */ }
};
const clear = (place) => {
  try { window.localStorage.removeItem(place); } catch { /* there is nothing */ }
};
// What waits to be changed came last.
const readAny = () => read(TO_CHANGE) || read(KEY);

//   token       what goes with every question to the mirror
//   isToChange  it can be the access token itself
//   isAsking    the login is open
//   isOut       the mirror wants the token, and somebody closed the login
//   typed       { code, hadPin } right after a login with the access token, until a PIN is chosen or put off. It is never stored
export const access = createStore({ token: readAny(), isToChange: Boolean(read(TO_CHANGE)), isAsking: false, isOut: false, typed: null });

let waiting = [];
const answerAll = (isIn) => {
  waiting.forEach((answer) => answer(isIn));
  waiting = [];
};
const use = (token, isToChange) => {
  access.set({ token, isToChange, isAsking: false, isOut: false });
  answerAll(true);
};

export const signIn = (key) => {
  write(KEY, key); // before the other one goes, so that a page that is closed in between is still in
  clear(TO_CHANGE);
  use(key, false);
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
  [TO_CHANGE, KEY].filter((place) => read(place) === used).forEach(clear);
  // Another tab may have the new one already.
  const kept = readAny();
  if (kept) {
    use(kept, kept === read(TO_CHANGE));
    return Promise.resolve(true);
  }
  if (isByItself && access.get().isOut) return Promise.resolve(false);
  access.set({ token: '', isToChange: false, isAsking: true });
  return new Promise((resolve) => { waiting.push(resolve); });
};

// A phone gets its key through a QR code. It stands behind the "#", because a browser never sends that part. The page keeps it
// and takes it out of the address line.
export const addressWithKey = (key) => `${window.location.origin}/#access=${encodeURIComponent(key)}`;
export const takeTokenFromAddress = () => {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('access');
  if (!token) return;
  window.history.replaceState(null, '', `${window.location.pathname}#/home`);
  write(TO_CHANGE, token);
  use(token, true);
};
