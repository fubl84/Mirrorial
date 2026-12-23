import { useMemo } from 'react';
import { mirror } from '../../app/mirror.js';
import { hrefOf, route } from '../../app/route.js';
import { uprightSize } from '../../mirror/bridge.js';
import { MODULES } from '../../modules/index.js';
import { listChanges } from '../../settings/changes.js';
import { createStore, useStore } from '../../settings/createStore.js';
import { settings, useSettings } from '../../settings/index.js';
import { isSame } from '../../settings/merge.js';
import { changeTexts, namesFor } from '../../settings/words.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { GRID, drop, moveBy, moveTo, resize, setSize, swap, tidy } from './layout.js';
import {
  SIDES, hangBack, hangUp, hangUpNew, leastFor, partFor, placesAt, takeOff, throwAway, withFirstParts, withPlaces,
} from './parts.js';
import { arrange } from './readyMade.js';
import { createSteps } from './steps.js';

// What somebody does on the Mirror page. The picture, the list, the keyboard and the buttons all go through here, so they do the
// same and say the same.

const LOOK = { what: 'look' };

// The space between the parts, in points of the mirror. Another one from before stays and is offered too.
export const GAPS = new Map([[4, 'small'], [8, 'medium'], [16, 'large'], [24, 'huge']]);
export const gapText = (gap, { gaps }) => gaps[GAPS.get(gap)] ?? gaps.own(gap);

//   side  'portrait' or 'landscape', null = as the mirror hangs
//   open  what stands beside the picture: { what: 'part', id, tool: null | 'move' | 'swap' | 'size' }, or { what } with 'look',
//         'add', 'readyMade' or 'gap'
//   note  why something was not possible
export const designer = createStore({ side: null, open: LOOK, note: '' });
export const steps = createSteps(settings);

// After the page is drawn again: what had the focus can be gone.
export const focusSoon = (...selectors) => requestAnimationFrame(() => {
  const element = selectors.map((selector) => document.querySelector(selector)).find(Boolean);
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: 'nearest' });
});
export const HEADING = '[data-panel] h2';
// The same, only when nothing has the focus any more.
const keepFocus = () => requestAnimationFrame(() => { if (document.activeElement === document.body) focusSoon(HEADING); });

export const open = (what) => {
  designer.set({ open: { what }, note: '' });
  focusSoon(HEADING);
};
//   tool  null closes it
export const setTool = (tool) => designer.set(({ open: now }) => ({ open: { ...now, tool }, note: '' }));

// The address names the chosen part, so that a reload finds it again. Back does not go through every part that was looked at.
// A part with a page of its own has its address there.
const nameInAddress = (tree, id) => {
  const address = MODULES[tree.modules[id].type]?.Details ? 'mirror' : `mirror/${id}`;
  if (route.get().address !== address) window.location.replace(hrefOf(address));
};
export const choose = (tree, id) => {
  const now = designer.get().open;
  if (now.what !== 'part' || now.id !== id) designer.set({ open: { what: 'part', id, tool: null }, note: '' });
  nameInAddress(tree, id);
};

// Everything that the page shows, from the draft.
export const useDesigner = () => {
  const { side: wanted, open: now, note } = useStore(designer);
  const { saved, draft: tree, moduleTypes } = useSettings();
  const { answer } = useStore(mirror);
  const texts = useTexts();
  return useMemo(() => {
    const upright = uprightSize(answer?.mirror, tree.system.rotation);
    const hangs = upright.width > upright.height ? 'landscape' : 'portrait';
    const side = wanted ?? hangs;
    const typeOf = (id) => (tree.modules[id] ?? saved.modules[id])?.type;
    const typeName = (type) => texts.modules.types[type] ?? type;
    // Two parts of the same kind get a number.
    const nameOf = (id) => {
      const type = typeOf(id);
      const alike = Object.keys(tree.modules).filter((each) => typeOf(each) === type && partFor(tree, side, each) === each);
      return alike.indexOf(id) > 0 ? `${typeName(type)} ${alike.indexOf(id) + 1}` : typeName(type);
    };
    const isThere = now.what !== 'part' || partFor(tree, side, now.id);
    return {
      tree, saved, moduleTypes, texts: texts.mirror, shell: texts.shell, side, hangs, note, typeOf, typeName, nameOf,
      open: isThere ? now : LOOK,
      chosen: isThere && now.what === 'part' ? now.id : null,
      grid: GRID[side],
      gap: tree.layouts[side].gap,
      places: placesAt(tree, side),
      least: leastFor(tree, moduleTypes, side),
      sizeOf: (each) => (each === hangs ? upright : { width: upright.height, height: upright.width }),
    };
  }, [wanted, now, note, saved, tree, moduleTypes, answer, texts]);
};

