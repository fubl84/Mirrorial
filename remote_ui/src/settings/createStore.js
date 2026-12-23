import { useSyncExternalStore } from 'react';

// One value for the whole page that is changed from outside of the components.
export const createStore = (initial) => {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set: (next) => {
      state = { ...state, ...(typeof next === 'function' ? next(state) : next) };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

export const useStore = (store) => useSyncExternalStore(store.subscribe, store.get);
