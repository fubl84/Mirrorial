// Where the parts stand on the mirror, in cells of its grid. Pure functions: they take the places of one side and give new ones,
// or null when it does not fit. None of them ever makes two parts lie on each other or puts one outside.
//
//   places  [{ id, x, y, w, h, align }], as in the settings
//   grid    { columns, rows } of the side
//   least   (id) -> { w, h }, how small a part can be to be read

// As in backend/src/settings/moduleTypes.js, a test holds them together.
export const GRID = { portrait: { columns: 24, rows: 48 }, landscape: { columns: 30, rows: 20 } };

const NEAR = 2; // cells that a part may jump to fit into a gap

const clamp = (value, from, to) => Math.min(Math.max(value, from), Math.max(from, to));
const byId = (places, id) => places.find((place) => place.id === id);
const without = (places, id) => places.filter((place) => place.id !== id);
// The order in the list stays, so that no change looks like one of the order.
const put = (places, ...boxes) => places.map((place) => {
  const { x, y, w, h } = byId(boxes, place.id) ?? place;
  return { ...place, x, y, w, h };
});
export const byPosition = (a, b) => a.y - b.y || a.x - b.x;

export const isOver = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const isInside = ({ x, y, w, h }, { columns, rows }) => x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= columns && y + h <= rows;
const isFree = (box, others) => !others.some((other) => isOver(box, other));
const sharedArea = (a, b) => (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// -> [[id, id]] of the parts that lie on each other. A ready-made layout of earlier versions had some.
export const overlaps = (places) => places.flatMap((a, index) => places.slice(index + 1).filter((b) => isOver(a, b)).map((b) => [a.id, b.id]));

const intoGrid = (box, { columns, rows }) => ({ ...box, x: clamp(box.x, 0, columns - box.w), y: clamp(box.y, 0, rows - box.h) });

// The free spot for a box that is nearest to it, at most `near` cells away.
const spotNear = (box, others, grid, near) => {
  let best = null;
  let least = Infinity;
  for (let y = Math.max(0, box.y - near); y <= Math.min(grid.rows - box.h, box.y + near); y += 1) {
    for (let x = Math.max(0, box.x - near); x <= Math.min(grid.columns - box.w, box.x + near); x += 1) {
      const distance = (x - box.x) ** 2 + (y - box.y) ** 2;
      if (distance < least && isFree({ ...box, x, y }, others)) {
        best = { ...box, x, y };
        least = distance;
      }
    }
  }
  return best;
};

// Into free space, exactly there or into a gap right beside it.
export const place = (places, id, at, grid, near = 0) => {
  const spot = spotNear(intoGrid({ ...byId(places, id), ...at }, grid), without(places, id), grid, near);
  return spot && put(places, spot);
};

// Two parts change places along one axis: the outer edges stay where they are, so that what stands around them still fits. Null when
// one of them is longer than the other on both ends.
const swapAlong = (start, size) => (a, b) => {
  const [aEnd, bEnd] = [a[start] + a[size], b[start] + b[size]];
  if (a[start] === b[start] || aEnd === bEnd) return [a[start], b[start]];
  if (a[start] < b[start] && aEnd < bEnd) return [bEnd - a[size], a[start]];
  if (b[start] < a[start] && bEnd < aEnd) return [b[start], aEnd - b[size]];
  return null;
};
const [swapAcross, swapDown] = [swapAlong('x', 'w'), swapAlong('y', 'h')];

// Two parts change places. Each keeps its size when that fits, else it takes the size of the other. Doing it twice is doing nothing.
export const swap = (places, idA, idB) => {
  const [a, b] = [byId(places, idA), byId(places, idB)];
  const others = places.filter(({ id }) => id !== idA && id !== idB);
  const [across, down] = [swapAcross(a, b), swapDown(a, b)];
  if (across && down) {
    const [newA, newB] = [{ ...a, x: across[0], y: down[0] }, { ...b, x: across[1], y: down[1] }];
    if (!isOver(newA, newB) && isFree(newA, others) && isFree(newB, others)) return put(places, newA, newB);
  }
  return put(places, { ...b, id: idA }, { ...a, id: idB });
};

const bottomOf = (places) => Math.max(0, ...places.map(({ y, h }) => y + h));

// Everything that is under one of the boxes before it goes down below it.
//   first  the boxes that stay, whatever else happens
const pushDown = (first, others) => [...others].sort(byPosition).reduce((fixed, each) => {
  let box = each;
  for (let under = fixed.filter((other) => isOver(box, other)); under.length; under = fixed.filter((other) => isOver(box, other))) {
    box = { ...box, y: bottomOf(under) };
  }
  return [...fixed, box];
}, first);

// Puts a part there, and what it covers goes down.
export const push = (places, id, at, grid) => {
  const box = intoGrid({ ...byId(places, id), ...at }, grid);
  const next = pushDown([box], without(places, id));
  return bottomOf(next) <= grid.rows ? put(places, ...next) : null;
};

// When the parts need more rows than there are, all of them get lower together.
const squeeze = (places, { rows }) => {
  const bottom = bottomOf(places);
  if (bottom <= rows) return places;
  const row = (y) => Math.round((y * rows) / bottom);
  return places.map((each) => ({ ...each, y: row(each.y), h: row(each.y + each.h) - row(each.y) }));
};

// All the same size, side by side. For more parts than anybody has.
const evenly = (places, { columns, rows }) => {
  const across = Math.min(columns, Math.ceil(Math.sqrt((places.length * columns) / rows)));
  const [w, h] = [Math.floor(columns / across), Math.max(1, Math.floor(rows / Math.ceil(places.length / across)))];
  return places.map((each, index) => ({ ...each, x: (index % across) * w, y: Math.floor(index / across) * h, w, h }));
};

// Takes apart what lies on each other. The arrangement stays as it was as far as it can.
export const tidy = (places, grid) => {
  const next = squeeze(pushDown([], places), grid);
  return put(places, ...(next.every((each) => isInside(each, grid)) ? next : evenly([...places].sort(byPosition), grid)));
};

// What only gets smaller covers nothing new.
const isWithin = (box, part) => box.x >= part.x && box.y >= part.y && box.x + box.w <= part.x + part.w && box.y + box.h <= part.y + part.h;

const isReadable = (places, before, least) => places.every((each) => {
  const { w, h } = least(each.id);
  const old = byId(before, each.id);
  return each.w >= Math.min(w, old?.w ?? w) && each.h >= Math.min(h, old?.h ?? h);
});
// The parts of `boxes` stand there, and the others make room for them: they go down, and all get a little lower.
const makeRoom = (places, box, grid, least) => {
  const next = squeeze(pushDown([box], without(places, box.id)), grid);
  return next.every((each) => isInside(each, grid)) && isReadable(next, places, least) ? put(places, ...next) : null;
};

const between = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, index) => to - Math.sign(to - from) * index);

