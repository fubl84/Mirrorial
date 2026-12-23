import { createStore } from '../settings/createStore.js';

export const said = createStore({ text: '' });
let timer = null;

// Says something to a person who uses a screen reader. Everybody else has to see it too.
export const announce = (text) => {
  said.set({ text: '' }); // so that the same words are said again
  clearTimeout(timer);
  timer = setTimeout(() => said.set({ text }), 60);
};
