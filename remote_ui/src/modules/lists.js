import { idOf } from '../settings/paths.js';

// Puts one thing of a list at another place. All others stay in their order.
export const moveTo = (list, id, place) => {
  const thing = list.find((each) => idOf(each) === id);
  if (!thing) return list;
  const others = list.filter((each) => each !== thing);
  const at = Math.max(0, place);
  return [...others.slice(0, at), thing, ...others.slice(at)];
};
