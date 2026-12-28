import { createStore } from '../settings/createStore.js';
import { api, onAnswer } from './api.js';
import { mayBeAway } from './updates.js';

// Whether the mirror answers, and what it says about itself.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const EVERY = 30 * SECOND;
const EVERY_WHEN_SILENT = 5 * SECOND;
const SOON = 2 * SECOND;
const STANDS_STILL_AFTER = 5 * MINUTE;
const RESTART_TAKES_AT_MOST = 5 * MINUTE;

//   status   'answers' | 'silent' | 'restarting'
//   since    when it answered for the last time, in milliseconds
//   answer   of GET /api/state, or null
//   isUnknown  it answers, but not how it is
//   isPictureStill  the picture on the wall has not asked for its card for five minutes
export const mirror = createStore({ status: 'answers', since: Date.now(), answer: null, isUnknown: false, isPictureStill: false });

let misses = 0; // of this question, one after the other
let wasSilent = false; // any answer got lost
let timer = null;
let isChecking = false;
let isAskedAgain = false; // while a question is on its way: its answer can be older than what somebody has just done
let restart = null; // { until, startedAt }
let whenBack = () => {};

// By the clock of the mirror. The one of a phone can be different.
const isStill = ({ mirror: { lastSeenAt, startedAt } = {} }, date) => {
  const now = date ? Date.parse(date) : Date.now();
  return now - Math.max(Date.parse(lastSeenAt ?? startedAt), Date.parse(startedAt)) > STANDS_STILL_AFTER;
};

const answered = () => {
  const wasAway = wasSilent || mirror.get().status !== 'answers';
  wasSilent = false;
  misses = 0;
  restart = null;
  mirror.set({ status: 'answers', since: Date.now() });
  if (wasAway) whenBack();
};
const missed = () => {
  misses += 1;
  if (restart) mirror.set({ status: Date.now() < restart.until ? 'restarting' : 'silent' });
  else if (misses > 1) mirror.set({ status: mayBeAway() ? 'restarting' : 'silent' });
};

// Nobody knows when it had started, if it was restarted before its first answer. Then only its silence says it.
const isBackFromRestart = (state) => !restart || misses > 0 || (restart.startedAt && state?.mirror?.startedAt !== restart.startedAt) || Date.now() > restart.until;

const check = async () => {
  if (document.visibilityState === 'hidden') return;
  if (isChecking) {
    isAskedAgain = true;
    return;
  }
  isChecking = true;
  clearTimeout(timer);
  let date = null;
  const forget = onAnswer((isSilent, answer) => { date = answer.date ?? date; });
  try {
    const answer = await api.get('/state', { patience: 10 * SECOND, isByItself: true });
    if (isBackFromRestart(answer)) answered();
    mirror.set({ answer, isUnknown: false, isPictureStill: isStill(answer, date) });
  } catch (error) {
    if (error.isSilent) missed();
    else {
      mirror.set({ isUnknown: true });
      // It answers, but not this question. After a restart that is enough.
      if (!restart || misses > 0) answered();
    }
  } finally {
    forget();
    isChecking = false;
    timer = setTimeout(check, (isAskedAgain && !misses && 1) || (misses === 1 && !restart && SOON) || (misses || restart ? EVERY_WHEN_SILENT : EVERY));
    isAskedAgain = false;
  }
};

// Asks every 30 seconds while the page is in view.
//   onBack  it answers again after an answer got lost
// -> ends it
export const watchMirror = (onBack) => {
  whenBack = onBack;
  const forget = onAnswer((isSilent) => {
    if (!isSilent) return;
    wasSilent = true;
    // Something was pressed and nothing came back. Whether it is really away, the next question says: a phone that wakes up
    // is not in the Wi-Fi yet.
    if (isChecking) return;
    clearTimeout(timer);
    timer = setTimeout(check, SECOND);
  });
  document.addEventListener('visibilitychange', check);
  window.addEventListener('online', check);
  check();
  return () => {
    forget();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('online', check);
  };
};
export const checkMirror = check;

// Somebody has restarted the mirror from the page. That it is silent now is no problem for a while.
export const expectRestart = () => {
  restart = { until: Date.now() + RESTART_TAKES_AT_MOST, startedAt: mirror.get().answer?.mirror?.startedAt };
  mirror.set({ status: 'restarting' });
  clearTimeout(timer);
  timer = setTimeout(check, EVERY_WHEN_SILENT);
};
