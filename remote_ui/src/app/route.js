import { createStore } from '../settings/createStore.js';
import { homeOf } from '../settings/homes.js';
import { typeAt } from '../settings/changes.js';
import { MENU } from './menu.js';

// The page that is open stands behind the "#": "#/people/member_4" is a row on the page People and calendars. The parts of
// an address are the same as in settings/homes.js.

const FIRST = 'home';

// A link can be cut off in the middle of a letter.
const decoded = (part) => {
  try { return decodeURIComponent(part); } catch { return part; }
};
const readHash = () => {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decoded);
  const [page = FIRST, ...rest] = MENU.some(({ id }) => id === parts[0]) ? parts : [];
  return { page, parts: rest, address: [page, ...rest].join('/') };
};

export const hrefOf = (address) => `#/${address.split('/').map(encodeURIComponent).join('/')}`;

//   wanted  { key, address } of the setting that a link leads to. Its field takes the focus and forgets it
export const route = createStore({ page: FIRST, parts: [], address: FIRST, wanted: null });

export const watchAddress = () => {
  const read = () => route.set(({ wanted }) => {
    const next = readHash();
    return { ...next, wanted: wanted?.address === next.address ? wanted : null };
  });
  window.addEventListener('hashchange', read);
  read();
};
export const goTo = (address) => { window.location.hash = hrefOf(address); };

// Opens the page and the row of a setting and puts the focus into its field.
//   tree  the settings, for the type of a part
export const goToSetting = (path, tree) => {
  const { address, key } = homeOf(path, typeAt(tree, path));
  route.set({ wanted: { key, address } });
  goTo(address);
};
export const forgetWanted = () => route.set({ wanted: null });
