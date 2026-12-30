import { createStore } from '../settings/createStore.js';
import { newId } from '../settings/paths.js';
import { api } from './api.js';

// The notes on the mirror, and the one that somebody is writing. A note is no setting: it is on the mirror as soon as it is sent, and
// gone as soon as it is taken away. Nothing of it is saved with "Save", and nobody can go back to it.

const WRITER = 'mirrorial.writer'; // most phones belong to one person
const readWriter = () => {
  try { return window.localStorage.getItem(WRITER) ?? ''; } catch { return ''; }
};
const keepWriter = (id) => {
  try { window.localStorage.setItem(WRITER, id); } catch { /* then somebody chooses again */ }
};

//   notes   [{ id, text, from: { id, name, color } | null, sent, until }], the newest one first. null: not known yet
//   ends    { half_hour: ISO, ... }, when a note ends that is sent now, by the clock of the mirror. null: it does not know the time
//   most    how many there can be
//   draft   { text, from: id or '', lasts, writesItself }. It stays while somebody looks at another page
export const notes = createStore({ notes: null, ends: null, most: 0, draft: { text: '', from: readWriter(), lasts: 'two_hours', writesItself: true } });

export const write = (change) => notes.set(({ draft }) => ({ draft: { ...draft, ...change } }));
export const chooseWriter = (from) => {
  keepWriter(from);
  write({ from });
};

// What is sent, to see whether it is still the same.
const contentOf = ({ text, from, lasts, writesItself }) => JSON.stringify([text.trim(), from, lasts, writesItself]);
const NOTHING = { note: '', id: '' };
let tried = NOTHING; // what was sent, until the mirror has it
let changes = 0; // counts at the start and at the end of each

const take = (answer) => {
  // Also when the answer to it was lost on its way.
  const hasArrived = answer.notes.some(({ id }) => id === tried.id);
  notes.set(({ draft }) => ({ ...answer, draft: hasArrived && contentOf(draft) === tried.note ? { ...draft, text: '' } : draft }));
  if (hasArrived) tried = NOTHING;
};
const change = async (question) => {
  changes += 1;
  try {
    take(await question);
  } finally {
    changes += 1;
  }
};

// What is known stays when there is no answer. One from before a change comes too late.
export const loadNotes = async () => {
  const before = changes;
  try {
    const answer = await api.get('/notes', { isByItself: true });
    if (before === changes) take(answer);
  } catch { /* the next question comes by itself */ }
};

//   from   who it is from, null for nobody. Somebody in the draft can have moved out
//   moves  the animations are on
// Throws a MirrorError, and then the words are still there.
export const sendNote = async ({ from, moves }) => {
  const { draft } = notes.get();
  // The same note again has the same id, so the mirror takes it only once.
  if (contentOf(draft) !== tried.note) tried = { note: contentOf(draft), id: newId('note') };
  await change(api.post('/notes', { id: tried.id, text: draft.text, from, lasts: draft.lasts, writesItself: moves && draft.writesItself }));
};

export const takeAway = (id) => change(api.delete(`/notes/${id}`));
