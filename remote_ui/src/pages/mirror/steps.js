import { differences } from '../../settings/changes.js';
import { createStore } from '../../settings/createStore.js';
import { isSame, mergeChanges } from '../../settings/merge.js';
import { withoutLostPlaces } from './parts.js';

// Undo and redo for everything that stands on the pages of the mirror: where the parts are, their settings, the look, the
// celebrations and the times of day. The steps are changes of the draft, so they end with a save. Undo of a save is in settings/createSettings.js.

const MOST = 50;
const ONE_WORD_MS = 1000; // letters that come faster than this are one step
const ROOTS = ['theme', 'festive', 'scenes', 'modules', 'layouts'];

const mirrorOf = (tree) => Object.fromEntries(ROOTS.map((root) => [root, tree[root]]));

//   settings  of createSettings()
//   now       () -> milliseconds
// -> a store with { done, undone }, lists of { before, after, paths }, and:
//   begin()   the next change is a step of its own, however fast it comes
//   undo(), redo()  -> the step, or null when there is none
export const createSteps = (settings, now = () => Date.now()) => {
  const store = createStore({ done: [], undone: [] });
  let last = settings.get();
  let isOwn = false; // the change comes from undo or redo
  let isNew = false;
  let changedAt = 0;

  const record = (before, after) => {
    const paths = differences(before, after).map(({ path }) => path);
    if (!paths.length) return;
    const { done } = store.get();
    const previous = done.at(-1);
    const isSameWord = !isNew && previous && now() - changedAt < ONE_WORD_MS && isSame(previous.paths, paths);
    isNew = false;
    changedAt = now();
    const step = { before: isSameWord ? previous.before : before, after, paths };
    const earlier = isSameWord ? done.slice(0, -1) : done;
    store.set({ done: isSame(step.before, step.after) ? earlier : [...earlier, step].slice(-MOST), undone: [] });
  };

  settings.subscribe(() => {
    const [before, state] = [last, settings.get()];
    last = state;
    if (state.savedTimes !== before.savedTimes || (state.save.step === 'discarded' && before.save.step !== 'discarded')) {
      if (store.get().done.length || store.get().undone.length) store.set({ done: [], undone: [] });
      return;
    }
    // What another device has saved is no step of this page.
    if (isOwn || !before.draft || state.saved !== before.saved || state.draft === before.draft) return;
    record(mirrorOf(before.draft), mirrorOf(state.draft));
  });

  // Only what the step changed goes back. So what another device has saved in the meantime stays.
  const go = (from, to, [was, wanted]) => {
    const list = store.get()[from];
    const step = list.at(-1);
    if (!step) return null;
    isOwn = true;
    settings.change((draft) => withoutLostPlaces({ ...draft, ...mergeChanges(step[was], step[wanted], mirrorOf(draft)).merged }));
    isOwn = false;
    isNew = true;
    store.set((state) => ({ [from]: list.slice(0, -1), [to]: [...state[to], step] }));
    return step;
  };

  return {
    ...store,
    begin: () => { isNew = true; },
    undo: () => go('done', 'undone', ['after', 'before']),
    redo: () => go('undone', 'done', ['before', 'after']),
  };
};
