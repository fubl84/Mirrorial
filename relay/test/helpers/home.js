import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotes } from '../../../backend/src/notes/store.js';
import { makeSigner, publicKeyOf, readLink, sign } from '../../../backend/src/phones/letters.mjs';
import { post as postOverHttp } from '../../../backend/src/phones/post.js';
import { createPhones } from '../../../backend/src/phones/service.js';
import { hear, join as askToJoin } from '../../../remote_ui/phone/relay.js';
import { WORD } from './ends.js';

// The real mirror and the real phone at both ends of the relay. Only the browser is missing, and with it the place for the key.

export const HOUSEHOLD = { members: [{ id: 'member_1', name: 'Lena Muster', shareInBrief: true }, { id: 'member_2', name: 'Ben Muster', shareInBrief: false }] };

export const until = async (isSo, what = `${isSo}`) => {
  for (let tries = 0; tries < 400; tries += 1) {
    const value = await isSo();
    if (value) return value;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error(`It did not happen: ${what}`);
};

//   -> { phones, notes, list(), refused, bring(letter), restart(), isSure }
export const startHome = async (t, relay, { household = HOUSEHOLD } = {}) => {
  const place = mkdtempSync(join(tmpdir(), 'mirrorial-home-'));
  const paths = { phones: join(place, 'phones.json'), phoneNotes: join(place, 'phone-notes.json'), notes: join(place, 'notes.json') };
  const home = { isSure: true, paths, household, refused: [], asked: [] };
  t.mock.method(console, 'warn', (text) => { home.refused.push(text.replace('[phones] A letter was refused: ', '').replace(/\.$/, '')); });

  // Somebody between the relay and the mirror, or the relay itself, who answers what he likes.
  let answer = null;
  home.bring = async (letter) => {
    const before = home.refused.length;
    await until(() => answer);
    answer({ status: 200, json: { letters: [{ id: '0123456789abcdef', kind: 'note', ...letter }] } });
    answer = null;
    await until(() => home.refused.length > before || home.isTaken?.(), 'the mirror has judged the letter');
    return home.refused.at(-1);
  };
  const post = async (address, path, body, options = {}) => {
    home.asked.push({ path, body });
    if (!options.wait) return postOverHttp(address, path, body, options);
    const leaves = new AbortController();
    const signal = AbortSignal.any([options.signal, leaves.signal]);
    let mine;
    const between = new Promise((resolve) => { mine = resolve; });
    answer = mine;
    try {
      return await Promise.race([postOverHttp(address, path, body, { ...options, signal }), between]);
    } finally {
      leaves.abort();
      if (answer === mine) answer = null;
    }
  };

  const start = () => {
    const things = { isClockSure: () => home.isSure, now: () => relay.time };
    home.notes = createNotes({ ...things, path: paths.notes, timeZone: async () => 'Europe/Berlin' });
    home.phones = createPhones({
      ...things, paths, notes: home.notes, readHousehold: async () => home.household, post, pause: (ms, signal) => new Promise((resolve) => {
        const timer = setTimeout(resolve, 20);
        signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); });
      }),
    });
    home.phones.start();
  };
  start();
  home.restart = async () => {
    await home.phones.stop();
    start();
  };
  home.list = () => home.notes.list();
  home.isListening = () => until(async () => (await home.phones.show()).connection.state === 'works');
  t.after(async () => {
    await home.phones.stop();
    rmSync(place, { recursive: true, force: true });
  });
  return home;
};

export const switchOn = async (home, relay) => {
  await home.phones.setServer(`${relay.url()}/#${WORD}`);
  await home.phones.switchTo(true);
  await home.isListening();
};

// A phone in the hand of somebody who has seen the code.
export const usePhone = async (relay, link, device = 'iphone') => {
  const pair = await makeSigner(false);
  const key = { publicKey: await publicKeyOf(pair), sign: (purpose, body) => sign(pair.privateKey, purpose, body) };
  const phone = await askToJoin(readLink(link), key, device, relay.url());
  return phone && { ...phone, sign: key.sign };
};
export const letIn = async (home, relay, who) => {
  const { link } = await home.phones.invite(who);
  const phone = await usePhone(relay, link);
  const { number } = await until(async () => (await home.phones.show()).pairing?.number && (await home.phones.show()).pairing);
  await home.phones.letIn(number);
  await until(() => hear(phone, relay.url()), 'the relay knows the phone');
  return { ...phone, seen: number };
};
