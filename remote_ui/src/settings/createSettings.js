import { listChanges, typeAt } from './changes.js';
import { createStore } from './createStore.js';
import { homeOf } from './homes.js';
import { isSame, mergeChanges } from './merge.js';
import { getAt, idOf, isListWithIds, isObject, setAt } from './paths.js';
import { changedSections, sectionOf, treeOf } from './sections.js';

const KEPT = 'mirrorial.draft';
const MOST_TURNS = 5;
const IDLE = { step: 'idle' };

// All settings: as the mirror has them, and as they are on this page. Fields change the draft, one bar saves it.
//
//   step      'loading' | 'failed' (with `problem`) | 'ready'
//   saved     the tree of all settings as the mirror has it, `draft` as it is on this page
//   changes   what differs, one entry for each setting (changes.js)
//   both      [{ path, mine, theirs }], changed here and on another device, and nobody has decided yet
//   errors    [{ path, code }], what the mirror did not accept
//   save      { step }: 'idle', 'saving', 'asking' (about `both`), 'refused' (see `errors`), 'unreached' (goes on by itself),
//             'failed' (with `error`), 'saved' (with `changes` and `newest`), 'restored', 'discarded'
//   back      going back to an earlier state: null or { step: 'going' | 'asking' | 'failed', id, newest, lost, error }
//   history   { newest, states } as GET /api/history gives it, or null
//   savedTimes  counts the saves and the times of going back. The steps of the designer end there
export const createSettings = ({ api, storage }) => {
  const store = createStore({
    step: 'loading', problem: null, version: null, sections: null, saved: null, draft: null, changes: [], both: [], errors: [],
    save: IDLE, back: null, history: null, savedTimes: 0, secrets: {}, moduleTypes: {}, names: {},
  });
  // What was sent when no answer came. The mirror may have it, and then it is no change of somebody else.
  let unanswered = null;
  // An answer to a question from before a save would bring back the old values.
  let turn = 0;

  // The draft survives a reload, together with the values and revisions that it started from. No secret is in it.
  const keep = ({ version, sections, draft, both, changes }) => {
    try {
      if (changes.length) storage.setItem(KEPT, JSON.stringify({ version, sections, draft, both }));
      else storage.removeItem(KEPT);
    } catch { /* a private window can have no storage */ }
  };
  const readKept = (version) => {
    try {
      const kept = JSON.parse(storage.getItem(KEPT));
      return kept?.version === version ? { sections: kept.sections, saved: treeOf(kept.sections), draft: kept.draft, both: kept.both } : {};
    } catch {
      return {};
    }
  };

  const put = (next) => store.set((state) => {
    const all = { ...state, ...(typeof next === 'function' ? next(state) : next) };
    if (all.draft !== state.draft || all.saved !== state.saved) {
      all.changes = listChanges(all.saved, all.draft);
      all.both = all.both.filter(({ path, theirs }) => !isSame(getAt(all.draft, path), theirs));
      all.errors = all.errors.filter(({ path }) => isSame(getAt(all.draft, path), getAt(state.draft, path)));
      keep(all);
    }
    return all;
  });

  const baseFor = ({ sections, saved }, news) => {
    if (!unanswered) return saved;
    const own = Object.keys(news).map((name) => [name, sectionOf(sections, name, unanswered)]).filter(([name, value]) => isSame(value, news[name].value));
    return treeOf({ ...sections, ...Object.fromEntries(own.map(([name, value]) => [name, { value }])) });
  };
  // The mirror has something new. What was changed on this page stays.
  //   more   what else changes in the state
  //   base   what the draft was made from, when that is not `saved`
  const adopt = (news, more = {}, base = undefined) => put((state) => {
    const sections = { ...state.sections, ...news };
    const saved = treeOf(sections);
    if (!state.saved) return { sections, saved, draft: saved, ...more };
    const { merged, both } = mergeChanges(base ?? baseFor(state, news), state.draft, saved);
    const open = state.both.filter(({ path }) => !both.some((other) => other.path === path)).map((each) => ({ ...each, theirs: getAt(saved, each.path) }));
    return { sections, saved, draft: merged, both: [...open, ...both], ...more };
  });

  const load = async () => {
    const asked = turn;
    if (store.get().save.step === 'saving') return;
    try {
      const { version, sections, secrets, moduleTypes } = await api.get('/settings');
      if (asked !== turn) return;
      if (!store.get().saved) put(readKept(version));
      adopt(sections, { step: 'ready', problem: null, version, secrets, moduleTypes });
      unanswered = null;
    } catch (problem) {
      if (store.get().step !== 'ready') put({ step: 'failed', problem });
    }
  };

  const change = (updater) => put(({ draft, save }) => ({
    draft: updater(draft),
    save: ['saved', 'restored', 'discarded', 'failed', 'refused'].includes(save.step) ? IDLE : save,
  }));

  const send = async () => {
    const { save: before, changes } = store.get();
    const pressed = before.step === 'unreached' && !changes.length ? before.changes : changes;
    put({ save: { step: 'saving' }, errors: [] });
    const done = (newest) => ({ save: { step: 'saved', newest, changes: pressed }, savedTimes: store.get().savedTimes + 1 });
    let known;
    for (let count = 0; count < MOST_TURNS; count += 1) {
      const { sections, draft, both } = store.get();
      if (both.length) return put({ save: { step: 'asking' } });
      const body = changedSections(sections, draft);
      // Somebody has saved the same, or the first try had arrived.
      if (!Object.keys(body).length) return put(done(known));
      try {
        const answer = await api.put('/settings', body);
        unanswered = null;
        return adopt(answer.sections, done(answer.newest), draft);
      } catch (error) {
        if (error.status === 409) {
          adopt(error.body.sections);
          known = error.body.newest;
          unanswered = null;
        } else if (error.status === 422) {
          return put({ save: { step: 'refused' }, errors: error.body });
        } else if (error.isSilent) {
          unanswered = draft;
          return put({ save: { step: 'unreached', changes: pressed } });
        } else {
          return put({ save: { step: 'failed', error } });
        }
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
    const { merged, both } = mergeChanges(before.saved, before.draft, saved);
    return { draft: merged, both: [...before.both, ...both], save: IDLE };
  });

  // Decides about one setting that was changed here and on another device. After the last one the save goes on.
  //   key  of homeOf()
  const decide = (key, whose) => {
    put(({ both, draft }) => {
      const isIt = ({ path }) => homeOf(path, typeAt(draft, path)).key === key;
      const inTheirOrder = (list, theirs) => theirs.flatMap((item) => list.filter((own) => idOf(own) === idOf(item)));
      const take = (tree, { path, theirs }) => {
        const own = getAt(tree, path);
        const isOrder = isListWithIds(own) && isListWithIds(theirs) && theirs.some(isObject);
        return setAt(tree, path, isOrder ? inTheirOrder(own, theirs) : theirs);
      };
      return { draft: whose === 'theirs' ? both.filter(isIt).reduce(take, draft) : draft, both: both.filter((each) => !isIt(each)) };
    });
    const { save: { step }, both } = store.get();
    return step === 'asking' && !both.length ? save() : undefined;
  };

  const loadHistory = async () => {
    const history = await api.get('/history');
    put({ history });
    return history;
  };
  //   newest  the present state as the person saw it. When there is a newer one the mirror says so and nothing happens yet
  const goBack = async (id, newest = store.get().history?.newest) => {
    if (store.get().changes.length) return;
    turn += 1;
    put({ back: { step: 'going', id } });
    try {
      const answer = await api.post(`/history/${id}/restore`, { newest });
      adopt(answer.sections, { back: null, save: { step: 'restored' }, savedTimes: store.get().savedTimes + 1 });
      await loadHistory().catch(() => {});
    } catch (error) {
      if (error.status === 409) {
        put({ history: error.body, back: { step: 'asking', id, newest: error.body.newest, lost: error.body.states.filter((state) => state.id > newest) } });
      } else {
        put({ back: { step: 'failed', id, error } });
      }
    }
    turn += 1;
  };
  // Back to the state before the last save of this page.
  const undo = async () => {
    const { newest } = store.get().save;
    put({ back: { step: 'going' } });
    try {
      const history = await loadHistory();
      const own = newest ?? history.newest;
      const before = history.states.find(({ id }) => id < own);
      await (before ? goBack(before.id, own) : put({ back: null }));
    } catch (error) {
      put({ back: { step: 'failed', error } });
    }
  };

  return {
    ...store,
    load,
    change,
    set: (path, value) => change((draft) => setAt(draft, path, value)),
    save,
    // The mirror answers again after it was silent.
    resume: async () => {
      await load();
      if (store.get().save.step === 'unreached') await save();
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
    take: ({ sections = {}, secrets = {} }) => adopt(sections, { secrets: { ...store.get().secrets, ...secrets } }),
    // Names of things that are not in the settings, for example of the Google calendars: { id: name }
    learnNames: (names) => put(({ names: known }) => ({ names: { ...known, ...names } })),
  };
};
