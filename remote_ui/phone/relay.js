import {
  INVITED, addressOf, closeNote, closePair, numberOf, phoneIdOf, readReceipt, slotOf,
} from '../../backend/src/phones/letters.mjs';
import { now, setByRelay } from './clock.js';

// What the phone says to the relay, and what it believes of the answers: nothing that the mirror has not signed.

const PATIENCE = 15_000; // ms

// Nothing came back, or something that is not from the relay, like the login page of a hotel.
export class NoAnswer extends Error {}
// The relay does not take it. `code` is 'too_many', 'time' or 'refused'.
export class Refusal extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

//   base  '' for the page itself, which comes from the same address
const ask = async (base, path, body, signature = '') => {
  let answer;
  let json;
  try {
    answer = await fetch(`${base}${path}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-Signature': signature }, signal: AbortSignal.timeout(PATIENCE), redirect: 'error' });
    json = await answer.json();
  } catch {
    throw new NoAnswer();
  }
  setByRelay(answer.headers.get('Date'));
  if (answer.status === 429) throw new Refusal('too_many');
  if (answer.status === 422) throw new Refusal('time');
  if (![200, 202, 403].includes(answer.status)) throw new NoAnswer();
  return answer.status === 403 ? null : json;
};

// Asks to be let in.
//   key     { publicKey, sign } of keys.js
//   device  'iphone', 'ipad', 'android' or 'other'
//   -> the phone as it is kept, or null when the code is not good any more
export const join = async ({ to, secret, sealKey, name, color, isNamed }, key, device, base = '') => {
  const slot = await slotOf(secret);
  const said = { key: key.publicKey, device, signature: await key.sign('pair', slot) };
  if (!await ask(base, '/1/pair', await closePair({ to, sealKey, secret }, said))) return null;
  return {
    to, sealKey, id: await phoneIdOf(key.publicKey), slot, name, color, isNamed, number: await numberOf(sealKey, key.publicKey, secret), asksUntil: now() + INVITED, isIn: false,
  };
};

const send = async (phone, note, base) => {
  const { body, signature } = await closeNote(phone, note);
  if (!await ask(base, '/1/note', body, signature)) throw new Refusal('refused');
};
//   note  { id, until, text, lasts, writesItself, sent }
export const sendNote = (phone, note, base = '') => send(phone, { ...note, kind: 'note' }, base);
//   id  a new one, because this is a letter of its own
export const askToTakeAway = (phone, note, id, base = '') => send(phone, { id, until: note.until, kind: 'away', note: note.id }, base);

// -> what the mirror has said about the notes of this phone, { [id]: { state, at, until } }. null when it is not known there
export const hear = async (phone, base = '') => {
  const body = JSON.stringify({ to: phone.to, from: phone.id, at: now() });
  const answer = await ask(base, '/1/status', body, await phone.sign('status', body));
  if (!answer) return null;
  const { signKey, receipts } = answer;
  // The address is made of the keys, so another key can only come from the relay.
  if (await addressOf(signKey, phone.sealKey) !== phone.to || !Array.isArray(receipts)) throw new NoAnswer();
  const read = await Promise.all(receipts.map((receipt) => readReceipt(signKey, phone.to, receipt)));
  return Object.fromEntries(read.filter(Boolean).map(({ id, state, at, until }) => [id, { state, at, until }]));
};
