import { useLayoutEffect, useRef } from 'react';

// For what lies over the page at its lower edge: its height stands in a variable of the page (see index.css), so that nothing
// ends below it, also with large text. When it comes or grows over the field that somebody is typing in, the field moves up.
//   name  '--tabs' or '--bar'
export const useRoom = (name) => {
  const element = useRef(null);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    let frame = 0;
    const measure = () => {
      style.setProperty(name, `${element.current?.offsetHeight ?? 0}px`);
      const focused = document.activeElement;
      if (focused?.closest('main')) focused.scrollIntoView({ block: 'nearest' });
    };
    // In the next picture: the new height can change what is watched here, and a browser reports that as a mistake while it still looks.
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    });
    observer.observe(element.current);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      style.removeProperty(name);
    };
  }, [name]);
  return element;
};
