import { createStore } from '../settings/createStore.js';
import { api } from './api.js';

// The phones that may write from outside, as the mirror has them. None of it is a setting: each change counts at once.
//
//   answer  { isOn, relay, isForgotten, most, connection: { state, answered }, phones: [{ id, name, color, hasMovedOut, device, added, last }],
//           pairing: null or { step: 'open' | 'asking', name, ends, number, device } }. null: not known yet
//             isForgotten  false when the server that was given up last did not say that it has deleted what it had
export const outside = createStore({ answer: null });

let changes = 0; // counts at the start and at the end of each
const change = async (question) => {
  changes += 1;
  try {
    const { link, ...answer } = await question;
    outside.set({ answer });
    return link;
  } finally {
    changes += 1;
  }
};

// What is known stays when there is no answer. One from before a change comes too late.
export const loadOutside = async () => {
  const before = changes;
  try {
    const answer = await api.get('/phones', { isByItself: true });
    if (before === changes) outside.set({ answer });
  } catch { /* the next question comes by itself */ }
};

export const switchOutside = (isOn) => change(api.put('/phones', { isOn }));
export const chooseServer = (server) => change(api.put('/phones', { server }));
export const makeNewAddress = () => change(api.post('/phones/new-address'));
//   who  { person } or { name }
// -> the link for the code
export const invitePhone = (who, code) => change(api.post('/phones/pairing', { ...who, code }));
export const letPhoneIn = (number) => change(api.post('/phones/pairing/yes', { number }));
export const turnPhoneAway = () => change(api.delete('/phones/pairing'));
export const removePhone = (id) => change(api.delete(`/phones/${id}`));
