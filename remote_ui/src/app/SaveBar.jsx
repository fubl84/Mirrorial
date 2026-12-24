import { useEffect } from 'react';
import { Check, CircleCheck, CircleDot, Undo2, WifiOff, X } from 'lucide-react';
import { useStore } from '../settings/createStore.js';
import { settings, useSettings } from '../settings/index.js';
import { changeTexts, inOneLine } from '../settings/words.js';
import { useTexts } from '../texts/index.js';
import { announce } from '../ui/announce.js';
import { Button, IconButton } from '../ui/Button.jsx';
import { mirror } from './mirror.js';
import { problemOf } from './problem.js';
import { goToSetting } from './route.js';
import { useNames } from './useNames.js';
import { useRoom } from './useRoom.js';

const GOES_AFTER_MS = 10_000;
// A browser says of the last place that a finger touched that the mouse is over it, until the next touch.
const HAS_MOUSE = window.matchMedia('(hover: hover)');
const NAMED = 3; // things. All of them stand in "Last changes"

// What the bar says and offers. One look at a time, the first that fits.
const lookOf = ({ changes, save, errors, both }, isSilent, shell) => {
  const { bar } = shell;
  if (changes.length) {
    if (save.step === 'saving') return { title: shell.saving, isWaiting: true };
    if (isSilent || save.step === 'unreached') return { icon: WifiOff, title: bar.silent, again: true };
    if (save.step === 'refused' && errors.length) return { title: bar.refused(errors.length), error: errors[0] };
    if (save.step === 'failed') return { title: bar.failed, more: problemOf(save.error), again: true };
    return { title: bar.notSaved, more: both.length ? bar.changedThere : undefined };
  }
  if (save.step === 'saved') return { icon: CircleCheck, title: bar.saved, more: bar.shownSoon, isDone: true, undo: save.newest && { text: shell.undo, run: settings.undo } };
  if (save.step === 'restored') return { icon: CircleCheck, title: bar.restored, more: bar.shownSoon, isDone: true };
  if (save.step === 'discarded') return { icon: CircleCheck, title: bar.discarded, isDone: true, undo: { text: bar.bringBack, run: settings.takeBackDiscard } };
  return null;
};

const Bar = ({ look }) => {
  const texts = useTexts();
  const { shell } = texts;
  const { changes, draft, errors, save } = useSettings();
  const bar = useRoom('--bar');
  const all = changeTexts(changes, useNames(), texts);
  const what = inOneLine([...all.slice(0, NAMED), ...(all.length > NAMED ? [shell.bar.andMore(all.length - NAMED)] : [])]);

  // The first field that needs a look takes the focus, and a person who uses a screen reader hears how it ended.
  useEffect(() => {
    if (save.step === 'saving' || save.step === 'idle' || save.step === 'asking') return;
    announce([look.title, look.more].filter(Boolean).join(' '));
    if (save.step === 'refused' && errors.length) goToSetting(errors[0].path, draft);
    // The button that was pressed is gone. The keyboard goes on at the bar.
    else if (look.isDone && document.activeElement === document.body) bar.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save]);

  // What is done goes away by itself, but not while somebody is at it.
  const isDone = Boolean(look.isDone);
  useEffect(() => {
    if (!isDone) return undefined;
    let timer;
    const goLater = () => {
      timer = setTimeout(() => {
        if ((HAS_MOUSE.matches && bar.current?.matches(':hover')) || bar.current?.querySelector(':focus')) goLater();
        else settings.rest();
      }, GOES_AFTER_MS);
    };
    goLater();
    return () => clearTimeout(timer);
  }, [isDone, save, bar]);

  const { icon: Icon = CircleDot, title, more, isWaiting, again, error, undo } = look;
  return (
    <section
      ref={bar}
      tabIndex={-1}
      aria-label={shell.bar.label}
      data-over-page
      className={`fixed inset-x-2.5 bottom-[calc(var(--tabs,0px)+10px)] z-30 flex flex-wrap items-center justify-end gap-1 rounded-[17px] border bg-bar py-2 pl-3.5 pr-2 shadow-[0_18px_50px_rgba(0,0,0,0.55)] md:bottom-6 md:left-[calc(var(--menu)+var(--side))] md:right-[var(--side)] md:gap-3.5 md:rounded-card md:py-3 md:pl-5 md:pr-3 ${isDone ? 'border-green/50' : 'border-amber/50'}`}
    >
      <Icon size={21} aria-hidden className={`shrink-0 max-md:hidden ${isDone ? 'text-green' : 'text-amber'}`} />
      <p data-may-cut className="min-w-0 flex-1 basis-[7.5rem] leading-snug max-md:text-small md:line-clamp-3">
        <b className={`max-md:block ${isDone ? '' : 'max-md:text-amber'}`}>{title}</b>{' '}
        {more && <span className="text-soft">{more} </span>}
        {changes.length > 0 && !error && <span data-may-cut className="text-soft max-md:line-clamp-1 max-md:break-all">{what}</span>}
      </p>
      {error && <Button kind="quiet" onClick={() => goToSetting(error.path, draft)}>{shell.bar.show}</Button>}
      {changes.length > 0 && <Button kind="quiet" isWaiting={isWaiting} className={error || again ? 'max-md:hidden' : 'max-md:px-2.5'} onClick={settings.discard}>{shell.bar.discard}</Button>}
      {changes.length > 0 && (
        <Button kind="main" isWaiting={isWaiting} onClick={settings.save}>
          {!again && <Check size={18} aria-hidden className="max-md:hidden" />}
          {again ? shell.tryAgain : shell.save}
        </Button>
      )}
      {undo && <Button icon={Undo2} onClick={undo.run}>{undo.text}</Button>}
      {isDone && <IconButton icon={X} label={shell.close} onClick={settings.rest} className="max-md:-ml-1" />}
    </section>
  );
};

// The one place to save. It lies over every page as long as something is not saved, and names what that is.
export const SaveBar = () => {
  const { shell } = useTexts();
  const state = useSettings();
  const isSilent = useStore(mirror).status !== 'answers';
  const look = lookOf(state, isSilent, shell);
  return look && <Bar look={look} />;
};
