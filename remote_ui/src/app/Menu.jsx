import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { countThings } from '../settings/changes.js';
import { useStore } from '../settings/createStore.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Row, List } from '../ui/List.jsx';
import { IconTile } from '../ui/Lead.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { State } from '../ui/State.jsx';
import { attention } from './attention.js';
import { BEHIND_MORE, MENU } from './menu.js';
import { mirror } from './mirror.js';
import { hrefOf, route } from './route.js';
import { useRoom } from './useRoom.js';
import logo from './logo.png';

// The number at a menu item: amber for what is not saved there, and else grey for what waits there.
const useCounts = () => {
  const { changes } = useSettings();
  const waiting = useStore(attention);
  const { shell } = useTexts();
  return (ids) => {
    const unsaved = countThings(changes.filter(({ page }) => ids.includes(page)));
    const count = unsaved || ids.reduce((sum, id) => sum + (waiting[id] ?? 0), 0);
    if (!count) return null;
    return { count, isUnsaved: unsaved > 0, words: unsaved ? shell.unsaved(unsaved) : shell.waiting(count) };
  };
};

const Count = ({ count, isUnsaved, words, className }) => (
  <span className={`grid shrink-0 place-items-center rounded-full font-extrabold ${isUnsaved ? 'bg-amber text-onamber' : 'bg-raised text-ink'} ${className}`}>
    <span aria-hidden>{count}</span>
    <span className="sr-only">, {words}</span>
  </span>
);

// How the mirror is, in two lines.
export const MirrorState = () => {
  const { shell, format } = useTexts();
  const { status, since, answer, isPictureStill } = useStore(mirror);
  const lines = {
    answers: isPictureStill
      ? ['problem', shell.mirror.still, shell.mirror.stillMore]
      : ['works', shell.mirror.on, answer?.mirror?.lastSeenAt ? shell.mirror.seen(format.clock(answer.mirror.lastSeenAt)) : ''],
    silent: ['problem', shell.mirror.silent(format.clock(since)), shell.mirror.tries],
    restarting: ['off', shell.restarting.title, shell.mirror.tries],
  };
  const [is, title, more] = lines[status];
  return <div className="grid gap-1 text-small text-soft"><State is={is}>{title}</State>{more && <p>{more}</p>}</div>;
};

// Beside the page, on a tablet and a computer.
export const SideMenu = () => {
  const { shell } = useTexts();
  const { page } = useStore(route);
  const countAt = useCounts();
  return (
    <div className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line bg-side px-3.5 pb-[18px] pt-[26px] md:flex">
      <a href={hrefOf('home')} className="mb-4 flex min-h-[44px] items-center gap-[11px] rounded-lg px-2.5 text-title font-extrabold tracking-tight"><img src={logo} alt="" className="h-8 w-8 shrink-0 rounded-[9px]" /><span className="min-w-0 [overflow-wrap:anywhere]">Mirrorial</span></a>
      <nav aria-label={shell.menuLabel}>
        <ul className="grid gap-1">
          {MENU.map(({ id, icon: Icon }) => {
            const isHere = page === id;
            const count = countAt([id]);
            return (
              <li key={id}>
                <a href={hrefOf(id)} aria-current={isHere ? 'page' : undefined} className={`flex min-h-[48px] items-center gap-[11px] rounded-control px-3 font-semibold ${isHere ? 'bg-pink/10 text-ink' : 'text-soft hover:text-ink'}`}>
                  <Icon size={21} aria-hidden className={`shrink-0 ${isHere ? 'text-pink' : ''}`} />
                  <span className="min-w-0 flex-1 leading-tight">{shell.menu[id]}</span>
                  {count && <Count {...count} className="h-[1.9em] min-w-[1.9em] px-[0.5em] text-tiny" />}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-auto border-t border-line px-3 pt-3.5"><MirrorState /></div>
    </div>
  );
};

const TAB = 'relative grid min-h-[52px] w-full content-center justify-items-center gap-1 rounded-control text-[min(0.78rem,3.3vw)] font-semibold';

// At the lower edge of a phone, for the thumb.
export const BottomMenu = () => {
  const { shell } = useTexts();
  const { page } = useStore(route);
  const countAt = useCounts();
  const [isOpen, setIsOpen] = useState(false);
  const bar = useRoom('--tabs');
  const inside = (Icon, isHere, text, count) => (
    <>
      <Icon size={22} aria-hidden className={isHere ? 'text-pink' : ''} />
      <span className="leading-tight">{text}</span>
      {count && <Count {...count} className="absolute left-1/2 top-0 ml-1.5 h-[1.55em] min-w-[1.55em] px-[0.4em]" />}
    </>
  );
  const isMore = BEHIND_MORE.includes(page);
  return (
    <>
      <nav ref={bar} aria-label={shell.menuLabel} data-over-page className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-side px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden">
        <ul className="grid grid-cols-5">
          {MENU.filter(({ id }) => !BEHIND_MORE.includes(id)).map(({ id, icon }) => (
            <li key={id} className="min-w-0"><a href={hrefOf(id)} aria-current={page === id ? 'page' : undefined} className={`${TAB} ${page === id ? 'bg-pink/10 text-ink' : 'text-soft'}`}>{inside(icon, page === id, shell.menuShort[id], countAt([id]))}</a></li>
          ))}
          <li className="min-w-0"><button type="button" aria-haspopup="dialog" onClick={() => setIsOpen(true)} className={`${TAB} ${isMore ? 'bg-pink/10 text-ink' : 'text-soft'}`}>{inside(Ellipsis, isMore, shell.menuShort.more, countAt(BEHIND_MORE))}</button></li>
        </ul>
      </nav>
      {isOpen && (
        <Sheet title={shell.menuShort.more} onClose={() => setIsOpen(false)}>
          <div onClick={(event) => { if (event.target.closest('a')) setIsOpen(false); }}>
            <List>
              {MENU.filter(({ id }) => BEHIND_MORE.includes(id)).map(({ id, icon }) => {
                const count = countAt([id]);
                return <Row key={id} to={id} lead={<IconTile icon={icon} />} title={shell.menu[id]} end={count && <Count {...count} className="h-[1.9em] min-w-[1.9em] px-[0.5em] text-tiny" />} />;
              })}
            </List>
          </div>
          <MirrorState />
        </Sheet>
      )}
    </>
  );
};
