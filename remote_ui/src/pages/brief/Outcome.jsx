/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { isSame } from '../../settings/merge';
import { BUTTON_CLASS, QUIET_BUTTON_CLASS } from '../../ui/styles';
import { problemOf } from './briefApi';
import { MirrorCard } from './MirrorCard';
import { momentText } from './texts';

const isNow = (at) => Math.abs(new Date(at) - Date.now()) < 5 * 60000;

// What was just done, what it changes on the mirror, and the way back.
//   outcome  { text, at?, before?, after?, undo }
export const Outcome = ({ outcome: { text, at, before, after, undo }, accent, onUndone, onDone }) => {
  const [undoing, setUndoing] = useState(false);
  const [problem, setProblem] = useState('');
  const box = useRef(null);

  useEffect(() => { box.current.focus(); }, []);

  // This box goes away, so the keyboard goes on with the part of the page that it stood in.
  const leave = (next) => {
    box.current.closest('section')?.focus();
    next();
  };
  const takeBack = async () => {
    setUndoing(true);
    setProblem('');
    try {
      await undo();
      leave(onUndone);
    } catch (error) {
      setProblem(problemOf(error));
      setUndoing(false);
    }
  };

  return (
    <div ref={box} tabIndex={-1} role="group" aria-label="Saved" className="space-y-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 outline-none">
      <p className="flex items-start gap-2 text-sm text-emerald-100">
        <Check size={18} aria-hidden className="mt-0.5 shrink-0" />
        <span><span className="font-semibold">Saved.</span> {text}</span>
      </p>
      {after && isSame(before, after) && (
        <p className="text-sm text-slate-300">The card stays the same for now.</p>
      )}
      {after && !isSame(before, after) && (
        <div className="grid gap-3 md:grid-cols-2">
          {[['Before', before], ['After', after]].map(([label, card]) => (
            <div key={label}>
              <div className="mb-1 text-xs font-semibold text-slate-300">{label}, {isNow(at) ? 'right now' : momentText(at)}</div>
              <MirrorCard card={card} accent={accent} isSmall />
            </div>
          ))}
        </div>
      )}
      {problem && <p role="alert" className="text-sm text-amber-300">Not undone. {problem}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={takeBack} disabled={undoing} className={BUTTON_CLASS}>{undoing ? 'Undoing…' : 'Undo'}</button>
        <button type="button" onClick={() => leave(onDone)} disabled={undoing} className={QUIET_BUTTON_CLASS}>Done</button>
      </div>
    </div>
  );
};
