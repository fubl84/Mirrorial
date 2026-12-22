import { useEffect, useId, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { BUTTON_CLASS } from '../styles';

// One part of the page. With `summary` it is folded, and the summary says how things are without opening it.
export const Panel = ({ id, title, help, summary, startsOpen, children }) => {
  const titleId = useId();
  const heading = <h3 id={titleId} className="text-lg font-semibold text-white">{title}</h3>;
  const box = 'rounded-[28px] border border-slate-800 bg-slate-900/50 p-4 outline-none sm:p-6';
  if (summary) {
    return (
      <details id={id} open={startsOpen} className={`group ${box}`}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[#ff8bbf] [&::-webkit-details-marker]:hidden">
          <span>
            {heading}
            <span className="mt-1 block text-sm text-slate-400">{summary}</span>
          </span>
          <ChevronDown size={20} aria-hidden className="shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <div className="mt-5 space-y-5">
          {help && <p className="text-sm text-slate-400">{help}</p>}
          {children}
        </div>
      </details>
    );
  }
  return (
    <section id={id} tabIndex={-1} aria-labelledby={titleId} className={`space-y-5 ${box}`}>
      <div>
        {heading}
        {help && <p className="mt-1 max-w-3xl text-sm text-slate-400">{help}</p>}
      </div>
      {children}
    </section>
  );
};

const PROBLEM_CLASS = 'rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100';

// Something that was pressed did not work. The button may be far below, so this comes into view.
export const ActionProblem = ({ text }) => {
  const box = useRef(null);
  useEffect(() => { box.current.scrollIntoView({ block: 'nearest' }); }, []);
  return <p ref={box} role="alert" className={`scroll-my-4 ${PROBLEM_CLASS}`}>{text}</p>;
};

// Something could not be loaded.
export const Problem = ({ text, onRetry }) => (
  <div role="alert" className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${PROBLEM_CLASS}`}>
    <span>{text}</span>
    <button type="button" onClick={onRetry} className={`shrink-0 ${BUTTON_CLASS}`}>Try again</button>
  </div>
);
