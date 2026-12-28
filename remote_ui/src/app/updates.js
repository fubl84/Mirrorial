import { createStore } from '../settings/createStore.js';
import { settings } from '../settings/index.js';
import { api } from './api.js';

// Which version the mirror has, which one it could have, and how far an update is. The mirror does all of it by itself. The page
// only asks how it goes, so it can be closed at any time, and several of them say the same.

export const UPDATES = 'system/updates'; // the address of its card

const SECOND = 1000;
const EVERY = 30 * SECOND;
const EVERY_IN_AN_UPDATE = 2 * SECOND;
const AWAY_AFTER = 2; // questions without an answer. One alone gets lost in a weak Wi-Fi
const TAKES_TOO_LONG_AFTER = 10 * 60 * SECOND;
const SURE_AFTER = 5; // questions. A phone that wakes up is not in the Wi-Fi yet
const IS_NEWS_FOR = 7 * 24 * 60 * 60 * SECOND;

// The update that somebody has read the end of, on this device. Its start is its name.
const SEEN = 'mirrorial.seenUpdate';
const readSeen = () => {
  try { return window.localStorage.getItem(SEEN) ?? ''; } catch { return ''; }
};

//   answer     of GET /api/updates, null when this version of the mirror does not know it, undefined before the first answer
//   first      the version of the mirror when this page was opened, so it is the one of the page
//   misses     questions without an answer, one after the other, since somebody looks at the page
//   awaySince  when the first question since the last answer got none
export const updates = createStore({ answer: undefined, first: '', misses: 0, awaySince: 0, seen: readSeen() });

export const isRunning = (job) => Boolean(job) && !['done', 'failed'].includes(job.phase);
const isTooLong = ({ misses, awaySince }) => misses >= SURE_AFTER && Date.now() - awaySince > TAKES_TOO_LONG_AFTER;
// During an update the mirror goes away on purpose.
export const mayBeAway = () => isRunning(updates.get().answer?.job) && !isTooLong(updates.get());

// The one thing to know about it, for every place that says something.
//   -> null, or { is, job, version } with `is`
//      'running'  an update, or the way back. With isAway and isLate, `step` is the phase as a person sees it
//      'old'      this page is still the one of the version before
//      'done', 'failed'  how it ended, until somebody has read it
export const newsOf = (state) => {
  const { answer, first, misses, seen } = state;
  if (!answer) return null;
  const { job, version } = answer;
  if (isRunning(job)) {
    const isAway = misses >= AWAY_AFTER;
    const step = job.phase === 'waiting' ? stepsOf(job)[0] : job.phase;
    // The mirror answers until it changes. So it can be gone before the page has heard of that.
    return { is: 'running', job, version: job.to, step: isAway && step === 'trying' ? 'changing' : step, isAway, isLate: isTooLong(state) };
  }
  if (first && first !== version) return { is: 'old', job, version };
  const isNews = job && job.startedAt !== seen && Date.now() - Date.parse(job.endedAt) < IS_NEWS_FOR
    && version === (job.phase === 'done' ? job.to : job.from); // else it was changed by hand since then
  return isNews ? { is: job.phase, job, version } : null;
};
// The way back has nothing to load.
export const stepsOf = ({ kind }) => (kind === 'back' ? ['trying', 'changing', 'watching'] : ['loading', 'checking', 'trying', 'changing', 'watching']);

//   news   of newsOf()
//   words  shell.update of the texts
// -> { title, text }
export const wordsOf = ({ is, job, version, step, isAway, isLate }, words, hasChanges) => {
  const isBack = job?.kind === 'back';
  if (is === 'running') {
    const text = (isLate && words.late) || (isAway && (step === 'changing' || step === 'watching' ? words.away : words.silent)) || words.now[step];
    return { title: (isBack ? words.goesBack : words.gets)(version), text };
  }
  if (is === 'old') return { title: words.has(version), text: hasChanges ? words.oldPageWaits : words.oldPage };
  if (is === 'done') return { title: (isBack ? words.hasAgain : words.has)(version), text: words.stayed };
  return { title: (isBack ? words.failedBack : words.failed)(job.to), text: `${words.codes[job.code] ?? words.codes.failed} ${words.runsOn(version)}` };
};

let timer = null;
let turn = 0; // an answer to a question from before a press of a button would bring back how it was before

const take = (answer) => updates.set(({ first }) => ({ answer, first: first || answer.version, misses: 0, awaySince: 0 }));
const look = async () => {
  if (document.visibilityState === 'hidden') return;
  const asked = turn;
  try {
    const answer = await api.get('/updates', { patience: 10 * SECOND, isByItself: true });
    if (asked === turn) take(answer);
  } catch (error) {
    if (error.isSilent) updates.set(({ misses, awaySince }) => ({ misses: misses + 1, awaySince: awaySince || Date.now() }));
    else if (error.status === 404) updates.set({ answer: null });
  } finally {
    clearTimeout(timer);
    timer = setTimeout(look, isRunning(updates.get().answer?.job) ? EVERY_IN_AN_UPDATE : EVERY);
  }
};

const press = async (what, body, options) => {
  turn += 1;
  const answer = await api.post(`/updates/${what}`, body, options);
  turn += 1;
  take(answer);
};
export const askForUpdate = () => press('ask', {}, { patience: 60 * SECOND }); // the mirror asks somebody else

//   kind  'update' to `version`, or 'back'
// Throws a MirrorError when nothing has begun.
export const startUpdate = async (kind, version) => {
  const before = updates.get().answer?.job?.startedAt;
  try {
    await (kind === 'back' ? press('back') : press('install', { version }));
  } catch (error) {
    // The answer can get lost although it has begun, and another device can have been faster.
    await look();
    const { job } = updates.get().answer ?? {};
    if (!job || job.startedAt === before) throw error;
  }
  clearTimeout(timer);
  timer = setTimeout(look, EVERY_IN_AN_UPDATE);
};

export const forgetUpdate = () => {
  const seen = updates.get().answer?.job?.startedAt ?? '';
  updates.set({ seen });
  try { window.localStorage.setItem(SEEN, seen); } catch { /* it counts until the page is closed */ }
};

// Asks as long as the page is in view.
// -> ends it
export const watchUpdates = () => {
  const begin = () => {
    updates.set({ misses: 0 });
    look();
  };
  document.addEventListener('visibilitychange', begin);
  window.addEventListener('online', begin);
  begin();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', begin);
    window.removeEventListener('online', begin);
  };
};

// Nobody is in the middle of something. What was just saved or discarded can be taken back for a moment, and a sheet or a field
// can hold what is not in the draft yet.
const isAtRest = () => {
  const { changes, save } = settings.get();
  return document.visibilityState === 'visible' && !changes.length && save.step === 'idle' && !document.querySelector('dialog[open]')
    && !document.activeElement?.matches('input:not([type=checkbox], [type=radio]), textarea');
};
// The page belongs to the version of before. It loads itself anew as soon as nothing can get lost.
// -> ends it
export const renewPage = () => {
  let isOver = false;
  let waiting;
  const wait = () => { waiting = setTimeout(tryIt, SECOND); };
  const tryIt = async () => {
    if (isAtRest()) await look();
    if (isOver) return;
    // A mirror that has gone away since then has no page to give.
    if (isAtRest() && !updates.get().misses) window.location.reload();
    else wait();
  };
  wait();
  return () => {
    isOver = true;
    clearTimeout(waiting);
  };
};
