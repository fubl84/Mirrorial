import { bringBack, getAt, newId, pathTo } from '../../settings/paths.js';
import { isSame } from '../../settings/merge.js';
import { firstModule } from '../../modules/firstModule.js';
import { MOST_PAGES, addNewPage } from '../../modules/turns/turns.js';
import { GRID, add, byPosition, place } from './layout.js';

// What hangs on the mirror and what is only set up, in the tree of all settings. Pure functions, except for new ids.

export const SIDES = Object.keys(GRID);
const otherSide = (side) => SIDES.find((each) => each !== side);

export const placesPath = (side) => pathTo('layouts', side, 'places');
export const placesAt = (tree, side) => tree.layouts[side].places;
const isAt = (tree, side, id) => placesAt(tree, side).some((each) => each.id === id);
export const withPlaces = (tree, side, places) => ({ ...tree, layouts: { ...tree.layouts, [side]: { ...tree.layouts[side], places } } });
const withoutModule = (tree, id) => ({ ...tree, modules: Object.fromEntries(Object.entries(tree.modules).filter(([each]) => each !== id)) });

export const pagesOf = (tree, id) => tree.modules[id]?.config.pages ?? [];
// The part that takes turns and has this one as a page.
export const ownerOf = (tree, id) => Object.keys(tree.modules).find((each) => pagesOf(tree, each).some((page) => page.id === id)) ?? null;
// The part with a place that shows a module: itself, or the one that takes turns.
export const partFor = (tree, side, id) => {
  if (!tree.modules[id]) return null;
  const owner = ownerOf(tree, id);
  return [id, owner].find((each) => each && isAt(tree, side, each)) ?? null;
};
// On which side a module is seen, the wanted one first. null: it is only set up.
export const sideOf = (tree, id, wanted) => [wanted, otherSide(wanted)].find((side) => partFor(tree, side, id)) ?? null;

// How small a part of a type can be, for layout.js.
export const leastFor = (tree, moduleTypes, side) => (id) => moduleTypes[tree.modules[id]?.type]?.smallest[side] ?? { w: 1, h: 1 };

// The parts of a side as somebody sees them, from top to bottom. What is taken off stays in the list until it is saved.
//   -> [{ id, isRemoved }]
export const rowsAt = (saved, draft, side) => {
  const removed = placesAt(saved, side).filter(({ id }) => !isAt(draft, side, id) && !ownerOf(draft, id));
  return [...placesAt(draft, side), ...removed].sort(byPosition).map(({ id }) => ({ id, isRemoved: !isAt(draft, side, id) }));
};

// What can be hung up on a side and has settings already: it hangs only on the other side, or nowhere.
//   -> [{ id, type, isElsewhere }]
export const setUpBefore = (tree, side) => Object.entries(tree.modules)
  .filter(([id]) => !isAt(tree, side, id) && !ownerOf(tree, id))
  .map(([id, { type }]) => ({ id, type, isElsewhere: isAt(tree, otherSide(side), id) }));

// Hangs up a part that is set up. -> the tree, or null when there is no room
export const hangUp = (tree, moduleTypes, side, id) => {
  const usual = moduleTypes[tree.modules[id].type]?.size[side] ?? { w: 12, h: 9 };
  const align = tree.modules[id].type === 'clock' ? 'start' : 'stretch';
  const places = add(placesAt(tree, side), { id, ...usual, align }, GRID[side], leastFor(tree, moduleTypes, side));
  return places && withPlaces(tree, side, places);
};

// -> { tree, id }, or null when there is no room
export const hangUpNew = (tree, moduleTypes, side, type) => {
  const id = newId(type);
  const next = hangUp({ ...tree, modules: { ...tree.modules, [id]: firstModule(tree, type, moduleTypes) } }, moduleTypes, side, id);
  return next && { tree: next, id };
};

// Whether a kind of part is on a side, alone or as one that takes turns.
export const isShown = (tree, side, type) => Object.keys(tree.modules).some((id) => tree.modules[id].type === type && partFor(tree, side, id));

// A place for a part that somebody needs right now.
//   -> { tree, id, how }, or null when there is none. `id` is the part to look at. `how` is 'free', 'closer' when the others move
//      closer together for it, or 'turns' when it takes turns with others
export const placeFor = (tree, moduleTypes, side, type) => {
  const known = setUpBefore(tree, side).find((each) => each.type === type);
  const next = known ? { tree: hangUp(tree, moduleTypes, side, known.id), id: known.id } : hangUpNew(tree, moduleTypes, side, type);
  if (next?.tree) {
    const others = placesAt(next.tree, side).filter(({ id }) => id !== next.id);
    return { ...next, how: isSame(others, placesAt(tree, side)) ? 'free' : 'closer' };
  }
  const turning = placesAt(tree, side).find(({ id }) => tree.modules[id]?.type === 'module_rotator' && pagesOf(tree, id).length < MOST_PAGES);
  return turning ? { tree: addNewPage(tree, turning.id, type, moduleTypes), id: turning.id, how: 'turns' } : null;
};

// Takes a part off one side. Its settings stay for another time, when somebody has set something.
export const takeOff = (tree, moduleTypes, side, id) => {
  const next = withPlaces(tree, side, placesAt(tree, side).filter((each) => each.id !== id));
  const { type } = tree.modules[id];
  const isUntouched = moduleTypes[type] && isSame(tree.modules[id], firstModule(tree, type, moduleTypes));
  return isUntouched && !isAt(next, otherSide(side), id) ? withoutModule(next, id) : next;
};

// Back to where it hung, or beside it when something else hangs there now. -> the tree, or null when there is no room
export const hangBack = (tree, saved, moduleTypes, side, id) => {
  const next = tree.modules[id] ? tree : { ...tree, modules: { ...tree.modules, [id]: saved.modules[id] } };
  const path = `${placesPath(side)}${pathTo(id)}`;
  // At its old place in the list too, or the order of the parts would be a change that nobody made.
  const back = bringBack(next, saved, path);
  if (place(placesAt(back, side), id, {}, GRID[side])) return back;
  const places = add(placesAt(next, side), getAt(saved, path), GRID[side], leastFor(next, moduleTypes, side));
  return places && withPlaces(next, side, places);
};

export const throwAway = withoutModule;

// The picture stays at a page of a part that takes turns while somebody changes this page.
export const withPageShown = (tree, id) => {
  const owner = id && ownerOf(tree, id);
  if (!owner) return tree;
  const { type, config } = tree.modules[owner];
  return { ...tree, modules: { ...tree.modules, [owner]: { type, config: { ...config, pages: config.pages.filter((page) => page.id === id) } } } };
};

// What a mirror without any part begins with.
const FIRST = ['clock', 'weather', 'daily_brief', 'calendar'];
export const withFirstParts = (tree, moduleTypes, side) => FIRST.filter((type) => moduleTypes[type]).reduce((next, type) => {
  const known = setUpBefore(next, side).find((each) => each.type === type);
  return (known ? hangUp(next, moduleTypes, side, known.id) : hangUpNew(next, moduleTypes, side, type)?.tree) ?? next;
}, tree);

// A place without its part. It can come from putting two devices together, and the mirror does not store it.
export const withoutLostPlaces = (tree) => SIDES.reduce((next, side) => {
  const places = placesAt(next, side).filter(({ id }) => next.modules[id]);
  return places.length === placesAt(next, side).length ? next : withPlaces(next, side, places);
}, tree);
