import { tidy } from '../../backend/src/notes/text.mjs';
import { newNoteId, readLink, slotOf } from '../../backend/src/phones/letters.mjs';
import { createStore } from '../src/settings/createStore.js';
import { now } from './clock.js';
import { device, isApple, isOnHomeScreen } from './device.js';
import { keepPhone, loadPhone, makeKey } from './keys.js';
import { Refusal, askToTakeAway, hear, join, sendNote } from './relay.js';
import { endOf } from './times.js';

// What this phone is and does: it asks to be let in, sends notes and hears what has become of them.
//
//   view     'start' until it is known, 'homeScreen', 'noAnswer', 'asking', 'write', 'note' or 'unknown'
//   why      for 'unknown', a name in texts.unknown
//   phone    as join() of relay.js gives it, null before that. `used` are the codes that it need not try again
//   notes    [{ id, until, text, lasts, writesItself, sent, state, at, isLeaving }], what was sent from here and is not over.
//            `state` is what the mirror has said, null as long as it has said nothing
//   openNote the id of the one that 'note' shows
//   draft    { text, lasts, writesItself }
//   tried    the note that was sent without an answer. The same words again are the same note, so the mirror takes it only once
//   isSilent the relay did not answer the last time
export const phone = createStore({
  view: 'start', why: '', phone: null, notes: [], openNote: '', draft: { text: '', lasts: 'two_hours', writesItself: true }, tried: null, isSilent: false,
});
const { get, set } = phone;

const keep = async () => {
  const { phone: me, notes, draft, tried } = get();
  if (me) await keepPhone({ ...me, notes, draft, tried });
};
const isOver = ({ until }) => until <= now();
export const write = (change) => set(({ draft }) => ({ draft: { ...draft, ...change } }));

// ---- Hearing what has happened ----

const SOON = [400, 700, 1000, 1500, 2000, 3000]; // ms, while somebody looks at the page and waits
const LATER = 10_000;
const RARELY = 30_000;

const take = (heard) => set(({ phone: me, notes, tried, draft, view }) => {
  // The answer to it got lost, but the mirror has it.
  const hasCome = tried && heard[tried.id];
  const all = (hasCome ? [...notes, { ...tried, state: null, at: null }] : notes).filter((note) => !isOver(note));
  return {
    phone: { ...me, isIn: true },
    notes: all.map((note) => (heard[note.id] ? { ...note, state: heard[note.id].state, at: heard[note.id].at } : note)),
    ...(hasCome && { tried: null, openNote: tried.id, view: 'note', draft: draft.text.trim() === tried.text ? { ...draft, text: '' } : draft }),
    ...(['asking', 'unknown'].includes(view) && { view: 'write' }),
  };
});
const look = async () => {
  const { phone: me } = get();
  try {
    const heard = await hear(me);
    set({ isSilent: false });
    if (heard) {
      take(heard);
      if (!me.isIn) window.navigator.storage?.persist?.().catch(() => {}); // else the browser may throw it away when it needs room
    } else if (me.isIn) set({ view: 'unknown', why: 'gone' });
    else if (now() > me.asksUntil) set({ view: 'unknown', why: 'late' });
    await keep();
  } catch {
    set({ isSilent: true });
  }
};

const pauseAfter = (round) => {
  const { view, notes } = get();
  if (view === 'asking') return 2000;
  if (view === 'unknown') return LATER;
  const open = notes.filter((note) => !isOver(note));
  if (open.some(({ state, isLeaving }) => !state || state === 'home' || (isLeaving && state !== 'away'))) return SOON[round] ?? LATER;
  return open.length ? RARELY : 0;
};
let timer = null;
let turn = 0;
// Asks now, and again as long as something can change and somebody looks at the page.
export const listen = async () => {
  clearTimeout(timer);
  turn += 1;
  const mine = turn;
  for (let round = 0; ; round += 1) {
    if (!get().phone || document.hidden) return;
    await look();
    const pause = pauseAfter(round);
    if (mine !== turn || !pause) return;
    await new Promise((resolve) => { timer = setTimeout(resolve, pause); });
    if (mine !== turn) return;
  }
};

// ---- Being let in ----

const NEVER = 'This browser cannot keep a key.';
const linkHere = () => readLink(window.location.hash);

