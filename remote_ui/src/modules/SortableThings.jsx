import { useLayoutEffect, useRef } from 'react';
import { settings, useSettings } from '../settings/index.js';
import { bringBack, getAt, pathTo, rowsOf, setAt } from '../settings/paths.js';
import { useTexts } from '../texts/index.js';
import { NotSaved, Notes } from '../ui/Field.jsx';
import { RemovedRow } from '../ui/List.jsx';
import { SortableList } from '../ui/SortableList.jsx';
import { announce } from '../ui/announce.js';
import { useField } from '../ui/useField.js';
import { moveTo } from './lists.js';

// A list in the settings that a person sorts and takes things out of: the tiles, the ways, the parts that take turns. What is
// taken out stays in its place until somebody saves, and can be kept.
//   path     of the list
//   nameOf   (value) -> its name
//   takeOut, keep   (tree, id) -> tree, when more changes than the list
//   error    a text, for what is wrong with the list as a whole
//   children (value, order, remove) -> the row. `order` is for MoveButtons
export const SortableThings = ({ path, label, nameOf, takeOut, keep, error, children }) => {
  const { shell } = useTexts();
  const { saved, draft } = useSettings();
  const field = useField({ path, error }); // the order is a setting too
  const { frame, control, label: order, isChanged } = field;
  const box = useRef(null);
  const wanted = useRef(null);
  const rows = rowsOf(getAt(saved, path), getAt(draft, path));

  // The button that was pressed goes away with its row. The one that takes its place gets the focus, or else the one for adding.
  useLayoutEffect(() => {
    if (wanted.current === null) return;
    const place = box.current.querySelector(`[data-thing="${CSS.escape(wanted.current)}"]`) ?? box.current.closest('section');
    place.querySelector('button').focus();
    wanted.current = null;
  });
  const change = (id, next) => {
    wanted.current = id;
    settings.change(next);
  };
  const remove = (id, name) => {
    change(id, (tree) => (takeOut ? takeOut(tree, id) : setAt(tree, `${path}${pathTo(id)}`, undefined)));
    announce(getAt(saved, `${path}${pathTo(id)}`) ? shell.isRemoved(name) : shell.changes.removed(name)); // a new one is gone at once
  };

  // What was taken out right behind a row. -1 is the start of the list.
  const removedBehind = (index) => {
    const next = rows.findIndex(({ isRemoved }, at) => at > index && !isRemoved);
    return rows.slice(index + 1, next < 0 ? undefined : next);
  };
  const showRemoved = (all) => all.map(({ id, value }) => (
    <div key={id} data-thing={id} className="border-t border-line first:border-t-0">
      <RemovedRow name={nameOf(value)} onKeep={() => change(id, (tree) => (keep ? keep(tree, id) : bringBack(tree, saved, `${path}${pathTo(id)}`)))} />
    </div>
  ));
  const present = rows.filter(({ isRemoved }) => !isRemoved);

  return (
    <div ref={box}>
      <div {...frame} role="group" aria-label={label} aria-describedby={control['aria-describedby']} tabIndex={-1}>
        {isChanged && <p className="flex flex-wrap items-center gap-x-3 text-label font-semibold">{order}<NotSaved id={`${field.id}-changed`} /></p>}
        <Notes field={field} />
      </div>
      {showRemoved(removedBehind(-1))}
      {present.length > 0 && (
        <SortableList
          label={label}
          rows={present.map(({ id, value }) => ({ id, name: nameOf(value) }))}
          onMove={(id, place) => settings.change((tree) => setAt(tree, path, moveTo(getAt(tree, path), id, place)))}
        >
          {({ id, name }, order) => {
            const { value } = present.find((row) => row.id === id);
            return (
              <>
                <div data-thing={id}>{children(value, order, () => remove(id, name))}</div>
                {/* A removed one stands with the one above it, so that it has no grip of its own. */}
                {showRemoved(removedBehind(rows.findIndex((row) => row.id === id)))}
              </>
            );
          }}
        </SortableList>
      )}
    </div>
  );
};
