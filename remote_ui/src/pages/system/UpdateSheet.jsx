import { useEffect, useState } from 'react';
import { Clock, Plug, Settings2 } from 'lucide-react';
import { problemOf } from '../../app/problem.js';
import { goTo } from '../../app/route.js';
import { UPDATES, forgetUpdate, newsOf, startUpdate, updates, wordsOf } from '../../app/updates.js';
import { useStore } from '../../settings/createStore.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { UpdateSteps } from './UpdateSteps.jsx';

const POINTS = [Clock, Settings2, Plug]; // of what takes how long, of the settings, and of the plug

const Asking = ({ kind, version, onClose }) => {
  const { system: { updates: { sheet } }, shell } = useTexts();
  const { ask, button } = sheet[kind];
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const start = async () => {
    setIsBusy(true);
    setProblem('');
    // The page loads itself anew at the end, and then it opens where the card is.
    goTo(UPDATES);
    try {
      await startUpdate(kind, version);
    } catch (error) {
      setIsBusy(false);
      setProblem(problemOf(error, shell.update.codes));
    }
  };
  return (
    <Sheet
      title={ask(version)}
      isBusy={isBusy}
      onClose={onClose}
      footer={<><Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button><Button kind="main" isWaiting={isBusy} onClick={start}>{button}</Button></>}
    >
      <ul className="grid gap-2">
        {POINTS.map((Icon, index) => <li key={index} className="flex gap-2.5"><Icon size={20} aria-hidden className="mt-0.5 shrink-0 text-soft" /><span className="min-w-0">{sheet.points[index]}</span></li>)}
      </ul>
      {problem && <ActionProblem text={problem} />}
    </Sheet>
  );
};

// Asks once, and then says how it goes. What it shows comes from the mirror and not from the press of the button, so it is also
// right when the answer got lost, or when another device was faster.
//   kind  'update' to `version`, or 'back' to it
export const UpdateSheet = ({ kind, version, onClose }) => {
  const { shell } = useTexts();
  const { answer, ...state } = useStore(updates);
  const job = answer?.job;
  const [before] = useState(job?.startedAt);
  const news = newsOf({ answer, ...state }) ?? { is: job?.phase, job, version: answer?.version };
  const isOld = news.is === 'old';
  // The page loads itself anew, and not while a sheet is open.
  useEffect(() => { if (isOld) onClose(); }, [isOld, onClose]);
  if (!job || job.startedAt === before) return <Asking {...{ kind, version, onClose }} />;
  const isGoing = news.is === 'running';
  const close = () => {
    if (!isGoing) forgetUpdate();
    onClose();
  };
  const { title, text } = wordsOf(news, shell.update);
  return (
    <Sheet key="going" title={title} onClose={close} footer={<Button kind="main" onClick={close}>{shell.close}</Button>}>
      {isGoing ? <UpdateSteps /> : <Notice tone={news.is === 'done' ? 'green' : 'amber'}>{text}</Notice>}
    </Sheet>
  );
};
