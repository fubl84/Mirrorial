import { Circle, CircleCheck, LoaderCircle } from 'lucide-react';
import { newsOf, stepsOf, updates, wordsOf } from '../../app/updates.js';
import { useStore } from '../../settings/createStore.js';
import { useTexts } from '../../texts/index.js';

const LOOKS = {
  done: { icon: CircleCheck, tone: 'text-green', text: 'font-semibold' },
  now: { icon: LoaderCircle, tone: 'text-pink motion-safe:animate-spin', text: 'font-bold' },
  later: { icon: Circle, tone: 'text-control', text: 'text-soft' },
};
const placeOf = (index, now) => (index < now && 'done') || (index === now ? 'now' : 'later');

const Share = ({ label, percent }) => (
  <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-2 h-2 overflow-hidden rounded-full bg-input">
    <div className="h-full rounded-full bg-pink" style={{ width: `${percent}%` }} />
  </div>
);

// How far a running update is. The card and the sheet both have it, so whoever closes the sheet loses nothing.
export const UpdateSteps = () => {
  const { system: { updates: texts }, shell } = useTexts();
  const news = newsOf(useStore(updates));
  if (news?.is !== 'running') return null;
  const { job, step: current, isLate } = news;
  const { title, text } = wordsOf(news, shell.update);
  const steps = stepsOf(job);
  const percent = current === 'loading' && typeof job.share === 'number' ? Math.round(job.share * 100) : null;
  return (
    <>
      <ol aria-label={title} className="grid gap-3">
        {steps.map((step, index) => {
          const place = placeOf(index, steps.indexOf(current));
          const { icon: Icon, tone, text: look } = LOOKS[place];
          return (
            <li key={step} aria-current={place === 'now' ? 'step' : undefined} className="grid grid-cols-[22px_minmax(0,1fr)] gap-x-3">
              <Icon size={22} aria-hidden className={tone} />
              <div className="min-w-0">
                <p className={`flex flex-wrap justify-between gap-x-3 leading-snug ${look}`}>
                  <span>{texts.steps[step]}{place === 'done' && <span className="sr-only">, {texts.isDone}</span>}</span>
                  {place === 'now' && percent !== null && <span>{texts.share(percent)}</span>}
                </p>
                {place === 'now' && percent !== null && <Share label={texts.steps[step]} percent={percent} />}
                {place === 'now' && <p className={`mt-1 text-small ${isLate ? 'text-amber' : 'text-soft'}`}>{text}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-small text-soft">{texts.sheet.mayClose}</p>
    </>
  );
};
