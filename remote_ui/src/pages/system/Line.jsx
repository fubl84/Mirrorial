import { useEffect, useRef } from 'react';
import { route } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { focusOn } from './focus.js';

export const Lines = ({ children }) => <div className="divide-y divide-line">{children}</div>;

// What it is stands on the left and what one can do on the right, or below where there is no room for both.
export const Line = ({ title, help, children }) => (
  <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 py-3">
    <div className="min-w-0 flex-1 basis-40">
      <p className="font-semibold leading-snug">{title}</p>
      {help && <p className="mt-0.5 text-small text-soft">{help}</p>}
    </div>
    {children}
  </div>
);

// The same for a field of ui/, which has its label above.
const FRAME = '[&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:gap-x-3 [&>div]:gap-y-2 [&>div>*]:min-w-0 [&>div>*]:max-w-full';
const LABEL = '[&>div>span:first-child]:mb-0 [&>div>span:first-child]:flex-1 [&>div>span:first-child]:basis-24';
const CONTROL = '[&_select]:w-auto [&_select]:max-w-full [&_input[type=time]]:w-auto [&>div>p]:mt-0 [&>div>p]:basis-full';
export const LineField = ({ children }) => <div className={`py-2.5 ${FRAME} ${LABEL} ${CONTROL}`}>{children}</div>;

// A block with an address of its own, for example "#/system/backup". A link to it brings it into view and puts the focus on
// its title.
export const Block = ({ id, children }) => {
  const box = useRef(null);
  const isAimed = useStore(route).address === `system/${id}`;
  useEffect(() => {
    if (!isAimed) return;
    focusOn(box.current.querySelector('h2'));
    box.current.scrollIntoView();
  }, [isAimed]);
  return <div ref={box} className="min-w-0 scroll-mt-4">{children}</div>;
};
