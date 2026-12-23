import { useEffect, useRef } from 'react';
import { ChevronLeft } from 'lucide-react';
import { LastChanges } from '../app/LastChanges.jsx';
import { MirrorNotice } from '../app/MirrorNotice.jsx';
import { SavedState } from '../app/SavedState.jsx';
import { hrefOf, route } from '../app/route.js';
import { useStore } from '../settings/createStore.js';
import { PlaceContext } from './place.js';

let isFirst = true;

// A page: its title and one sentence, whether everything is saved, and the blocks.
//   address  where it stands, for example "mirror/weather_1"
//   back     { to, label } for a page behind another one
export const Page = ({ address, title, sub, back, children }) => {
  const heading = useRef(null);
  const { page, wanted } = useStore(route);

  useEffect(() => {
    document.title = `${title} - Mirrorial`;
  }, [title]);
  // Another page opens at its top, and a screen reader begins with its title. A link to a row or a field goes there instead.
  useEffect(() => {
    if (!isFirst && !wanted && route.get().address === address) {
      window.scrollTo(0, 0);
      heading.current.focus({ preventScroll: true });
    }
    isFirst = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  return (
    <PlaceContext.Provider value={address ?? page}>
      <header className="flex flex-wrap items-center justify-end gap-2 pb-3.5 pt-4 md:gap-5 md:pb-5 md:pt-[26px]">
        <div className="min-w-0 flex-1 basis-[7.5rem]">
          {back && <a href={hrefOf(back.to)} className="-ml-1 inline-flex min-h-[44px] items-center gap-1 rounded-lg pr-2 text-label font-semibold text-pink"><ChevronLeft size={18} aria-hidden />{back.label}</a>}
          <h1 ref={heading} tabIndex={-1} className="text-heading font-bold leading-tight tracking-tight md:text-heading-large">{title}</h1>
          {sub && <p className="mt-0.5 hidden text-soft md:block">{sub}</p>}
        </div>
        <SavedState />
        <LastChanges />
      </header>
      <div className="grid min-w-0 gap-3.5 md:gap-[22px]">
        <MirrorNotice />
        {children}
      </div>
    </PlaceContext.Provider>
  );
};
