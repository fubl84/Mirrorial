import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { placeForKey, placeOf, stepAside } from './order.js';

// Near the upper and the lower edge of the window the page goes along. The lower one is higher, because of the bar for saving.
const EDGE = { top: 90, bottom: 150 };
const PIXELS_PER_FRAME = 10;

// Changes the order of a list with a grip in every row: with a mouse or a finger, and with the arrow keys, Home and End.
//   ids     the rows in their order
//   onMove  (id, place) -> void
// Gives { listRef, gripOf(id), styleOf(id), dragged, keepFocus(id, element) }. The rows have to be the children of the list.
// keepFocus is for before a row changes its place by other means: the element gets the focus back, or else the grip.
export const useReorder = ({ ids, onMove }) => {
  const listRef = useRef(null);
  const [drag, setDrag] = useState(null); // { id, rows, from, to, distance }
  const grab = useRef(null); // where the pointer started, and where it is
  const wantsFocus = useRef(null); // { id, element }

  const keepFocus = useCallback((id, element) => { wantsFocus.current = { id, element }; }, []);
  // A row that changes its place in the page loses the focus.
  useLayoutEffect(() => {
    const row = wantsFocus.current && listRef.current?.children[ids.indexOf(wantsFocus.current.id)];
    if (!row) return;
    const { element } = wantsFocus.current;
    wantsFocus.current = null;
    const target = element && !element.disabled ? element : row.querySelector('[data-grip]');
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  }, [ids]);

  const follow = () => {
    const { y, startY, startScroll } = grab.current;
    const distance = y - startY + window.scrollY - startScroll;
    setDrag((current) => current && { ...current, distance, to: placeOf(current.rows, current.from, distance) });
  };

  const start = (id, event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const boxes = [...listRef.current.children].map((row) => ({ top: row.offsetTop, height: row.offsetHeight }));
    const rows = boxes.map((box, index) => ({ ...box, space: (boxes[index + 1]?.top ?? box.top + box.height) - box.top }));
    const from = ids.indexOf(id);
    // The last row has nothing below it, so it takes its gap from the one above.
    if (from > 0 && from === rows.length - 1) rows[from].space = rows[from].height + rows[from - 1].space - rows[from - 1].height;
    grab.current = { y: event.clientY, startY: event.clientY, startScroll: window.scrollY };
    setDrag({ id, rows, from, to: from, distance: 0 });
  };
  const end = (isDropped) => {
    if (!drag) return;
    setDrag(null);
    if (isDropped && drag.to !== drag.from) onMove(drag.id, drag.to);
  };

  const dragged = drag?.id ?? null;
  useEffect(() => {
    if (dragged === null) return undefined;
    const cancel = (event) => { if (event.key === 'Escape') setDrag(null); };
    let frame;
    const scroll = () => {
      const { y } = grab.current;
      const step = y < EDGE.top ? -PIXELS_PER_FRAME : (y > window.innerHeight - EDGE.bottom ? PIXELS_PER_FRAME : 0);
      if (step) {
        window.scrollBy(0, step);
        follow();
      }
      frame = window.requestAnimationFrame(scroll);
    };
    window.addEventListener('keydown', cancel);
    frame = window.requestAnimationFrame(scroll);
    return () => {
      window.removeEventListener('keydown', cancel);
      window.cancelAnimationFrame(frame);
    };
  }, [dragged]);

  const gripOf = (id) => ({
    'data-grip': '',
    style: { touchAction: 'none' },
    onPointerDown: (event) => start(id, event),
    onPointerMove: (event) => {
      if (!drag) return;
      grab.current.y = event.clientY;
      follow();
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
    onKeyDown: (event) => {
      const index = ids.indexOf(id);
      const place = placeForKey(event.key, index, ids.length);
      if (place === null || drag) return;
      event.preventDefault();
      if (place === index) return;
      keepFocus(id, event.currentTarget);
      onMove(id, place);
    },
  });

  const styleOf = (id) => {
    if (!drag) return undefined;
    if (id === drag.id) return { transform: `translateY(${drag.distance}px)`, zIndex: 10, position: 'relative' };
    return { transform: `translateY(${stepAside(drag.rows, drag.from, drag.to, ids.indexOf(id))}px)`, transition: 'transform 150ms' };
  };

  return { listRef, gripOf, styleOf, dragged, keepFocus };
};
