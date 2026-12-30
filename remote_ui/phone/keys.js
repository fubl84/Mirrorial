import { makeSigner, publicKeyOf, sign } from '../../backend/src/phones/letters.mjs';

// The one place that knows how this phone keeps its key and what it has sent. The browser holds the key itself and gives it to nobody,
// also not to this page: it can only be asked to sign.
//
// Whoever wants another way, for example passkeys because an iPhone forgets this one, changes this file alone. What the rest of the
// page needs is { publicKey, sign(purpose, body) }, and to find it again.

const STORE = 'phone';
const ME = 'me';

const open = () => new Promise((resolve, reject) => {
  const asked = indexedDB.open('mirrorial-phone', 1);
  asked.onupgradeneeded = () => asked.result.createObjectStore(STORE);
  asked.onsuccess = () => resolve(asked.result);
  asked.onerror = () => reject(asked.error);
  asked.onblocked = () => reject(new Error('blocked'));
});
const run = async (mode, act) => {
  const database = await open();
  try {
    return await new Promise((resolve, reject) => {
      const turn = database.transaction(STORE, mode);
      const asked = act(turn.objectStore(STORE));
      turn.oncomplete = () => resolve(asked.result);
      turn.onerror = () => reject(turn.error);
      turn.onabort = () => reject(turn.error);
    });
  } finally {
    database.close();
  }
};

const signerOf = (pair) => (purpose, body) => sign(pair.privateKey, purpose, body);

// -> { publicKey, sign, pair }
export const makeKey = async () => {
  const pair = await makeSigner(false);
  return { pair, publicKey: await publicKeyOf(pair), sign: signerOf(pair) };
};

//   phone  what join() of relay.js gives, with `pair` of the key and `notes`, what was sent from here and is not over
export const keepPhone = ({ sign: _, ...phone }) => run('readwrite', (store) => store.put(phone, ME));
// -> null when there is none
export const loadPhone = async () => {
  const phone = await run('readonly', (store) => store.get(ME));
  return phone ? { ...phone, sign: signerOf(phone.pair) } : null;
};
