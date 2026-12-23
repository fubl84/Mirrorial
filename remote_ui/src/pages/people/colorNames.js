import { GOOD_COLORS } from '../../ui/goodColors.js';

const STILL_ALIKE = 110; // how far apart two colours can be and still have the same name

const partsOf = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
const distance = (a, b) => Math.hypot(...partsOf(a).map((part, index) => part - partsOf(b)[index]));
// "#F59E0B" is no colour of the list, and a person calls it orange. -> 'orange', or undefined
export const nameOfColor = (color) => {
  const [[name, away]] = Object.entries(GOOD_COLORS).map(([each, good]) => [each, distance(color, good)]).sort((a, b) => a[1] - b[1]);
  return away < STILL_ALIKE ? name : undefined;
};

// The first good colour that no calendar has yet, so that a new one can be told apart. '' = there is none.
//   used  colours
export const freeColor = (used) => {
  const names = used.map(nameOfColor);
  return Object.entries(GOOD_COLORS).find(([name]) => !names.includes(name))?.[1] ?? '';
};
