import { useLayoutEffect, useRef } from 'react';

// For what lies over the page at its lower edge: its height stands in a variable of the page (see index.css), so that nothing
// ends below it, also with large text.
//   name  '--tabs' or '--bar'
export const useRoom = (name) => {
  const element = useRef(null);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    const observer = new ResizeObserver(() => style.setProperty(name, `${element.current?.offsetHeight ?? 0}px`));
    observer.observe(element.current);
    return () => {
      observer.disconnect();
      style.removeProperty(name);
    };
  }, [name]);
  return element;
};
