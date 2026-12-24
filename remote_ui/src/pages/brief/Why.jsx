import { Fragment } from 'react';
import { goToSetting } from '../../app/route.js';
import { settings } from '../../settings/index.js';
import { pathTo } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { More } from '../../ui/List.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { useRun } from '../../ui/useRun.js';
import { Outcome } from './Outcome.jsx';
import { isHitBy, isOver } from './rules.js';
import { useBrief } from './useBrief.js';

const MOST = 6;

const Reasons = ({ title, children }) => (
  <li className="py-2.5">
    <p className="font-semibold">{title}</p>
    <div className="text-small text-soft">{children}</div>
  </li>
);

// What is not on the card, and what can be done about it.
const Left = ({ item: { entryId, title, start, why }, isBusy, onRemove }) => {
  const { brief: { card: t } } = useTexts();
  const { events, rules, words } = useBrief();
  const event = events.find(({ id }) => id === entryId);
  const rule = event && why === 'hidden by your rule' && rules.data?.find(({ enabled, hide, match }) => enabled && hide && isHitBy(match, event));
  const name = title || t.untitled;
  return (
    <li className="flex flex-wrap items-center gap-x-4 py-2.5">
      <div className="min-w-0 flex-1 basis-52">
        <p className="font-semibold">{name}</p>
        <p className="text-small text-soft">{`${words.moment(start)}. ${words.reason(why)}`}</p>
      </div>
      {rule && <Button aria-label={`${t.showAgain}: ${name}`} isWaiting={isBusy} onClick={() => onRemove(rule)}>{t.showAgain}</Button>}
      {event && why === 'its calendar is left out' && <Button to={`people/${event.calendarId}`} aria-label={`${t.openCalendar}: ${event.calendarSummary}`}>{t.openCalendar}</Button>}
    </li>
  );
};

// Why each line is on the card, and why the others are not.
//   card  the answer of GET /brief/explain
export const Why = ({ card: { card: { lines }, lines: basis, left } }) => {
  const { brief: { card: t } } = useTexts();
  const { words, answers } = useBrief();
  const { busy, problem, outcome, run, close } = useRun();
  // What is still to come is what somebody looks for.
  const sorted = [...left].sort((a, b) => isOver(a) - isOver(b));
  const listOf = (items) => (
    <ul className="divide-y divide-line">
      {items.map((item, place) => <Left key={`${item.entryId} ${place}`} item={item} isBusy={busy !== ''} onRemove={(rule) => run(rule.id, () => answers.remove(rule))} />)}
    </ul>
  );
  return (
    <div tabIndex={-1} className="grid grid-cols-1 gap-3">
      {outcome && <Outcome outcome={outcome} onClose={close} />}
      {problem && <ActionProblem text={problem} />}
      <ul className="divide-y divide-line">
        {lines.map(({ key, main }) => (
          <Reasons key={key} title={main}>
            {basis.find((line) => line.key === key)?.evidence.map((item, place) => (
              <Fragment key={place}>
                <p>{words.evidence(item)}</p>
                {item.what === 'unasked' && <Button aria-label={`${t.letLeave}: ${item.calendar}`} className="mb-1 mt-2" onClick={() => goToSetting(`/household/calendarRoles${pathTo(item.calendarId)}/mayLeave`, settings.get().draft)}>{t.letLeave}</Button>}
              </Fragment>
            ))}
          </Reasons>
        ))}
      </ul>
      <h3 className="mt-1 font-bold">{t.notThere}</h3>
      {left.length === 0 && <p className="text-small text-soft">{t.nothingLeft}</p>}
      {left.length > 0 && listOf(sorted.slice(0, MOST))}
      {left.length > MOST && <More label={t.others(left.length - MOST)}>{listOf(sorted.slice(MOST))}</More>}
    </div>
  );
};
