import { createStore } from '../settings/createStore.js';

export const said = createStore({ text: '' });
let timer = null;
const FORGET_AFTER_MS = 15_000; // somebody who reads the page line by line must not find a sentence from long ago

// Says something to a person who uses a screen reader. Everybody else has to see it too.
export const announce = (text) => {
  said.set({ text: '' }); // so that the same words are said again
  clearTimeout(timer);
  timer = setTimeout(() => {
    said.set({ text });
    timer = setTimeout(() => said.set({ text: '' }), FORGET_AFTER_MS);
  }, 60);
};
