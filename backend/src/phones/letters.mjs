import { AEAD_AES_256_GCM, CipherSuite, KDF_HKDF_SHA256, KEM_DHKEM_P256_HKDF_SHA256 } from 'hpke';

// What a phone outside and the mirror have to agree on, for both of them: the addresses, the signatures, the closed notes and the code
// that lets a phone in. Only WebCrypto and HPKE (RFC 9180), nothing of our own. Between them stands a relay, and neither trusts it.
//
//   keys and signatures  P-256, because older iPhones know no other curve. Written as base64url
//   a closed note        { v, to, from, id, until, enc, ct }: the first five are open, because the relay needs them, and all of them count
//                        for the lock. So nobody can put another name or another end on a note
//   in it                { kind: 'note', text, lasts, writesItself, sent } or { kind: 'away', note }, the id of a note of before

const VERSION = 1;
const SPACE = `mirrorial ${VERSION}`; // a signature for this is good for nothing else
const CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGNATURE = { name: 'ECDSA', hash: 'SHA-256' };
const ROOM = 1024; // bytes. Every note is this long, so the relay cannot tell a short one from a long one
const suite = new CipherSuite(KEM_DHKEM_P256_HKDF_SHA256, KDF_HKDF_SHA256, AEAD_AES_256_GCM);
const { crypto } = globalThis;

const HOUR = 3600_000;
export const LONGEST = 49 * HOUR; // "Tomorrow too" with some room
export const INVITED = HOUR / 6; // how long a code lets a phone in
export const STATES = ['home', 'shown', 'away', 'full', 'often'];

const bytesOf = (text) => new TextEncoder().encode(text);
export const toText = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const toBytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0));
const random = (count) => crypto.getRandomValues(new Uint8Array(count));
const hash = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytesOf(parts.join('|'))));

