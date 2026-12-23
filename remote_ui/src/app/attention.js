import { createStore } from '../settings/createStore.js';
import { api } from './api.js';
import { mirror } from './mirror.js';

// What waits for a person on the pages, for the grey numbers in the menu: { brief: 3, connections: 1 }.
export const attention = createStore({});

// The open questions. The page of the brief calls it after an answer.
export const countQuestions = async () => {
  try {
    const { questions } = await api.get('/brief/questions', { isByItself: true });
    attention.set({ brief: questions.length });
  } catch { /* the number stays as it was */ }
};

// -> ends it
export const watchAttention = () => {
  const forget = mirror.subscribe(() => {
    const connections = mirror.get().answer?.connections?.filter(({ state }) => state === 'problem').length ?? 0;
    if (attention.get().connections !== connections) attention.set({ connections });
  });
  const look = () => { if (document.visibilityState === 'visible') countQuestions(); };
  document.addEventListener('visibilitychange', look);
  countQuestions();
  return () => {
    forget();
    document.removeEventListener('visibilitychange', look);
  };
};
