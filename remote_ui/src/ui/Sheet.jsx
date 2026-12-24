import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { Announce } from './Announce.jsx';
import { announce } from './announce.js';
import { Button, IconButton } from './Button.jsx';

// A dialog over the page: at the bottom of a phone, in the middle of a larger screen. It is for one action, and its button
// says which. The browser keeps the focus inside, closes it with Escape and gives the focus back.
//   isBusy     something is being saved: it stays open, so that nobody misses how that ended
//   isTouched  something was typed: closing asks first
//   footer     the buttons
export const Sheet = ({ title, isBusy = false, isTouched = false, onClose, footer, children }) => {
  const { shell } = useTexts();
  const dialog = useRef(null);
  const heading = useRef(null);
  const titleId = useId();
  const [isAsking, setIsAsking] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    const before = document.activeElement;
    element.showModal();
    // Else the browser takes the button that closes it.
    (element.querySelector('input, select, textarea') ?? heading.current).focus();
    return () => {
      element.close();
      // What had it can be gone. Then a sheet that is still open below this one gets it.
      const below = [...document.querySelectorAll('dialog[open] h2')].at(-1);
      (before?.isConnected ? before : below)?.focus();
    };
  }, []);

  // What had the focus can go away, for example a question after its answer.
  useEffect(() => { if (document.activeElement === document.body) heading.current.focus(); });

  const wantToClose = () => {
    if (isBusy) return;
    if (!isTouched) {
      onClose();
      return;
    }
    setIsAsking(true);
    announce(shell.throwAway);
  };

  // Outside of the page, so that no spacing of the page moves it.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target !== dialog.current) return; // it was for a sheet on top of this one
        event.preventDefault();
        wantToClose();
      }}
      // A browser closes it without asking when Escape is pressed twice.
      onClose={() => { if (dialog.current?.isConnected && !dialog.current.open) dialog.current.showModal(); }}
      onClick={(event) => { if (event.target === dialog.current && !isTouched) wantToClose(); }}
      className="m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-[24px] border border-control bg-sheet p-0 text-ink shadow-[0_30px_80px_#000] backdrop:bg-[rgba(3,4,9,0.72)] max-md:border-x-0 max-md:border-b-0 md:m-auto md:max-w-[520px] md:rounded-[22px]"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-start justify-between gap-4 px-[18px] pt-4 md:px-6 md:pt-5">
          <h2 ref={heading} id={titleId} tabIndex={-1} className="py-2 text-title font-bold leading-snug">{title}</h2>
          <IconButton icon={X} label={shell.close} onClick={wantToClose} isWaiting={isBusy} />
        </div>
        <div className="grid grid-cols-1 gap-4 overflow-y-auto overscroll-contain px-[18px] py-3 md:px-6">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-3 px-[18px] pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 max-md:[&>button]:flex-1 md:px-6">
          {isAsking
            ? (
              <>
                <p className="w-full font-semibold">{shell.throwAway}</p>
                <Button autoFocus kind="quiet" onClick={() => setIsAsking(false)}>{shell.keepTyping}</Button>
                <Button kind="danger" onClick={onClose}>{shell.throwAwayButton}</Button>
              </>
            )
            : footer}
        </div>
      </div>
      <Announce />
    </dialog>,
    document.body,
  );
};
