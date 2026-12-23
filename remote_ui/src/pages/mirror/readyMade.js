import { GRID, byPosition } from './layout.js';

// The ready-made layouts. Each is a way to arrange the parts that hang on the mirror, so none of them takes one away or brings one.
//
//   first   the types from top to bottom. What is not named comes before the last one
//   wide    how much of the width a type gets, in twelfths. The others get half of it, sideways a third
//   high    how high a type is compared with the others, which have 9

const WAYS = {
  brief: { first: ['clock', 'weather', 'daily_brief', '*', 'calendar'], wide: { portrait: { daily_brief: 12, calendar: 12 }, landscape: { calendar: 6 } }, high: { daily_brief: 13, calendar: 15 } },
  calendar: { first: ['clock', 'weather', 'calendar', 'daily_brief', '*'], wide: { portrait: { daily_brief: 12, calendar: 12 }, landscape: { calendar: 8 } }, high: { calendar: 20 } },
  even: { first: ['clock', 'weather', 'daily_brief', 'calendar', '*'], wide: { portrait: {}, landscape: {} }, high: {} },
};
export const READY_MADE = Object.keys(WAYS);
const USUAL_WIDTH = { portrait: 6, landscape: 4 };
const FULL = 12;
const USUAL_HEIGHT = 9;

// Side by side as long as there is room, then the next row.
const rowsFor = (parts, widthOf) => parts.reduce((rows, part) => {
  const last = rows.at(-1);
  const wide = widthOf(part);
  if (last && last.wide + wide <= FULL) {
    last.parts.push(part);
    last.wide += wide;
    return rows;
  }
  return [...rows, { parts: [part], wide }];
}, []);

// Shares out the cells, so that nothing is left over.
const edgesFor = (sizes, cells) => {
  const all = sizes.reduce((sum, size) => sum + size, 0);
  let before = 0;
  return sizes.map((size) => {
    const from = Math.round((before * cells) / all);
    before += size;
    return [from, Math.round((before * cells) / all) - from];
  });
};

//   places  of one side, typeOf(id) -> its type
// -> the same parts in other places
export const arrange = (name, side, places, typeOf) => {
  const { first, wide, high } = WAYS[name];
  const rank = ({ id }) => first.indexOf(first.includes(typeOf(id)) ? typeOf(id) : '*');
  const sorted = [...places].sort((a, b) => rank(a) - rank(b) || byPosition(a, b));
  const widthOf = ({ id }) => wide[side][typeOf(id)] ?? USUAL_WIDTH[side];
  const rows = rowsFor(sorted, widthOf);
  const { columns, rows: cells } = GRID[side];
  const heights = edgesFor(rows.map(({ parts }) => Math.max(...parts.map(({ id }) => high[typeOf(id)] ?? USUAL_HEIGHT))), cells);
  const boxes = new Map(rows.flatMap(({ parts }, index) => {
    const [y, h] = heights[index];
    return edgesFor(parts.map(widthOf), columns).map(([x, w], at) => [parts[at].id, { x, y, w, h }]);
  }));
  return places.map((each) => ({ ...each, ...boxes.get(each.id) }));
};
