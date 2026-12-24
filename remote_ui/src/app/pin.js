import { useStore } from '../settings/createStore.js';
import { mirror } from './mirror.js';

// -> whether the family has a PIN, undefined until the mirror has said it
export const useHasPin = () => useStore(mirror).answer?.hasPin;

// Whether somebody has typed a PIN and not the access token, which is longer.
export const isPin = (typed) => /^\d{1,12}$/.test(typed.replace(/\s/g, ''));
