import { useEffect, useRef, useState } from 'react';
import { StateText } from '../../app/LastChanges.jsx';
import { useNames } from '../../app/useNames.js';
import { settings, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Problem } from '../../ui/Panel.jsx';
import { useRun } from '../../ui/useRun.js';
import { keepFocus } from './focus.js';

const CARD = 'earlier-states';
const SHOWN = 3;
// The time stands in front of the words where there is room.
const IN_COLUMNS = '[&>div]:basis-36 lg:[&>div]:grid lg:[&>div]:grid-cols-[8.5rem_minmax(0,1fr)] lg:[&>div]:gap-x-3 lg:[&>div>p:first-child]:pt-0.5 lg:[&>div>p:nth-child(3)]:col-start-2';

export const EarlierStates = () => {
  const { system: { earlier: texts }, shell, format } = useTexts();
  const { history, changes, savedTimes, back } = useSettings();
  const names = useNames();
  const { run, problem } = useRun();
  const [isAll, setIsAll] = useState(false);
  const isPressed = useRef(false);
  useEffect(() => { run('load', settings.loadHistory); }, [run, savedTimes]);
  useEffect(() => {
    if (isPressed.current) keepFocus(CARD);
    isPressed.current = false;
  }, [history]);

  const states = history?.states ?? [];
  const goBack = (id) => {
    isPressed.current = true;
    settings.goBack(id, history.newest);
  };
  const isWaiting = changes.length > 0 || back?.step === 'going';
  return (
    <Card id={CARD} title={texts.title} help={texts.help}>
      {problem && !history && <Problem text={problem} onRetry={() => run('load', settings.loadHistory)} />}
      {history && !states.length && <p className="text-soft">{shell.last.none}</p>}
      {changes.length > 0 && states.length > 1 && <p className="mb-1 text-small font-semibold text-amber">{texts.saveFirst}</p>}
      <ul aria-label={texts.title} className="divide-y divide-line">
        {(isAll ? states : states.slice(0, SHOWN)).map((state, index) => (
          <li key={state.id} className={`flex min-h-[64px] flex-wrap items-center justify-end gap-x-3 gap-y-2 py-2.5 ${IN_COLUMNS}`}>
            <StateText state={state} names={names} />
            {index === 0
              ? <span className="text-small font-semibold text-green">{texts.now}</span>
              : <Button isWaiting={isWaiting} aria-label={texts.goBackTo(format.when(state.at))} onClick={() => goBack(state.id)}>{texts.goBack}</Button>}
          </li>
        ))}
      </ul>
      {states.length > SHOWN && <Button kind="quiet" className="-ml-4 !text-pink" aria-expanded={isAll} onClick={() => setIsAll(!isAll)}>{isAll ? texts.fewer : texts.all(states.length)}</Button>}
    </Card>
  );
};
