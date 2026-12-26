import { useEffect, useRef } from 'react';
import { route } from '../app/route.js';
import { useStore } from '../settings/createStore.js';
import { focusOn } from './focus.js';
import { useAddressOf } from './place.js';

// A block with an address of its own, for example "#/system/backup". A link to it brings it into view and puts the focus on
// its title.
export const Block = ({ id, children }) => {
  const box = useRef(null);
  const address = useAddressOf(id);
  const isAimed = useStore(route).address === address;
  useEffect(() => {
    if (!isAimed) return;
    focusOn(box.current.querySelector('h2'));
    box.current.scrollIntoView();
  }, [isAimed]);
  return <div ref={box} className="min-w-0 scroll-mt-4">{children}</div>;
};