// Pulls the edges of a part. It stops where another part begins, and at the lower edge the parts below go down as long as there is
// room. -> the places, as near as possible to what was wanted
//   wanted  { x, y, w, h }. Of the two edges of an axis only one is another one
export const resize = (places, id, wanted, grid, least) => {
  const part = byId(places, id);
  const others = without(places, id);
  const smallest = { w: Math.min(part.w, least(id).w), h: Math.min(part.h, least(id).h) };
  const edges = (start, size, end) => {
    const [from, to] = [wanted[start], wanted[start] + wanted[size]];
    const last = part[start] + part[size];
    return from === part[start]
      ? between(last, clamp(to, from + smallest[size], end)).map((at) => ({ [start]: from, [size]: at - from }))
      : between(part[start], clamp(from, 0, last - smallest[size])).map((at) => ({ [start]: at, [size]: last - at }));
  };
  const [across, down] = [edges('x', 'w', grid.columns), edges('y', 'h', grid.rows)];
  const steps = across.flatMap((acrossIt, i) => down.map((downIt, j) => ({ box: { ...part, ...acrossIt, ...downIt }, back: i + j }))).sort((a, b) => a.back - b.back);
  for (const { box } of steps) {
    if (isWithin(box, part) || isFree(box, others)) return put(places, box);
    const pushed = box.x === part.x && box.w === part.w && box.y === part.y && push(places, id, box, grid);
    if (pushed) return pushed;
  }
  return places;
};

