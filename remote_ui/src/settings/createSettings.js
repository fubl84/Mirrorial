import { differences, listChanges, typeAt } from './changes.js';
import { createStore } from './createStore.js';
import { homeOf } from './homes.js';
import { isSame } from './merge.js';
import { isOpen, mergeSettings, takeTheirs } from './mergeSettings.js';
import { bringBack, getAt, setAt } from './paths.js';
import { changedSections, treeOf } from './sections.js';

const KEPT = 'mirrorial.draft';
const MOST_TURNS = 5;
const MOST_TRIES_ALONE = 3;
const IDLE = { step: 'idle' };

// All settings: as the mirror has them, and as they are on this page. Fields change the draft, one bar saves it.
//
//   step      'loading' | 'failed' (with `problem`) | 'ready'
//   saved     the tree of all settings as the mirror has it, `draft` as it is on this page
//   changes   what differs, one entry for each setting (changes.js)
//   both      [{ key, path, gone? }], changed here and on another device, and nobody has decided yet (mergeSettings.js). What it
//             is here stands in `draft`, and what it is there in `saved`
//   errors    [{ path, code }], what the mirror did not accept
//   save      { step }: 'idle', 'saving', 'asking' (about `both`), 'refused' (see `errors`), 'unreached' (goes on by itself),
//             'failed' (with `error`), 'saved', 'restored', 'discarded'. 'saved' has the number of the state that it made in
//             `newest`, or null when nobody knows it: the answer got lost, or another device saved the same
//   back      going back to an earlier state: null, or { step: 'going' }, { step: 'asking', id, newest, lost } or
//             { step: 'failed', error }
//   history   { newest, states } as GET /api/history gives it, or null
//   savedTimes  counts the saves and the times of going back. The steps of the designer end there
export const createSettings = ({ api, storage }) => {
  const store = createStore({
    step: 'loading', problem: null, version: null, sections: null, saved: null, draft: null, changes: [], both: [], errors: [],
    save: IDLE, back: null, history: null, savedTimes: 0, secrets: {}, moduleTypes: {}, names: {},
  });
  // What was sent and has no answer, [{ path, value }]. The mirror may have it, and then it is no change of somebody else. It is
  // kept with the draft: a phone can throw the page away before the answer comes.
  let unanswered = [];
  // How often the save went on by itself. A mirror that never answers to it must not be asked forever.
  let triesAlone = 0;
  // An answer to a question from before a save would bring back the old values.
  let turn = 0;

  // The draft survives a reload, together with the values and revisions that it started from. No secret is in it.
  const keep = ({ version, sections, draft, both, changes }) => {
    try {
      if (changes.length) storage.setItem(KEPT, JSON.stringify({ version, sections, draft, both, unanswered }));
      else storage.removeItem(KEPT);
    } catch { /* a private window can have no storage */ }
  };
  const readKept = (version) => {
    try {
      const { version: ofKept, sections, draft, both, unanswered: sent = [] } = JSON.parse(storage.getItem(KEPT));
      if (ofKept !== version || !draft || !both) return {};
      unanswered = sent;
      return { sections, saved: treeOf(sections), draft, both };
    } catch {
      return {};
    }
  };

  const keyAt = (tree) => ({ path }) => homeOf(path, typeAt(tree, path)).key;
  // The reason goes when somebody changes the setting. The mirror can name one word of a list.
  const errorsAfter = (errors, before, now) => {
    if (!errors.length) return errors;
    const touched = differences(before, now).map(keyAt(now));
    return errors.filter((error) => !touched.includes(keyAt(now)(error)));
  };

  const put = (next) => store.set((state) => {
    const all = { ...state, ...(typeof next === 'function' ? next(state) : next) };
    if (all.draft !== state.draft || all.saved !== state.saved) {
      all.changes = listChanges(all.saved, all.draft);
      all.both = all.both.filter((each) => isOpen(each, all.draft, all.saved));
      all.errors = errorsAfter(all.errors, state.draft, all.draft);
      keep(all);
    }
    return all;
  });

  // `saved`, with what this page has sent itself and the mirror now has.
  const baseFor = ({ saved }, stored) => unanswered
    .filter(({ path, value }) => isSame(getAt(stored, path), value))
    .reduce((base, { path }) => bringBack(base, stored, path), saved);
  const wait = (sent) => {
    unanswered = sent;
    keep(store.get());
  };
  const withSent = ({ saved, draft }) => {
    const sent = differences(saved, draft).map(({ path }) => ({ path, value: getAt(draft, path) }));
    return [...unanswered, ...sent.filter(({ path, value }) => !unanswered.some((each) => each.path === path && isSame(each.value, value)))];
  };

  // The mirror has something new. What was changed on this page stays.
  //   more   what else changes in the state
  //   base   what the draft was made from, when that is not `saved`
  const adopt = (news, more = {}, base = undefined) => put((state) => {
    const sections = { ...state.sections, ...news };
    const saved = treeOf(sections);
    if (!state.saved) return { sections, saved, draft: saved, ...more };
    const { merged, both } = mergeSettings(base ?? baseFor(state, saved), state.draft, saved);
    const open = state.both.filter(({ path }) => !both.some((each) => path === each.path || path.startsWith(`${each.path}/`)));
    return { sections, saved, draft: merged, both: [...open, ...both], ...more };
  });

  //   isByItself  nobody pressed anything for it, so it does not open the login again after somebody closed it
  const load = async ({ isByItself = false } = {}) => {
    const asked = turn;
    if (store.get().save.step === 'saving') return;
    try {
      const { version, sections, secrets, moduleTypes } = await api.get('/settings', { isByItself });
      if (asked !== turn) return;
      const begin = () => adopt(sections, { step: 'ready', problem: null, version, secrets, moduleTypes });
      const isFirst = !store.get().saved;
      try {
        if (isFirst) put(readKept(version));
        begin();
      } catch (error) {
        if (!isFirst) throw error;
        put({ sections: null, saved: null, draft: null, both: [] }); // a kept draft that fits nothing any more
        begin();
      }
      wait([]);
    } catch (problem) {
      if (store.get().step !== 'ready') put({ step: 'failed', problem });
    }
  };

  const change = (updater) => put(({ draft, save }) => ({
    draft: updater(draft),
    save: ['saved', 'restored', 'discarded', 'failed', 'refused'].includes(save.step) ? IDLE : save,
  }));

  // Somebody has saved in the meantime. Everything is asked for: the answer to a save only has the sections that were sent.
  // -> what went wrong
  const catchUp = async () => {
    try {
      const { sections, secrets, moduleTypes } = await api.get('/settings');
      adopt(sections, { secrets, moduleTypes });
      wait([]);
      return null;
    } catch (error) {
      return error;
    }
  };
  const send = async () => {
    put({ save: { step: 'saving' }, errors: [] });
    const done = (newest) => ({ save: { step: 'saved', newest }, savedTimes: store.get().savedTimes + 1 });
    for (let count = 0; count < MOST_TURNS; count += 1) {
      const { saved, sections, draft, both } = store.get();
      if (both.length) return put({ save: { step: 'asking' } });
      const body = changedSections(sections, draft);
      // Somebody has saved the same, or the first try had arrived.
      if (!Object.keys(body).length) return put(done(null));
      const before = unanswered;
      wait(withSent({ saved, draft }));
      try {
        const answer = await api.put('/settings', body);
        unanswered = [];
        return adopt(answer.sections, done(answer.newest), draft);
      } catch (error) {
        if (!error.isSilent) wait(before);
        if (error.status === 422) return put({ save: { step: 'refused' }, errors: error.body });
        const problem = error.status === 409 ? await catchUp() : error;
        if (problem) return put({ save: problem.isSilent ? { step: 'unreached' } : { step: 'failed', error: problem } });
      }
    }
    return put({ save: { step: 'failed', error: null } });
  };
  const save = async () => {
    if (store.get().save.step === 'saving') return;
    turn += 1;
    await send();
    turn += 1;
  };

  const discard = () => put(({ draft, saved, both }) => ({ draft: saved, both: [], errors: [], save: { step: 'discarded', draft, saved, both } }));
  const takeBackDiscard = () => put(({ saved, save: before }) => {
    const { merged, both } = mergeSettings(before.saved, before.draft, saved);
    return { draft: merged, both: [...before.both, ...both], save: IDLE };
  });

  // Answers one question about what was changed here and on another device. After the last one the save goes on.
  //   whose  'mine' or 'theirs'
  const decide = (key, whose) => {
    put(({ both, draft, saved }) => ({
      draft: whose === 'theirs' ? both.filter((each) => each.key === key).reduce((tree, { path }) => takeTheirs(tree, saved, path), draft) : draft,
      both: both.filter((each) => each.key !== key),
    }));
    const { save: { step }, both } = store.get();
    return step === 'asking' && !both.length ? save() : undefined;
  };

  const loadHistory = async () => {
    const history = await api.get('/history');
    put({ history });
    return history;
  };
  const isGoingBack = () => store.get().back?.step === 'going';
  //   newest  the present state as the person saw it. When there is a newer one the mirror says so and nothing happens yet
  const goBack = async (id, newest = store.get().history?.newest) => {
    if (store.get().changes.length || isGoingBack()) return;
    turn += 1;
    put({ back: { step: 'going' } });
    try {
      const answer = await api.post(`/history/${id}/restore`, { newest });
      turn += 1;
      adopt(answer.sections, { back: null, save: { step: 'restored' }, savedTimes: store.get().savedTimes + 1 });
      // A calendar that is back has a link again, and the answer does not speak of links and keys.
      await Promise.all([loadHistory().catch(() => {}), load({ isByItself: true })]);
    } catch (error) {
      if (error.status === 409) {
        put({ history: error.body, back: { step: 'asking', id, newest: error.body.newest, lost: error.body.states.filter((state) => state.id > newest) } });
      } else {
        put({ back: { step: 'failed', error } });
      }
    }
  };
  // Back to the state before the last save of this page.
  const undo = async () => {
    const { newest } = store.get().save;
    if (!newest || isGoingBack()) return;
    put({ back: { step: 'going' } });
    try {
      const { states } = await loadHistory();
      const before = states.find(({ id }) => id < newest);
      put({ back: null });
      if (before) await goBack(before.id, newest);
    } catch (error) {
      put({ back: { step: 'failed', error } });
    }
  };

  return {
    ...store,
    load,
    change,
    set: (path, value) => change((draft) => setAt(draft, path, value)),
    save: () => {
      triesAlone = 0;
      return save();
    },
    // The mirror answers again after it was silent.
    resume: async () => {
      await load({ isByItself: true });
      if (store.get().save.step !== 'unreached' || triesAlone >= MOST_TRIES_ALONE) return;
      triesAlone += 1;
      await save();
    },
    discard,
    takeBackDiscard,
    decide,
    // Closes the bar after a save, or a question that somebody does not want to answer now.
    rest: () => put({ save: IDLE }),
    loadHistory,
    goBack,
    undo,
    stay: () => put({ back: null }),
    // What another route answered: { sections?, secrets? }
    take: ({ sections = {}, secrets = {} }) => {
      turn += 1;
      adopt(sections, { secrets: { ...store.get().secrets, ...secrets } });
    },
    // Names of things that are not in the settings, for example of the Google calendars: { id: name }
    learnNames: (names) => put(({ names: known }) => ({ names: { ...known, ...names } })),
  };
};