const refuse = (note) => {
  designer.set({ note });
  announce(note);
};
// Everything that somebody does at once is one step. Moving a part cell by cell is one as long as it goes on.
const act = (update, isGoingOn = false) => {
  if (!isGoingOn) steps.begin();
  settings.change(update);
  if (!isGoingOn) steps.begin();
  designer.set({ note: '' });
};

// What can be done with the parts of the side that is in view.
//   now  of useDesigner()
export const actionsFor = (now) => {
  const { tree, saved, moduleTypes, texts, shell, side, grid, places, least, nameOf, typeOf, typeName } = now;
  const partAt = (list, id) => list.find((each) => each.id === id);
  const put = (next, isGoingOn) => act((draft) => withPlaces(draft, side, next), isGoingOn);
  // While somebody drags a part, Undo or another device can change where the parts are. Then the drag counts for nothing.
  const isOld = () => !isSame(placesAt(settings.get().draft, side), places);

  //   result  of drop(), moveBy() or moveTo()
  const finish = (id, { kind, places: next, other }, { isGoingOn = false, why = texts.why.noRoom } = {}) => {
    if (isOld()) return undefined;
    if (kind === 'none') return refuse(why);
    if (isSame(next, places)) return designer.set({ note: '' });
    put(next, isGoingOn && kind === 'place');
    return announce(kind === 'swap' ? texts.swapped(nameOf(id), nameOf(other)) : texts.at(nameOf(id), partAt(next, id)));
  };
  //   wanted  { w, h }
  const finishSize = (id, next, wanted, { isGoingOn = false, isSmaller = wanted.w < partAt(places, id).w || wanted.h < partAt(places, id).h } = {}) => {
    if (isOld()) return undefined;
    const [before, after] = [partAt(places, id), partAt(next ?? places, id)];
    if (isSame(before, after)) return refuse(isSmaller ? texts.why.smallest : texts.why.noRoom);
    put(next, isGoingOn);
    const isAll = after.w === wanted.w && after.h === wanted.h;
    if (!isAll) designer.set({ note: isSmaller ? texts.why.smallest : texts.why.asFar });
    return announce(texts.sized(nameOf(id), after));
  };
  const pull = (id, wanted) => resize(places, id, { ...partAt(places, id), ...wanted }, grid, least);
  const usual = (id) => moduleTypes[typeOf(id)]?.size[side] ?? partAt(places, id);
  const SIZES = {
    small: (id) => least(id),
    medium: usual,
    large: (id) => ({ w: usual(id).w, h: Math.round(usual(id).h * 1.5) }),
    full: (id) => ({ w: grid.columns, h: partAt(places, id).h }),
  };
  const hang = (next, id, type) => {
    if (!next) return refuse(texts.why.full);
    act(() => next);
    choose(next, id);
    focusSoon(HEADING);
    return announce(texts.add.added(typeName(type)));
  };

  return {
    finish,
    finishSize,
    pull,
    move: (id, by) => finish(id, moveBy(places, id, by, grid), { isGoingOn: true, why: texts.why.edge }),
    dropAt: (id, at, over) => drop(places, id, at, over, grid),
    moveTo: (id, at) => finish(id, moveTo(places, id, at, grid)),
    swapWith: (id, other) => {
      finish(id, { kind: 'swap', places: swap(places, id, other), other });
      setTool(null);
      keepFocus();
    },
    // Pulls the right or the lower edge, as with the mouse.
    stretch: (id, by) => {
      const { w, h } = partAt(places, id);
      const wanted = { w: w + (by.w ?? 0), h: h + (by.h ?? 0) };
      finishSize(id, pull(id, wanted), wanted, { isGoingOn: true });
    },
    stretchTo: (id, wanted) => finishSize(id, pull(id, wanted), { ...partAt(places, id), ...wanted }),
    // The others make room for it.
    setSize: (id, name) => {
      const wanted = SIZES[name](id);
      const { w, h } = partAt(places, id);
      if (w !== wanted.w || h !== wanted.h) finishSize(id, setSize(places, id, wanted, grid, least), wanted);
    },
    grow: (id, by) => {
      const [{ w, h }, small] = [partAt(places, id), least(id)];
      const size = (cells, from, to) => Math.min(Math.max(cells + by, Math.min(cells, from)), to);
      const wanted = { w: size(w, small.w, grid.columns), h: size(h, small.h, grid.rows) };
      finishSize(id, setSize(places, id, wanted, grid, least), wanted, { isGoingOn: true, isSmaller: by < 0 });
    },
    takeOff: (id) => {
      const wasSaved = placesAt(saved, side).some((each) => each.id === id);
      act((draft) => takeOff(draft, moduleTypes, side, id));
      designer.set({ open: LOOK });
      if (route.get().address !== 'mirror') window.location.replace(hrefOf('mirror'));
      announce(wasSaved ? shell.isRemoved(nameOf(id)) : shell.changes.removed(nameOf(id)));
      focusSoon(`[data-removed="${id}"] button`, '[data-parts] h2');
    },
    keep: (id) => {
      const next = hangBack(tree, saved, moduleTypes, side, id);
      if (!next) return refuse(texts.why.full);
      act(() => next);
      return focusSoon(`[data-row="${id}"]`);
    },
    add: (type) => {
      const next = hangUpNew(tree, moduleTypes, side, type);
      return hang(next?.tree, next?.id, type);
    },
    addAgain: (id) => hang(hangUp(tree, moduleTypes, side, id), id, typeOf(id)),
    throwAway: (id) => {
      act((draft) => throwAway(draft, id));
      announce(texts.add.thrownAway(nameOf(id)));
      focusSoon(HEADING);
    },
    begin: () => {
      act((draft) => withFirstParts(draft, moduleTypes, side));
      announce(texts.empty.done);
      focusSoon('[data-parts] h2');
    },
    tidy: () => {
      put(tidy(places, grid));
      announce(texts.overlap.done);
      focusSoon('[data-parts] h2');
    },
    arranged: (name) => arrange(name, side, places, typeOf),
    arrange: (name) => {
      put(arrange(name, side, places, typeOf));
      announce(texts.readyMade.done(texts.readyMade.names[name]));
    },
  };
};

// -> { canUndo, canRedo, undo, redo }
export const useSteps = () => {
  const { done, undone } = useStore(steps);
  const { side } = useDesigner();
  const texts = useTexts();
  const go = (step, said) => {
    if (!step) return;
    // What changes is seen.
    const touched = SIDES.filter((each) => step.paths.some((path) => path.startsWith(`/layouts/${each}/`)));
    designer.set({ note: '', ...(touched.length && !touched.includes(side) ? { side: touched[0] } : {}) });
    const names = namesFor({ saved: step.before, draft: step.after, names: settings.get().names }, texts);
    announce(said(changeTexts(listChanges(step.before, step.after), names, texts).join('. ')));
    keepFocus();
  };
  return {
    canUndo: done.length > 0,
    canRedo: undone.length > 0,
    undo: () => go(steps.undo(), texts.mirror.undone),
    redo: () => go(steps.redo(), texts.mirror.redone),
  };
};