// Gives a part another size at its place. The others make room for it.
export const setSize = (places, id, { w, h }, grid, least) => {
  const part = byId(places, id);
  const box = intoGrid({ ...part, w: Math.min(w, grid.columns), h: Math.min(h, grid.rows) }, grid);
  if (isWithin(box, part) || isFree(box, without(places, id))) return put(places, box);
  return push(places, id, box, grid) ?? makeRoom(places, box, grid, least);
};

// A new part: at a free spot, smaller when there is only a small one, and else along the lower edge, where all others make room.
//   part  { id, w, h, align }, how large it would like to be
export const add = (places, part, grid, least) => {
  const { w: leastWide, h: leastHigh } = least(part.id);
  const sizes = between(leastWide, part.w).flatMap((w) => between(leastHigh, part.h).map((h) => ({ w, h }))).sort((a, b) => b.w * b.h - a.w * a.h);
  for (const size of sizes) {
    const spot = spotNear({ ...part, ...size, x: 0, y: 0 }, places, grid, Math.max(grid.columns, grid.rows));
    if (spot) return [...places, spot];
  }
  for (const h of [part.h, leastHigh]) {
    const all = [...places, { ...part, x: 0, y: bottomOf(places), w: grid.columns, h }];
    const next = squeeze(all, grid);
    if (isReadable(next, places, least)) return next;
  }
  return null;
};

// Lets a part go.
//   at    { x, y }, where its corner is
//   over  { id, isMiddle } of the part under the pointer, or null
// -> { kind, places, other }. `kind` is what would happen: 'place', 'swap' (with `other`), 'push', or 'none'
export const drop = (places, id, at, over, grid) => {
  const swapped = () => ({ kind: 'swap', places: swap(places, id, over.id), other: over.id });
  const there = place(places, id, at, grid);
  if (there) return { kind: 'place', places: there };
  if (over?.isMiddle) return swapped();
  const beside = place(places, id, at, grid, NEAR);
  if (beside) return { kind: 'place', places: beside };
  const pushed = push(places, id, at, grid);
  if (pushed) return { kind: 'push', places: pushed };
  return over ? swapped() : { kind: 'none', places };
};

// Changes places with what stands there. When there are several, with the one that would be covered most.
const swapThere = (places, id, box) => {
  const [other] = without(places, id).filter((each) => isOver(box, each)).sort((a, b) => sharedArea(box, b) - sharedArea(box, a));
  return { kind: 'swap', places: swap(places, id, other.id), other: other.id };
};

// Moves a part to a cell that somebody has typed. -> like drop()
export const moveTo = (places, id, at, grid) => {
  const there = place(places, id, at, grid);
  if (there) return { kind: 'place', places: there };
  const pushed = push(places, id, at, grid);
  return pushed ? { kind: 'push', places: pushed } : swapThere(places, id, intoGrid({ ...byId(places, id), ...at }, grid));
};

// Moves a part by some cells, as far as there is room. When it stands at another one already, the two change places.
//   by  { x, y } in cells
// -> like drop(), and 'none' at the edge
export const moveBy = (places, id, by, grid) => {
  const part = byId(places, id);
  const wanted = intoGrid({ ...part, x: part.x + by.x, y: part.y + by.y }, grid);
  const others = without(places, id);
  const [far, deep] = [wanted.x - part.x, wanted.y - part.y];
  const after = (step) => ({ ...part, x: part.x + Math.sign(far) * Math.min(step, Math.abs(far)), y: part.y + Math.sign(deep) * Math.min(step, Math.abs(deep)) });
  const steps = Math.max(Math.abs(far), Math.abs(deep));
  if (!steps) return { kind: 'none', places };
  let free = 0;
  while (free < steps && isFree(after(free + 1), others)) free += 1;
  return free ? { kind: 'place', places: put(places, after(free)) } : swapThere(places, id, after(1));
};