export const newSecret = () => toText(random(32));
export const newNoteId = () => [...random(8)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// ---- Signatures ----

//   canLeave  the mirror writes its key into a file. The one of a phone never leaves the browser
export const makeSigner = (canLeave) => crypto.subtle.generateKey(CURVE, canLeave, ['sign', 'verify']);
export const publicKeyOf = async ({ publicKey }) => toText(await crypto.subtle.exportKey('raw', publicKey));
const signedBytes = (purpose, body) => bytesOf(`${SPACE} ${purpose}\n${body}`);
export const sign = async (privateKey, purpose, body) => toText(await crypto.subtle.sign(SIGNATURE, privateKey, signedBytes(purpose, body)));
export const isSignedBy = async (key, purpose, body, signature) => {
  try {
    const publicKey = await crypto.subtle.importKey('raw', toBytes(key), CURVE, false, ['verify']);
    return await crypto.subtle.verify(SIGNATURE, publicKey, toBytes(signature), signedBytes(purpose, body));
  } catch {
    return false;
  }
};

// ---- Who is who ----

// The address of a mirror is made of its two public keys. So a phone sees it when the relay gives it others.
export const addressOf = async (signKey, sealKey) => toText((await hash('address', signKey, sealKey)).slice(0, 16));
export const phoneIdOf = async (key) => toText((await hash('phone', key)).slice(0, 12));
// What the relay learns of the secret in the code.
export const slotOf = async (secret) => toText(await hash('slot', secret));
// Both show this number. Another one means that somebody else has used the code.
export const numberOf = async (sealKey, phoneKey, secret) => String(new DataView((await hash('number', sealKey, phoneKey, secret)).buffer).getUint32(0) % 1_000_000).padStart(6, '0');

// ---- Closing and opening ----

export const makeSealer = async () => {
  const { privateKey, publicKey } = await suite.GenerateKeyPair(true);
  return { private: toText(await suite.SerializePrivateKey(privateKey)), public: toText(await suite.SerializePublicKey(publicKey)) };
};
export const openSealer = async (stored) => ({
  privateKey: await suite.DeserializePrivateKey(toBytes(stored.private), false), publicKey: await suite.DeserializePublicKey(toBytes(stored.public)),
});

const filled = (value) => {
  const text = bytesOf(JSON.stringify(value));
  if (text.length > ROOM - 2) throw new Error('This is too long for a note.');
  const room = new Uint8Array(ROOM);
  new DataView(room.buffer).setUint16(0, text.length);
  room.set(text, 2);
  return room;
};
const contentOf = (room) => JSON.parse(new TextDecoder().decode(room.slice(2, 2 + new DataView(room.buffer, room.byteOffset).getUint16(0))));

const close = async (sealKey, value, about, more) => {
  const { encapsulatedSecret, ciphertext } = await suite.Seal(await suite.DeserializePublicKey(toBytes(sealKey)), filled(value), { info: bytesOf(SPACE), aad: bytesOf(about.join('|')), ...more });
  return { enc: toText(encapsulatedSecret), ct: toText(ciphertext) };
};
const open = async (sealer, { enc, ct }, about, more) => contentOf(await suite.Open(sealer, toBytes(enc), toBytes(ct), { info: bytesOf(SPACE), aad: bytesOf(about.join('|')), ...more }));

const aboutNote = ({ to, from, id, until }) => ['note', to, from, id, until];
//   phone  { to, id, sealKey, sign: (purpose, body) => Promise }
//   -> { body, signature }, what the relay keeps and the mirror gets
export const closeNote = async (phone, { id, until, ...content }) => {
  const head = { v: VERSION, to: phone.to, from: phone.id, id, until };
  const body = JSON.stringify({ ...head, ...await close(phone.sealKey, content, aboutNote(head)) });
  return { body, signature: await phone.sign('note', body) };
};
export const openNote = (sealer, note) => open(sealer, note, aboutNote(note));

const withSecret = (secret) => ({ psk: toBytes(secret), pskId: bytesOf('let a phone in') });
const aboutPair = ({ to, slot }) => ['pair', to, slot];
// Only who has seen the code can write this, and only this mirror can read it.
export const closePair = async ({ to, sealKey, secret }, content) => {
  const head = { to, slot: await slotOf(secret) };
  return JSON.stringify({ ...head, ...await close(sealKey, content, aboutPair(head), withSecret(secret)) });
};
export const openPair = (sealer, letter, secret) => open(sealer, letter, aboutPair(letter), withSecret(secret));

// ---- The answer of the mirror ----

//   state  'home' it has it, 'shown' it is on the glass, 'away' somebody has taken it away, 'full' there were too many notes,
//          'often' too many came in one hour
//   at     since when
export const receiptOf = ({ to, id, state, at, until }) => JSON.stringify({ to, id, state, at, until });
export const readReceipt = async (signKey, to, { body, signature }) => {
  if (!await isSignedBy(signKey, 'receipt', body, signature)) return null;
  const receipt = JSON.parse(body);
  return receipt.to === to && STATES.includes(receipt.state) ? receipt : null;
};

// ---- The code for the camera ----

const LINK = /#1\.([\w-]{22})\.([\w-]{43})\.([\w-]{87})\.([\w-]*)$/;
const ABOUT = /^([0-9a-f]{6}) ([01]) (.+)$/s;
// Everything stands behind the "#", which a browser sends to nobody.
//   isNamed  the mirror writes the name below a note
export const linkOf = ({ relay, to, secret, sealKey, name, color, isNamed }) => (
  `${relay}/#${VERSION}.${to}.${secret}.${sealKey}.${toText(bytesOf(`${color.slice(1)} ${isNamed ? 1 : 0} ${name}`))}`);
// -> null when it is none
export const readLink = (text) => {
  const [, to, secret, sealKey, about] = LINK.exec(text.trim()) ?? [];
  if (!to) return null;
  try {
    const [, color, isNamed, name] = ABOUT.exec(new TextDecoder('utf-8', { fatal: true }).decode(toBytes(about)));
    return { to, secret, sealKey, name, color: `#${color}`, isNamed: isNamed === '1' };
  } catch {
    return null;
  }
};
