import { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';

// One part of a page. With `summary` it is folded, and the summary says how things are without opening it.
export const Panel = ({ id, title, help, summary, startsOpen, children }) => {
  if (!summary) return <Card id={id} title={title} help={help}><div className="grid gap-5">{children}</div></Card>;
  return (
    <details id={id} open={startsOpen} className="group rounded-card border border-line bg-card p-4 md:px-[22px]">
      <summary className="flex cursor-pointer items-center justify-between gap-4 rounded-lg">
        <span>
          <h2 className="text-title font-bold leading-snug">{title}</h2>
          <span className="mt-0.5 block text-small text-soft">{summary}</span>
        </span>
        <ChevronDown size={20} aria-hidden className="shrink-0 text-soft transition group-open:rotate-180" />
      </summary>
      <div className="mt-5 grid gap-5">
        {help && <p className="text-small text-soft">{help}</p>}
        {children}
      </div>
    </details>
  );
};

const PROBLEM_CLASS = 'rounded-control border border-amber/50 bg-amber/10 p-4 text-small text-ink';

// Something that was pressed did not work. The button may be far below, so this comes into view.
export const ActionProblem = ({ text }) => {
  const box = useRef(null);
  useEffect(() => { box.current.scrollIntoView({ block: 'nearest' }); }, []);
  return <p ref={box} role="alert" className={`scroll-my-4 ${PROBLEM_CLASS}`}>{text}</p>;
};

// Something could not be loaded.
export const Problem = ({ text, onRetry }) => {
  const { shell } = useTexts();
  return (
    <div role="alert" className={`flex flex-wrap items-center justify-between gap-3 ${PROBLEM_CLASS}`}>
      <span className="min-w-0 flex-1 basis-56">{text}</span>
      <Button onClick={onRetry}>{shell.tryAgain}</Button>
    </div>
  );
};
