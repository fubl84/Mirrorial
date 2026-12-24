import { useEffect, useId, useRef, useState } from 'react';
import { History, Undo2 } from 'lucide-react';
import { groupChanges } from '../settings/changes.js';
import { settings, useSettings } from '../settings/index.js';
import { changeText, changeTexts, inOneLine } from '../settings/words.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { useRun } from '../ui/useRun.js';
import { goToSetting, hrefOf } from './route.js';
import { useNames } from './useNames.js';

const SHOWN = 3;
const NAMED = 3; // things of one save

//   onDiscard  on a phone the bar for saving has no room for it when a value was refused
const Unsaved = ({ changes, names, draft, onLeave, onDiscard }) => {
  const texts = useTexts();
  return (
    <>
      <div className="mt-1 flex items-center justify-between gap-3">
        <h3 className="text-small text-soft">{texts.shell.last.unsaved}</h3>
        <Button kind="quiet" onClick={onDiscard}>{texts.shell.bar.discard}</Button>
      </div>
      <ul>
        {changes.map((change) => (
          <li key={`${change.key} ${change.kind}`}>
            <button
              type="button"
              onClick={() => {
                onLeave();
                goToSetting(change.path, draft);
              }}
              className="flex min-h-[44px] w-full items-center rounded-lg text-left font-semibold text-amber underline decoration-amber/40 underline-offset-4"
            >
              {changeText(change, names, texts)}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
};

// What made an earlier state. A backup file and going back can change everything at once.
const titleOf = ({ cause }, { shell: { last }, format }) => {
  const when = cause?.at ? format.when(cause.at) : '';
  if (cause?.kind === 'restore') return last.wentBack(when);
  return cause?.kind === 'backup' ? last.loaded(when) : '';
};
// One earlier save: when it was, and what it changed.
export const StateText = ({ state, names }) => {
  const texts = useTexts();
  const { shell } = texts;
  const all = changeTexts(groupChanges(state.changes), names, texts);
  const title = titleOf(state, texts);
  const words = inOneLine([...all.slice(0, NAMED), ...(all.length > NAMED ? [shell.bar.andMore(all.length - NAMED)] : [])]);
  return (
    <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <p className="text-small text-soft">{texts.format.when(state.at)}</p>
      <div>
        <p className="font-semibold leading-snug">{title || words || shell.last.first}</p>
        {state.cause?.kind === 'backup' && words && <p className="mt-0.5 text-small text-soft">{words}</p>}
      </div>
      {state.secrets?.length > 0 && <p className="mt-0.5 text-small text-soft">{shell.last.keysStay(texts.format.list(state.secrets.map((name) => texts.connections.secrets[name] ?? texts.connections.secrets.calendar)))}</p>}
    </div>
  );
};

const Saved = ({ history, names, canUndo }) => {
  const { shell } = useTexts();
  const [now, before] = history.states;
  if (!now) return <p className="text-soft">{shell.last.none}</p>;
  return (
    <ul className="divide-y divide-line">
      {history.states.slice(0, SHOWN).map((state) => (
        <li key={state.id} className="flex items-center gap-3 py-2.5">
          <StateText state={state} names={names} />
          {state === now && before && <Button icon={Undo2} isWaiting={!canUndo} onClick={() => settings.goBack(before.id, history.newest)}>{shell.undo}</Button>}
        </li>
      ))}
    </ul>
  );
};

// The button "Last changes" of every page: what is not saved yet, with a link to its field, and the last saves with Undo.
export const LastChanges = () => {
  const { shell } = useTexts();
  const { changes, draft, history, savedTimes } = useSettings();
  const names = useNames();
  const [isOpen, setIsOpen] = useState(false);
  const { run, problem } = useRun();
  const box = useRef(null);
  const button = useRef(null);
  const panelId = useId();

  const close = () => {
    setIsOpen(false);
    button.current.focus();
  };
  useEffect(() => { if (isOpen) run('load', settings.loadHistory); }, [isOpen, run, savedTimes]);
  useEffect(() => {
    if (!isOpen) return undefined;
    // A sheet is in front of the list and not beside it. When going back has failed, the list is still there to try it again.
    const leave = (event) => { if (!box.current?.contains(event.target) && !document.querySelector('dialog[open]')) setIsOpen(false); };
    const escape = (event) => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close(); };
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
      document.removeEventListener('keydown', escape);
    };
  }, [isOpen]);

  const discard = () => {
    settings.discard();
    close();
  };
  return (
    <div ref={box} className="shrink-0 md:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={shell.last.title}
        onClick={() => setIsOpen(!isOpen)}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border border-line text-label font-semibold text-soft hover:text-ink max-xl:border-transparent max-xl:text-ink xl:px-4"
      >
        <History size={18} aria-hidden />
        <span className="max-xl:hidden">{shell.last.title}</span>
      </button>
      {isOpen && (
        <section id={panelId} aria-label={shell.last.title} className="absolute inset-x-3.5 z-20 mt-1.5 max-h-[70dvh] overflow-y-auto rounded-card border border-control bg-sheet px-[18px] py-4 shadow-[0_24px_60px_#000] md:left-auto md:right-0 md:w-[430px]">
          <h2 className="font-bold">{shell.last.title}</h2>
          {changes.length > 0 && <Unsaved changes={changes} names={names} draft={draft} onLeave={() => setIsOpen(false)} onDiscard={discard} />}
          {changes.length > 0 && <h3 className="mt-3 text-small text-soft">{shell.last.saved}</h3>}
          {history && <Saved history={history} names={names} canUndo={!changes.length} />}
          {changes.length > 0 && history?.states.length > 1 && <p className="text-small text-soft">{shell.last.saveFirst}</p>}
          {problem && !history && <p className="text-amber">{problem}</p>}
          <a href={hrefOf('system/earlier')} onClick={() => setIsOpen(false)} className="mt-1 inline-flex min-h-[44px] items-center rounded-lg font-semibold text-pink">{shell.last.all}</a>
        </section>
      )}
    </div>
  );
};
