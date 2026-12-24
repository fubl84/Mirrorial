import { isSame } from '../../settings/merge.js';
import { firstConfig } from '../firstConfig.js';
import { bringBack, getAt, newId, pathTo, setAt } from '../../settings/paths.js';

// A part that takes turns shows other parts, one after the other. They are parts of their own, in `modules` like all others,
// and stand in `config.pages` as { id, align } instead of in a layout. All functions take the tree of the settings.

export const MOST_PAGES = 3; // as in backend/src/settings/moduleTypes.js

const isTurning = ({ type }) => type === 'module_rotator';

// The part that shows `id` as one of its pages, or null.
export const ownerOf = ({ modules }, id) => Object.keys(modules).find((each) => isTurning(modules[each]) && modules[each].config.pages.some((page) => page.id === id)) ?? null;

// The parts that are set up and hang nowhere.
export const setUpBefore = (tree) => {
  const placed = Object.values(tree.layouts).flatMap(({ places }) => places.map(({ id }) => id));
  return Object.keys(tree.modules).filter((id) => !isTurning(tree.modules[id]) && !placed.includes(id) && !ownerOf(tree, id));
};
// What can take turns. A part that takes turns itself cannot.
export const typesForPages = (moduleTypes) => Object.keys(moduleTypes).filter((type) => !isTurning({ type }));

const pagesAt = (id) => `${pathTo('modules', id)}/config/pages`;

export const addPage = (tree, turningId, id) => setAt(tree, `${pagesAt(turningId)}${pathTo(id)}`, { id, align: 'stretch' });
export const addNewPage = (tree, turningId, type, moduleTypes) => {
  const id = newId(type);
  return addPage(setAt(tree, pathTo('modules', id), { type, config: firstConfig(tree, type, moduleTypes) }), turningId, id);
};

// Its settings stay for another time, when somebody has set something.
export const takeOut = (tree, turningId, id, moduleTypes) => {
  const next = setAt(tree, `${pagesAt(turningId)}${pathTo(id)}`, undefined);
  const { type, config } = tree.modules[id];
  return moduleTypes[type] && isSame(config, firstConfig(tree, type, moduleTypes)) ? setAt(next, pathTo('modules', id), undefined) : next;
};
export const putBack = (tree, saved, turningId, id) => {
  const module = pathTo('modules', id);
  const next = getAt(tree, module) ? tree : setAt(tree, module, getAt(saved, module));
  return bringBack(next, saved, `${pagesAt(turningId)}${pathTo(id)}`);
};
