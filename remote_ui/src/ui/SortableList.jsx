import { GripVertical } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { announce } from './announce.js';
import { Button } from './Button.jsx';
import { useReorder } from './useReorder.js';

// A list whose order a person can change: by dragging the grip, with the arrow keys on it, or with the buttons <MoveButtons>
// that stand in an open row.
//   rows    [{ id, name }] in their order
//   onMove  (id, place) -> void
//   The grip stands in the middle of a closed row. An open one, and one with something below it, has it at the top: 10px from there,
//   or as [--grip:22px] on something around the list says
//   children  (row, { move }) -> what stands beside the grip. move(place) is for MoveButtons
export const SortableList = ({ label, rows, onMove, children }) => {
  const { shell: { order } } = useTexts();
  const ids = rows.map(({ id }) => id);
  const move = (id, place) => {
    onMove(id, place);
    announce(order.moved(rows.find((row) => row.id === id).name, place + 1, rows.length));
  };
  const { listRef, gripOf, styleOf, dragged, keepFocus } = useReorder({ ids, onMove: move });
  return (
    <>
      {rows.length > 1 && <p className="mb-2 text-small text-soft">{order.hint}<span className="[@media(hover:none)]:hidden">{` ${order.hintKeys}`}</span></p>}
      <ul ref={listRef} aria-label={label} className="relative divide-y divide-line">
        {rows.map((row, index) => (
          <li key={row.id} style={styleOf(row.id)} className={`flex items-start gap-1 bg-card has-[>div>:only-child_h3>button[aria-expanded=false]]:items-center has-[>div>:only-child_h3>button[aria-expanded=false]]:[--grip:0px] ${dragged === row.id ? 'rounded-control bg-raised shadow-[0_10px_30px_#000]' : ''}`}>
            {rows.length > 1 && (
              <button type="button" {...gripOf(row.id)} aria-label={order.grip(row.name, index + 1, rows.length)} className="-ml-2 mt-[var(--grip,10px)] grid h-11 w-11 shrink-0 cursor-grab place-items-center rounded-control text-soft hover:text-ink active:cursor-grabbing">
                <GripVertical size={20} aria-hidden />
              </button>
            )}
            <div className="min-w-0 flex-1">
              {children(row, {
                index,
                count: rows.length,
                move: (place, button) => {
                  keepFocus(row.id, button);
                  move(row.id, place);
                },
              })}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
};

// The way without dragging.
export const MoveButtons = ({ index, count, move }) => {
  const { shell: { order } } = useTexts();
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={index === 0} onClick={(event) => move(index - 1, event.currentTarget)}>{order.up}</Button>
      <Button disabled={index === count - 1} onClick={(event) => move(index + 1, event.currentTarget)}>{order.down}</Button>
    </div>
  );
};
