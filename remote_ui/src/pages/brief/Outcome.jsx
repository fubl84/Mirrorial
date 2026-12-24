import { useEffect, useRef } from 'react';
import { CircleCheck, Undo2 } from 'lucide-react';
import { isSame } from '../../settings/merge.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { announce } from '../../ui/announce.js';
import { useRun } from '../../ui/useRun.js';
import { MirrorCard } from './MirrorCard.jsx';
import { useBrief } from './useBrief.js';

const isNow = (at) => Math.abs(new Date(at) - Date.now()) < 5 * 60000;

// What was just done, what it changes on the mirror, and the way back.
//   outcome  see useAnswers()
//   next     the text of the button that closes it, when something comes after it
//   onClose  () -> void. The box around it takes the focus, so it needs tabIndex={-1}
export const Outcome = ({ outcome: { rule, isDeleted, at, before, after, undo }, next, onClose }) => {
  const { brief: { outcome: t } } = useTexts();
  const { words } = useBrief();
  const { busy, problem, run } = useRun();
  const box = useRef(null);
  const title = isDeleted ? t.deleted : t.saved;

  useEffect(() => { box.current.focus(); }, []);
  const leave = () => {
    box.current.parentElement.focus();
    onClose();
  };
  const takeBack = () => run('undo', async () => {
    await undo();
    announce(t.undone);
    leave();
  });

  return (
    <div ref={box} tabIndex={-1} role="group" aria-label={title} className="grid grid-cols-1 gap-3 rounded-card border border-green/50 bg-green/5 p-4">
      <div className="flex items-start gap-2.5">
        <CircleCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-green" />
        <div className="min-w-0">
          <p className="font-bold">{title}</p>
          {rule && <p className="text-small text-soft">{words.effects(rule)}</p>}
        </div>
      </div>
      {after && isSame(before, after) && <p className="text-small text-soft">{t.same}</p>}
      {after && !isSame(before, after) && (
        <div className="grid grid-cols-1 gap-2 text-small">
          <p className="font-semibold">{isNow(at) ? t.now : words.moment(at)}</p>
          {[[t.before, before], [t.after, after]].map(([label, card]) => (
            <div key={label}>
              <p className="mb-1 text-soft">{label}</p>
              <MirrorCard card={card} isSmall />
            </div>
          ))}
        </div>
      )}
      {problem && <ActionProblem text={t.notUndone(problem)} />}
      <div className="flex flex-wrap gap-2">
        <Button icon={Undo2} isWaiting={busy !== ''} onClick={takeBack}>{busy ? t.undoing : t.undo}</Button>
        <Button kind="quiet" isWaiting={busy !== ''} onClick={leave}>{next ?? t.done}</Button>
      </div>
    </div>
  );
};
