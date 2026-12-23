/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useCallback, useEffect, useState } from 'react';
import { FIELD_CLASS, QUIET_BUTTON_CLASS, chipClass } from '../../ui/styles';
import { fetchCard } from './briefApi';
import { MirrorCard } from './MirrorCard';
import { Outcome } from './Outcome';
import { ActionProblem, Panel, Problem } from '../../ui/Panel';
import { eventOfLine, isHitBy } from './rules';
import { HIDDEN_BY_RULE, evidenceText, isOver, momentText, whyText } from './texts';
import { useLoaded } from '../../ui/useLoaded';
import { useRun } from '../../ui/useRun';

const MINUTE = 60000;
const LANGUAGES = [['de', 'Deutsch'], ['en', 'English']];

const nextTime = (hour) => {
  const time = new Date();
  time.setHours(hour, 0, 0, 0);
  if (time <= Date.now()) time.setDate(time.getDate() + 1);
  return time;
};
const LOOKS = [
  { id: 'now', label: 'Now', at: () => null },
  { id: 'evening', label: 'Evening', at: () => nextTime(19) },
  { id: 'morning', label: 'Morning', at: () => nextTime(7) },
];

// The value of a field for date and time, in the time of this browser.
const fieldTime = (date) => new Date(date - date.getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);

const LineReasons = ({ line, evidence, event, onWrong }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <div className="-ml-3 flex flex-wrap">
        <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className={QUIET_BUTTON_CLASS} aria-label={`Why is this here? ${line.main}`}>Why is this here?</button>
        {event && (
          <button type="button" onClick={onWrong} className={QUIET_BUTTON_CLASS} aria-label={`This is wrong: ${line.main}`}>This is wrong</button>
        )}
      </div>
      {isOpen && (
        <ul className="mb-2 space-y-1 border-l-2 border-slate-700 pl-3 text-sm text-slate-300">
          {evidence.map((item, index) => <li key={index}>{evidenceText(item)}</li>)}
        </ul>
      )}
    </>
  );
};

// The card as the mirror shows it, now or at another moment, with the reasons for what is on it and what is not.
//   onWrong  (what the sheet is about) -> void
export const BriefView = ({ revision, events, rules, family, defaultLocale, answers, onWrong }) => {
  const [look, setLook] = useState({ id: 'now', at: null });
  const [locale, setLocale] = useState(defaultLocale);
  const [minute, setMinute] = useState(0);
  const { busy, problem: actionProblem, outcome, run, close } = useRun();
  const { data, problem, loading, reload } = useLoaded(
    useCallback(async () => ({ ...await fetchCard({ at: look.at, locale }), at: look.at }), [look.at, locale]),
    `${revision} ${minute}`,
  );

  useEffect(() => {
    if (look.at) return undefined;
    const timer = setInterval(() => setMinute((count) => count + 1), MINUTE);
    return () => clearInterval(timer);
  }, [look.at]);

  // What is still to come is what somebody looks for.
  const left = data ? [...data.left].sort((a, b) => isOver(a) - isOver(b)) : [];
  const evidenceOf = (key) => data.lines.find((line) => line.key === key)?.evidence || [];
  const hidingRule = (event) => rules.find((rule) => rule.enabled && rule.hide && isHitBy(rule.match, event));

  return (
    <Panel id="brief-card" title="On the mirror" help="The card as the mirror shows it. Look at another time to see what it will say then.">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div role="group" aria-label="Time" className="flex flex-wrap items-center gap-2">
          {LOOKS.map(({ id, label, at }) => (
            <button key={id} type="button" aria-pressed={look.id === id} onClick={() => setLook({ id, at: at() })} className={chipClass(look.id === id)}>{label}</button>
          ))}
          <button type="button" aria-pressed={look.id === 'other'} onClick={() => setLook({ id: 'other', at: look.at ?? new Date() })} className={chipClass(look.id === 'other')}>Other time</button>
          {look.id === 'other' && (
            <input
              type="datetime-local"
              aria-label="Date and time"
              value={fieldTime(look.at)}
              onChange={(event) => event.target.value && setLook({ id: 'other', at: new Date(event.target.value) })}
              className={`min-h-[44px] !w-auto ${FIELD_CLASS}`}
            />
          )}
        </div>
        <div role="group" aria-label="Language" className="flex gap-2">
          {LANGUAGES.map(([id, label]) => (
            <button key={id} type="button" lang={id} aria-pressed={locale === id} onClick={() => setLocale(id)} className={chipClass(locale === id)}>{label}</button>
          ))}
        </div>
      </div>

      {problem && <Problem text={problem} onRetry={reload} />}
      {!data && loading && <p className="text-sm text-slate-400">Drawing the card…</p>}
      {data && (
        <div aria-busy={loading} className={`space-y-2 transition-opacity ${problem ? 'opacity-50' : ''}`}>
          <MirrorCard
            card={data.card}
            accent={family.accent}
            below={(line) => {
              const event = eventOfLine(events, line);
              return <LineReasons line={line} evidence={evidenceOf(line.key)} event={event} onWrong={() => onWrong({ kind: 'wrong', event, shown: line.main })} />;
            }}
          />
          <p className="text-xs text-slate-400">
            {data.at ? `${momentText(data.at)}. Delays and traffic are only known shortly before.` : 'This is what the mirror shows now.'}
          </p>
        </div>
      )}

      {outcome && <Outcome outcome={outcome} accent={family.accent} onUndone={close} onDone={close} />}
      {actionProblem && <ActionProblem text={`That is not saved. ${actionProblem}`} />}
      {left.length > 0 && (
        <details className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <summary className="cursor-pointer rounded text-sm font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-[#ff8bbf]">
            What has no line on the card, and why ({left.length})
          </summary>
          <ul className="mt-3 divide-y divide-slate-800">
            {left.map(({ entryId, title, start, why }, index) => {
              const event = events.find(({ id }) => id === entryId);
              const rule = event && why === HIDDEN_BY_RULE && hidingRule(event);
              return (
                <li key={`${entryId} ${index}`} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="min-w-0 text-sm">
                    <span className="font-medium text-white">{title || 'No title'}</span> <span className="text-slate-400">{momentText(start)}</span>
                    <div className="text-slate-300">{whyText(why)}</div>
                  </div>
                  <div className="-ml-3 flex shrink-0 sm:ml-0">
                    {rule && (
                      <button type="button" disabled={busy !== ''} onClick={() => run(rule.id, () => answers.remove(rule))} className={QUIET_BUTTON_CLASS} aria-label={`Show it again: ${title}`}>
                        {busy === rule.id ? 'Saving…' : 'Show it again'}
                      </button>
                    )}
                    {event?.title && !rule && (
                      <button type="button" onClick={() => onWrong({ kind: 'wrong', event })} className={QUIET_BUTTON_CLASS} aria-label={`This is wrong: ${title}`}>This is wrong</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </Panel>
  );
};
