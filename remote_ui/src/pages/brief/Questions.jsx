/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useState } from 'react';
import { QUIET_BUTTON_CLASS, chipClass } from '../../ui/styles';
import { Outcome } from './Outcome';
import { ActionProblem, Panel, Problem } from '../../ui/Panel';
import { PlacePicker } from '../../ui/PlaceField';
import { answerWho, entryMatch, seriesMatch, wordsMatch, wordsOfTitle } from './rules';
import { nameOf, repeatText, whenText } from './texts';
import { useRun } from '../../ui/useRun';

const scopesOf = (event) => [
  ...(event.isRecurring ? [{ id: 'series', label: 'the whole series', match: seriesMatch(event) }] : []),
  { id: 'entry', label: 'only this one', match: entryMatch(event) },
  { id: 'words', label: `every entry with "${wordsOfTitle(event.title)}" in the title`, match: wordsMatch(wordsOfTitle(event.title)) },
];

const Question = ({ question, event, family, busy, onAnswer, onMore }) => {
  const [scope, setScope] = useState(question.match.scope);
  const [isAskingWhere, setIsAskingWhere] = useState(false);
  const scopes = scopesOf(event);
  const { match } = scopes.find(({ id }) => id === scope);
  const answer = (says) => onAnswer(question.id, match, says);
  const people = [...family.members].sort((a, b) => question.suggested.includes(b.id) - question.suggested.includes(a.id));
  const isTrip = question.kind === 'trip';
  const isBusy = busy !== '';

  return (
    <li className="space-y-4 rounded-2xl border border-[#ff9ab6]/40 bg-slate-950/70 p-4 sm:p-5">
      <div>
        <h4 className="text-sm font-semibold text-[#ffd7aa]">{isTrip ? 'Is this a trip away from home?' : 'Who is this about?'}</h4>
        <div className="mt-1 text-lg font-semibold text-white">{question.title}</div>
        <div className="mt-1 text-sm text-slate-400">
          {[whenText(event), question.calendar && `calendar ${question.calendar}`, repeatText(event)].filter(Boolean).join(' · ')}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {isTrip ? (
          <>
            <button type="button" disabled={isBusy} aria-expanded={isAskingWhere} onClick={() => setIsAskingWhere(true)} className={chipClass(isAskingWhere)}>Yes</button>
            <button type="button" disabled={isBusy} onClick={() => answer({ journey: false })} className={chipClass(false)}>No</button>
          </>
        ) : (
          <>
            {people.map((member) => (
              <button key={member.id} type="button" disabled={isBusy} onClick={() => answer(answerWho({ people: [member.id] }))} className={chipClass(false)}>
                {nameOf(member)}{question.suggested.includes(member.id) && <span className="ml-2 text-xs font-normal text-[#ffd7aa]">suggested</span>}
              </button>
            ))}
            <button type="button" disabled={isBusy} onClick={() => onMore(scope)} className={chipClass(false)}>Several…</button>
            <button type="button" disabled={isBusy} onClick={() => answer(answerWho({ nobody: true }))} className={chipClass(false)}>Nobody</button>
          </>
        )}
      </div>

      {isAskingWhere && (
        <PlacePicker
          label="Where does the trip go?"
          help="The town. The mirror then says who is away, and when they are back."
          value=""
          canSearch={family.canSearch}
          onPick={(hit) => answer({ journey: { to: hit.typed ?? hit.name, zone: hit.timezone ?? '' } })}
        />
      )}

      <label className="flex flex-col gap-1 text-sm text-slate-300 sm:flex-row sm:items-center sm:gap-3">
        <span className="shrink-0">The answer counts for</span>
        <select value={scope} onChange={(change) => setScope(change.target.value)} disabled={isBusy} className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white outline-none focus:ring-2 focus:ring-[#ff8bbf] sm:w-auto">
          {scopes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>

      <div className="-mx-3 flex flex-wrap items-center">
        <button type="button" disabled={isBusy} onClick={() => answer(answerWho({ hide: true }))} className={QUIET_BUTTON_CLASS}>Always hide</button>
        <button type="button" disabled={isBusy} onClick={() => answer({ skip: true })} className={QUIET_BUTTON_CLASS}>Don't ask again</button>
        <button type="button" disabled={isBusy} onClick={() => onMore(scope)} className={QUIET_BUTTON_CLASS}>More choices</button>
      </div>
      <p role="status" className="text-sm text-slate-300 empty:hidden">{busy === question.id ? 'Saving, and drawing the card again…' : ''}</p>
    </li>
  );
};

//   questions  from useLoaded()
//   onMore     (what the sheet is about) -> void
export const Questions = ({ questions: { data: questions, problem, loading, reload }, events, family, answers, onMore }) => {
  const { busy, problem: answerProblem, outcome, run, close } = useRun();
  // The entries come from another route and may be later than the question.
  const eventOf = ({ eventId, title, start, calendar, repeats, match }) => events.find(({ id }) => id === eventId)
    ?? { id: eventId, title, start: match.start ?? new Date(start).toISOString(), calendarSummary: calendar, isRecurring: repeats, recurringEventId: match.uid };

  return (
    <Panel
      id="brief-questions"
      title="Questions for you"
      help='The mirror asks only when an answer changes what it shows. "Nobody" is for something that takes nobody&apos;s time, like the cleaner. "Always hide" keeps it off the mirror.'
    >
      {outcome && <Outcome outcome={outcome} accent={family.accent} onUndone={close} onDone={close} />}
      {answerProblem && <ActionProblem text={`Your answer is not saved. ${answerProblem}`} />}
      {problem && <Problem text={problem} onRetry={reload} />}
      {!questions && loading && <p className="text-sm text-slate-400">Reading the calendars…</p>}
      {questions?.length === 0 && (
        <p className="text-sm text-slate-300">There is nothing to ask at the moment.</p>
      )}
      {questions?.length > 0 && (
        <ul className="grid gap-4 2xl:grid-cols-2">
          {questions.map((question) => {
            const event = eventOf(question);
            return (
              <Question
                key={question.id}
                question={question}
                event={event}
                family={family}
                busy={busy}
                onAnswer={(id, match, says) => run(id, () => answers.save(match, says))}
                onMore={(scope) => onMore({ kind: question.kind === 'trip' ? 'trip' : 'question', event, scope })}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
};
