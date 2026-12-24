import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { Button, IconButton } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Avatar } from '../../ui/Lead.jsx';
import { ActionProblem, Problem } from '../../ui/Panel.jsx';
import { PlacePicker } from '../../ui/PlaceField.jsx';
import { chipClass } from '../../ui/styles.js';
import { useRun } from '../../ui/useRun.js';
import { Outcome } from './Outcome.jsx';
import { answerWho } from './rules.js';
import { useBrief } from './useBrief.js';

const Choice = ({ isBusy, onClick, children }) => (
  <button type="button" aria-disabled={isBusy || undefined} onClick={isBusy ? undefined : onClick} className={`${chipClass(false)} max-w-full [overflow-wrap:anywhere] aria-disabled:opacity-40`}>{children}</button>
);

//   onAnswer  (what the rule says) -> void
const Who = ({ question: { people, suggested, repeats }, child, about, isTaking, isBusy, onAnswer }) => {
  const { brief: { questions: t } } = useTexts();
  const { family: { members } } = useBrief();
  const first = (id) => (suggested.includes(id) ? 0 : 1);
  const placeOf = (id) => members.findIndex((member) => member.id === id);
  const nameOf = (id) => members[placeOf(id)].name;
  // Whoever takes a child is there together with it.
  const goesWith = (id) => (isTaking ? [...about, id] : [id]);
  return (
    <>
      {people.filter((id) => placeOf(id) >= 0).sort((a, b) => first(a) - first(b)).map((id) => (
        <Choice key={id} isBusy={isBusy} onClick={() => onAnswer(answerWho({ people: goesWith(id) }))}>
          <Avatar name={nameOf(id)} place={placeOf(id)} isSmall />
          <span className="min-w-0 [overflow-wrap:anywhere]">{nameOf(id)}</span>
          {suggested.includes(id) && <span className="text-tiny font-normal">{t.suggested}</span>}
        </Choice>
      ))}
      {/* Without `skip` the mirror would ask again who is with the child. */}
      {child
        ? <Choice isBusy={isBusy} onClick={() => onAnswer(answerWho({ people: [child], skip: true }))}>{t.alone(nameOf(child))}</Choice>
        : <Choice isBusy={isBusy} onClick={() => onAnswer(answerWho({ nobody: true }))}>{t.nobody}</Choice>}
      <Choice isBusy={isBusy} onClick={() => onAnswer({ skip: true })}>{repeats ? t.differs : t.dontAsk}</Choice>
    </>
  );
};

const Trip = ({ isBusy, onAnswer }) => {
  const { brief: { questions: t, sheet } } = useTexts();
  const { family: { canSearch } } = useBrief();
  const [isAskingWhere, setIsAskingWhere] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={isAskingWhere} onClick={() => setIsAskingWhere(!isAskingWhere)} className={chipClass(isAskingWhere)}>{t.yes}</button>
      <Choice isBusy={isBusy} onClick={() => onAnswer({ journey: false })}>{t.no}</Choice>
      <Choice isBusy={isBusy} onClick={() => onAnswer({ skip: true })}>{t.dontAsk}</Choice>
      {isAskingWhere && (
        <div className="w-full">
          <PlacePicker label={sheet.tripTo} help={sheet.tripHelp} value="" canSearch={canSearch} onPick={(hit) => onAnswer({ journey: { to: hit.typed ?? hit.name, zone: hit.timezone ?? '' } })} />
        </div>
      )}
    </>
  );
};

const Question = ({ question, isBusy, onAnswer }) => {
  const { brief: { questions: t }, format } = useTexts();
  const { events, words, openSheet } = useBrief();
  const { eventId, title, start, calendar, repeats, match, kind, about } = question;
  // The entries come from another route and may be later than the question.
  const event = events.find(({ id }) => id === eventId)
    ?? { id: eventId, title, start: match.start ?? new Date(start).toISOString(), calendarSummary: calendar, isRecurring: repeats, recurringEventId: match.uid };
  const { text, child, isTaking } = words.question(question, event, events);
  const answer = (says) => onAnswer(match, says);
  return (
    <>
      <h3 className="text-[1.0625rem] font-semibold leading-snug">{text}</h3>
      <p className="mt-1 text-small text-soft">{[!event.isAllDay && !/^\d{4}-\d{2}-\d{2}$/.test(event.start) && format.clock(event.start), calendar].filter(Boolean).join(', ')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {kind === 'trip' ? <Trip {...{ isBusy }} onAnswer={answer} /> : <Who {...{ question, child, about, isTaking, isBusy }} onAnswer={answer} />}
      </div>
      <Button kind="quiet" className="-ml-4 mt-1" isWaiting={isBusy} onClick={() => openSheet({ kind: kind === 'trip' ? 'trip' : 'who', event, question: question.id, about: isTaking ? about : [] })}>{t.more}</Button>
    </>
  );
};

// What only the family can know. One question at a time, and an answer counts at once.
export const Questions = () => {
  const { brief: { questions: t } } = useTexts();
  const { questions: { data, problem, loading, reload }, answers, setAnswered } = useBrief();
  const { busy, problem: answerProblem, outcome, run, close } = useRun();
  const [turn, setTurn] = useState(0);
  const place = data?.length ? turn % data.length : 0;
  const question = data?.[place];
  const save = (match, says) => run('save', async () => {
    const saved = await answers.save(match, says);
    setAnswered(question.id);
    return saved;
  });
  const count = question && (
    <div className="flex items-center gap-1 text-small text-soft">
      {t.count(place + 1, data.length)}
      {data.length > 1 && <IconButton icon={ChevronRight} label={t.next} isWaiting={busy !== ''} onClick={() => { close(); setTurn(place + 1); }} className="-mr-3" />}
    </div>
  );
  return (
    <Card title={t.title} action={count} className={question ? '!border-pink/50' : ''}>
      <div tabIndex={-1} className="grid grid-cols-1 gap-4">
        {outcome && <Outcome outcome={outcome} next={question && t.next} onClose={close} />}
        {answerProblem && <ActionProblem text={t.notSaved(answerProblem)} />}
        {problem && <Problem text={problem} onRetry={reload} />}
        {!data && loading && <p className="text-small text-soft">{t.reading}</p>}
        {data?.length === 0 && !outcome && <p className="text-small text-soft">{t.none}</p>}
        {question && <div><Question key={question.id} question={question} isBusy={busy !== ''} onAnswer={save} /></div>}
        <p role="status" className="text-small text-soft empty:hidden">{busy && t.saving}</p>
      </div>
    </Card>
  );
};
