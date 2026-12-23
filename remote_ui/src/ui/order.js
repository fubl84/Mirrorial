// Where things go while one of them is dragged through a list.
//   rows  [{ top, height, space }] in the order of the list. `space` is the height with the gap below.

const middleOf = ({ top, height }) => top + height / 2;

// The place of the dragged row, when it was moved by `distance` pixels. It passes a neighbour as soon as its own edge
// is over the middle of it, so that tall and low rows can change places.
export const placeOf = (rows, from, distance) => {
  const top = rows[from].top + distance;
  const bottom = top + rows[from].height;
  let place = from;
  while (place < rows.length - 1 && bottom > middleOf(rows[place + 1])) place += 1;
  while (place > 0 && top < middleOf(rows[place - 1])) place -= 1;
  return place;
};

// How far another row steps aside, so that there is a gap at `to`.
export const stepAside = (rows, from, to, index) => {
  if (index > from && index <= to) return -rows[from].space;
  if (index < from && index >= to) return rows[from].space;
  return 0;
};

// The place that a key leads to, or null for all other keys.
export const placeForKey = (key, index, count) => {
  const place = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: count - 1 }[key];
  return place === undefined ? null : Math.max(0, Math.min(place, count - 1));
};
