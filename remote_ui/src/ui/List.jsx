import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Undo2 } from 'lucide-react';
import { route, hrefOf } from '../app/route.js';
import { useStore } from '../settings/createStore.js';
import { useIsChangedAt } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { announce } from './announce.js';
import { Button } from './Button.jsx';
import { NotSaved } from './Field.jsx';
import { PlaceContext, useAddressOf } from './place.js';

export const List = ({ label, children }) => <ul aria-label={label} className="divide-y divide-line">{children}</ul>;

const Text = ({ title, sub, state, isAmber, isChanged }) => (
  <span className={`min-w-0 flex-1 hyphens-auto ${isChanged ? 'basis-40' : 'basis-28'}`}>
    <span className="block font-semibold leading-snug">{title}</span>
    {sub && <span className={`block text-small ${isAmber ? 'text-amber' : 'text-soft'}`}>{sub}</span>}
    {state && <span className="mt-0.5 block md:hidden">{state}</span>}
  </span>
);

// One thing in a list. With `children` it opens in place, with `to` it is a link, and else it only shows something.
//   id      the last part of its address, for example the id of a person. "#/people/member_4" opens the row
//   lead    in front: IconTile, Avatar or Dot. With `isWideLead` it is wider than those, and the text goes below it on a phone
//   sub     the line under the title, amber with `isAmber`
//   state   <State>, on a phone under the text
//   end     something short on the right, and below the text where there is no room for both
//   action  a button on the right, for a row that does not open
export const Row = ({ id, lead, isWideLead, title, sub, isAmber, state, end, action, to, children }) => {
  const address = useAddressOf(id);
  const panelId = useId();
  const { address: current, wanted } = useStore(route);
  const isAimed = id !== undefined && (current === address || current.startsWith(`${address}/`));
  const isChanged = useIsChangedAt(address) && id !== undefined;
  const [isOpen, setIsOpen] = useState(isAimed);
  const [button, row] = [useRef(null), useRef(null)];

  useEffect(() => { if (isAimed) setIsOpen(true); }, [isAimed, wanted]);
  // A link to the row, not to a field in it. The field has already taken the focus. What is in the row is seen too: a high one
  // begins at the top of the screen.
  useEffect(() => {
    if (!isAimed || wanted || !button.current) return;
    button.current.focus({ preventScroll: true });
    row.current.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAimed, isOpen]);

  const words = (
    <span className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-3 ${isWideLead ? 'basis-36' : ''}`}>
      <Text {...{ title, sub, state, isAmber, isChanged }} />
      {isChanged && <NotSaved />}
      {end && <span className="flex max-w-full items-center gap-2 text-soft">{end}</span>}
      {state && <span className="hidden max-w-full md:block">{state}</span>}
    </span>
  );
  const inside = isWideLead ? <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">{lead}{words}</span> : <>{lead}{words}</>;
  const layout = 'flex min-h-[64px] w-full items-center gap-3.5 rounded-lg py-2.5 text-left';
  if (to) return <li><a href={hrefOf(to)} className={layout}>{inside}<ChevronRight size={20} aria-hidden className="shrink-0" /></a></li>;
  if (!children) return <li className={layout}>{inside}{action}</li>;
  return (
    <li ref={row}>
      <h3>
        <button ref={button} type="button" aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} onClick={() => setIsOpen(!isOpen)} className={layout}>
          {inside}
          <ChevronDown size={20} aria-hidden className={`shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      {isOpen && <div id={panelId} className="grid grid-cols-1 gap-4 border-t border-line pb-5 pt-4"><PlaceContext.Provider value={address}>{children}</PlaceContext.Provider></div>}
    </li>
  );
};

// Something that is removed with the next save. Nobody is asked, because it can be kept until then.
export const RemovedRow = ({ name, onKeep }) => {
  const { shell } = useTexts();
  return (
    <div className="flex min-h-[64px] flex-wrap items-center gap-3.5 py-2.5">
      <p className="min-w-0 flex-1 basis-28 hyphens-auto font-semibold text-amber">{shell.isRemoved(name)}</p>
      <Button
        icon={Undo2}
        onClick={() => {
          onKeep();
          announce(shell.isBack(name));
        }}
        aria-label={shell.keepIt(name)}
      >
        {shell.keep}
      </Button>
    </div>
  );
};

// What few people need, folded away.
export const More = ({ label, startsOpen = false, children }) => {
  const { shell } = useTexts();
  const [isOpen] = useState(startsOpen); // only how it starts. Then it is as somebody leaves it
  return (
    <details open={isOpen} className="group">
      <summary className="flex min-h-[44px] w-fit cursor-pointer items-center gap-2 rounded-lg font-semibold text-soft hover:text-ink">
        {label ?? shell.more}
        <ChevronDown size={18} aria-hidden className="transition group-open:rotate-180" />
      </summary>
      <div className="grid grid-cols-1 gap-4 pt-2">{children}</div>
    </details>
  );
};
