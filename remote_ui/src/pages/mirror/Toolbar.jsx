import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Clock4, Ellipsis, LayoutTemplate, Palette, Plus, Redo2, Rows3, TreePine, Undo2 } from 'lucide-react';
import { hrefOf } from '../../app/route.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { celebrationsText } from './days.js';
import { designer, open, useSteps } from './actions.js';
import { SIDES } from './parts.js';
import { VERY_WIDE, WIDE, useMedia } from './useMedia.js';

const Sides = ({ now, className = '' }) => {
  const { side, texts } = now;
  return (
    <div role="group" aria-label={texts.sides.label} className={`flex rounded-control border border-control px-[3px] ${className}`}>
      {SIDES.map((each) => (
        <button key={each} type="button" aria-pressed={side === each} onClick={() => designer.set({ side: each, note: '' })} className="group flex min-h-[44px] flex-1 items-center rounded-control">
          <span className="flex min-h-[38px] flex-1 items-center justify-center rounded-[10px] px-3.5 text-label font-semibold text-soft group-aria-pressed:bg-raised group-aria-pressed:text-ink group-aria-pressed:shadow-[inset_0_0_0_1px_theme(colors.pink)]">{texts.sides[each]}</span>
        </button>
      ))}
    </div>
  );
};

const Entry = ({ icon, title, sub, to, onClick }) => {
  const Tag = to ? 'a' : 'button';
  return (
    <li>
      <Tag {...(to ? { href: hrefOf(to) } : { type: 'button' })} onClick={onClick} className="flex min-h-[64px] w-full items-center gap-3.5 rounded-lg py-2.5 text-left">
        <IconTile icon={icon} />
        <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{title}</span><span className="block text-small text-soft">{sub}</span></span>
        <ChevronRight size={20} aria-hidden className="shrink-0" />
      </Tag>
    </li>
  );
};

const Entries = ({ now, onLeave }) => {
  const { tree, gap, texts } = now;
  const { format } = useTexts();
  const show = (what) => () => {
    onLeave();
    open(what);
  };
  return (
    <ul className="divide-y divide-line">
      <Entry icon={LayoutTemplate} title={texts.readyMade.title} sub={texts.readyMade.sub} onClick={show('readyMade')} />
      <Entry icon={Rows3} title={texts.settings.gap} sub={texts.choices.gap[gap] ?? texts.gapNow(gap)} onClick={show('gap')} />
      <Entry icon={TreePine} title={texts.celebrations.title} sub={celebrationsText(tree.festive, texts.celebrations, format.locale)} to="mirror/celebrations" onClick={onLeave} />
      <Entry icon={Clock4} title={texts.times.title} sub={tree.scenes.enabled ? texts.times.line(tree.scenes.starts) : texts.times.none} to="mirror/times" onClick={onLeave} />
    </ul>
  );
};

//   hasSides  there is no room for them beside the other buttons
const Menu = ({ now, isWide, hasSides }) => {
  const { texts } = now;
  const [isOpen, setIsOpen] = useState(false);
  const box = useRef(null);
  const close = () => setIsOpen(false);

  useEffect(() => {
    if (!isOpen || !isWide) return undefined;
    const press = (event) => { if (!box.current.contains(event.target)) close(); };
    const key = (event) => {
      if (event.key !== 'Escape') return;
      close();
      box.current.querySelector('button').focus();
    };
    window.addEventListener('pointerdown', press);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', press);
      window.removeEventListener('keydown', key);
    };
  }, [isOpen, isWide]);

  const inside = <>{hasSides && <Sides now={now} className={isWide ? 'my-2.5' : ''} />}<Entries now={now} onLeave={close} /></>;
  return (
    <div ref={box} className="relative" onBlur={(event) => { if (isWide && event.relatedTarget && !box.current.contains(event.relatedTarget)) close(); }}>
      <Button icon={Ellipsis} aria-label={texts.menu} title={texts.menu} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="w-11 !px-0" />
      {isOpen && isWide && <div className="absolute right-0 top-full z-30 mt-1 w-[366px] rounded-card border border-control bg-sheet px-[18px] py-2 shadow-[0_30px_80px_#000]">{inside}</div>}
      {isOpen && !isWide && <Sheet title={texts.menu} onClose={close}>{inside}</Sheet>}
    </div>
  );
};

export const Toolbar = ({ now }) => {
  const { texts, shell, open: { what } } = now;
  const [isWide, isVeryWide] = [useMedia(WIDE), useMedia(VERY_WIDE)];
  const { canUndo, canRedo, undo, redo } = useSteps();
  const small = 'max-md:gap-1.5 max-md:px-2.5';
  const on = (each) => (what === each ? 'border-pink bg-pink/10' : '');
  return (
    <div className="flex flex-wrap items-center gap-1.5 md:gap-2.5">
      <Button icon={Undo2} aria-label={shell.undo} title={shell.undo} isWaiting={!canUndo} onClick={undo} className="w-11 !px-0" />
      <Button icon={Redo2} aria-label={texts.redo} title={texts.redo} isWaiting={!canRedo} onClick={redo} className="w-11 !px-0" />
      <Button icon={Plus} onClick={() => open('add')} className={`${small} ${on('add')}`}>{isWide ? texts.addPart : texts.addShort}</Button>
      <Button icon={Palette} onClick={() => open('look')} className={`${small} ${on('look')}`}>{texts.look}</Button>
      <span className="flex-1" />
      {isVeryWide && <Sides now={now} />}
      <Menu {...{ now, isWide, hasSides: !isVeryWide }} />
    </div>
  );
};
