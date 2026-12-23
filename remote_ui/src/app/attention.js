import { createStore } from '../settings/createStore.js';
import { settings } from '../settings/index.js';
import { api } from './api.js';
import { mirror } from './mirror.js';
import { needOf } from './needs.js';

// What waits for a person on the pages, for the grey numbers in the menu: { brief: 3, connections: 1 }.
export const attention = createStore({});

// The open questions. The page of the brief calls it after an answer.
export const countQuestions = async () => {
  try {
    const { questions } = await api.get('/brief/questions', { isByItself: true });
    attention.set({ brief: questions.length });
  } catch { /* the number stays as it was */ }
};

// Only what Home names with a button. A service that is silent for a moment waits for nobody.
const countConnections = () => {
  const { saved, secrets } = settings.get();
  const { answer, since } = mirror.get();
  const connections = saved ? (answer?.connections ?? []).filter((one) => needOf(one, { tree: saved, secrets, now: since })).length : 0;
  if (attention.get().connections !== connections) attention.set({ connections });
};

// -> ends it
export const watchAttention = () => {
  const watched = [mirror, settings].map((store) => store.subscribe(countConnections));
  const look = () => { if (document.visibilityState === 'visible') countQuestions(); };
  document.addEventListener('visibilitychange', look);
  countQuestions();
  return () => {
    watched.forEach((forget) => forget());
    document.removeEventListener('visibilitychange', look);
  };
};