const goOnAs = ({ notes = [], draft, tried = null, ...me }) => {
  set(({ draft: empty }) => ({ phone: me, notes: notes.filter((note) => !isOver(note)), draft: draft ?? empty, tried, view: me.isIn ? 'write' : 'asking' }));
  listen();
};

//   kept  what this phone was before, null when it was nothing
const askToBeLetIn = async (link, kept) => {
  set({ view: 'start' });
  const here = linkHere();
  const used = [...new Set([...(kept?.used ?? []), await slotOf(link.secret), ...(here ? [await slotOf(here.secret)] : [])])].slice(-20);
  const key = await makeKey().catch(() => { throw new Error(NEVER); });
  const joined = await join(link, key, device);
  if (!joined) {
    if (kept?.isIn) goOnAs({ ...kept, used });
    else set({ view: 'unknown', why: 'code' });
    return;
  }
  const { draft } = get();
  await keepPhone({ ...joined, pair: key.pair, used, draft }).catch(() => { throw new Error(NEVER); });
  goOnAs({ ...joined, pair: key.pair, sign: key.sign, used, draft });
  window.history.replaceState(null, '', '/'); // the code is used up
};

export const start = async () => {
  try {
    const link = linkHere();
    if (link && isApple && !isOnHomeScreen()) {
      set({ view: 'homeScreen' });
      return;
    }
    const kept = await loadPhone().catch(() => { throw new Error(NEVER); });
    // The Home Screen of an iPhone opens the page every time with the link that it had first.
    if (link && !kept?.used.includes(await slotOf(link.secret))) await askToBeLetIn(link, kept);
    else if (kept) goOnAs(kept);
    else set({ view: 'unknown', why: 'new' });
  } catch (error) {
    set(error.message === NEVER ? { view: 'unknown', why: 'broken' } : { view: 'noAnswer' });
  }
};
// -> whether it was one
export const useLink = (text) => {
  const link = readLink(text);
  if (!link) return false;
  askToBeLetIn(link, get().phone).catch((error) => set(error.message === NEVER ? { view: 'unknown', why: 'broken' } : { view: 'noAnswer' }));
  return true;
};

// ---- Sending ----

const wordsOf = ({ text, lasts, writesItself }) => JSON.stringify([text, lasts, writesItself]);
const makeNote = (draft) => ({ ...draft, id: newNoteId(), sent: now(), until: endOf(draft.lasts) });

// -> '' when the relay has it, else 'noAnswer', 'tooMany' or 'failed', and then the words are still there
export const send = async () => {
  const { phone: me, draft, tried } = get();
  const content = { ...draft, text: tidy(draft.text) };
  const isSame = tried && wordsOf(tried) === wordsOf(content) && !isOver(tried);
  let note = isSame ? tried : makeNote(content);
  set({ tried: note });
  try {
    await sendNote(me, note).catch((error) => {
      if (error.code !== 'time') throw error;
      note = makeNote(content); // the clock of the phone was wrong, and now the one of the relay is known
      set({ tried: note });
      return sendNote(me, note);
    });
  } catch (error) {
    keep().catch(() => {});
    if (error.code === 'refused') listen(); // it says why
    if (!(error instanceof Refusal)) return 'noAnswer';
    return error.code === 'too_many' ? 'tooMany' : 'failed';
  }
  set(({ notes }) => ({ notes: [...notes, { ...note, state: null, at: null }], tried: null, draft: { ...draft, text: '' }, view: 'note', openNote: note.id }));
  await keep().catch(() => {});
  listen();
  return '';
};

export const takeAway = async (note) => {
  try {
    await askToTakeAway(get().phone, note, newNoteId());
  } catch (error) {
    if (!(error instanceof Refusal)) return 'noAnswer';
    return error.code === 'too_many' ? 'tooMany' : 'failed';
  }
  set(({ notes }) => ({ notes: notes.map((each) => (each.id === note.id ? { ...each, isLeaving: true } : each)) }));
  await keep().catch(() => {});
  listen();
  return '';
};

export const showNote = (id) => set({ view: 'note', openNote: id });
export const showWriting = (text) => {
  if (text) write({ text });
  set({ view: 'write', openNote: '' });
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) keep().catch(() => {}); // a phone may close a page that nobody sees, with half a note in it
  else listen();
});
window.addEventListener('online', () => { listen(); });
