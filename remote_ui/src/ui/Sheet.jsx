import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

// A dialog over the page: at the bottom of a phone, in the middle of a larger screen. The browser keeps the focus inside,
// closes it with Escape and gives the focus back.
//   isBusy  something is being saved: it stays open, so that nobody misses how that ended
export const Sheet = ({ title, isBusy = false, onClose, footer, children }) => {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  // Outside of the page, so that no spacing of the page moves it.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { if (isBusy) event.preventDefault(); }}
      onClose={() => { if (!dialog.current?.open) onClose(); }}
      className="m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-[28px] border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl shadow-black backdrop:bg-slate-950/80 sm:m-auto sm:max-w-2xl sm:rounded-[28px]"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 px-5 py-3 sm:px-6">
          <h2 id={titleId} className="text-lg font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} disabled={isBusy} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-300 outline-none transition hover:bg-slate-800 hover:text-white disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 px-5 py-3 sm:px-6">{footer}</div>}
      </div>
    </dialog>,
    document.body,
  );
};
