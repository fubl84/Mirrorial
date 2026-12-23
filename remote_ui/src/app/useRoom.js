import { useLayoutEffect, useRef } from 'react';

// For what lies over the page at its lower edge: its height stands in a variable of the page (see index.css), so that nothing
// ends below it, also with large text. When it comes or grows over the field that somebody is typing in, the field moves up.
//   name  '--tabs' or '--bar'
export const useRoom = (name) => {
  const element = useRef(null);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const observer = new ResizeObserver(() => {
      style.setProperty(name, `${element.current?.offsetHeight ?? 0}px`);
      const focused = document.activeElement;
      if (focused?.closest('main')) focused.scrollIntoView({ block: 'nearest' });
    });
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      style.removeProperty(name);
    };
  }, [name]);
  return element;
};
