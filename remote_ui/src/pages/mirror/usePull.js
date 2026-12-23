import { useEffect, useRef } from 'react';

const FROM = 4; // a hand that only presses moves a little too

// Pulling something with the mouse, a finger or a pen. A press without a move stays a click.
//   -> begin(event, { onStart, onMove, onEnd, onCancel }) for onPointerDown
//      onMove({ x, y }, { clientX, clientY })  how far, in px, and where the pointer is
//      onCancel  Escape, or the system needs the finger for something else
export const usePull = () => {
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);

  return (event, { onStart, onMove, onEnd, onCancel }) => {
    if (event.button !== 0 || !event.isPrimary || stop.current) return;
    const { pointerId, pageX, pageY, currentTarget } = event;
    let isPulling = false;

    const move = (now) => {
      if (now.pointerId !== pointerId) return;
      const by = { x: now.pageX - pageX, y: now.pageY - pageY };
      if (!isPulling && Math.hypot(by.x, by.y) < FROM) return;
      if (!isPulling) {
        isPulling = true;
        currentTarget.setPointerCapture(pointerId);
        onStart?.();
      }
      onMove(by, now);
    };
    const up = (now) => {
      if (now.pointerId !== pointerId) return;
      stop.current();
      if (!isPulling) return;
      swallowClick();
      onEnd();
    };
    const cancel = (now) => {
      if (now.pointerId !== undefined && now.pointerId !== pointerId) return;
      stop.current();
      if (isPulling) onCancel();
    };
    const key = (now) => {
      if (now.key !== 'Escape' || !isPulling) return;
      now.preventDefault();
      // The pointer is still down, and its click is none.
      window.addEventListener('pointerup', swallowClick, { once: true });
      cancel({});
    };
    const listeners = { pointermove: move, pointerup: up, pointercancel: cancel, keydown: key };
    Object.entries(listeners).forEach(([name, listener]) => window.addEventListener(name, listener));
    stop.current = () => {
      Object.entries(listeners).forEach(([name, listener]) => window.removeEventListener(name, listener));
      stop.current = null;
    };
  };
};

// The browser sends a click after the pointer is up.
const swallowClick = () => {
  const swallow = (event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
};
