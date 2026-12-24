import { useEffect, useRef, useState } from 'react';
import { api } from '../../app/api.js';
import { checkMirror, expectRestart, mirror } from '../../app/mirror.js';
import { problemOf } from '../../app/problem.js';
import { useSetting } from '../../settings/index.js';
import { useStore } from '../../settings/createStore.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { SelectField, SwitchField, TextField } from '../../ui/fields.jsx';
import { Line, LineField, Lines } from './Line.jsx';

//   needs  what the device has to be able to do for it, of GET /api/system/capabilities
const COMMANDS = {
  picture: { path: '/system/restart-display', needs: 'canRestartDisplay' },
  mirror: { path: '/system/reboot', needs: 'canReboot' },
  off: { path: '/system/shutdown', needs: 'canReboot' },
};

const EVERY_MS = 5000;
const PICTURE_TAKES_AT_MOST = 3 * 60_000; // one that hangs is only ended after a minute and a half
const lastSeen = () => mirror.get().answer?.mirror?.lastSeenAt;
const pause = (time) => new Promise((resolve) => { setTimeout(resolve, time); });

// The picture asks for its card every minute. When it asks again after the restart, it is back.
//   isWanted  () -> whether somebody still waits for it
// -> 'done', or 'late' when it does not come
const waitForPicture = async (isWanted) => {
  await checkMirror();
  const before = lastSeen();
  const end = Date.now() + PICTURE_TAKES_AT_MOST;
  while (isWanted() && Date.now() < end) {
    await pause(EVERY_MS);
    await checkMirror();
    if (lastSeen() !== before) return 'done';
  }
  return 'late';
};

// A mirror that goes down can take its answer with it.
const send = async (path) => {
  const wasThere = mirror.get().status !== 'silent';
  try {
    await api.post(path);
  } catch (error) {
    if (!error.isSilent || !wasThere) throw error;
  }
};

// Asks once, and then says how it goes.
//   what  'picture', 'mirror' or 'off'
export const CommandSheet = ({ what, onClose }) => {
  const { system: { power }, shell } = useTexts();
  const texts = power[what];
  const [step, setStep] = useState('asking'); // 'asking', 'sending', 'running', 'done', 'late'
  const [problem, setProblem] = useState('');
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => { isOpen.current = false; };
  }, []);

  const go = (next) => {
    setStep(next);
    announce(texts[next]);
  };
  // The page knows when the mirror is back, and when it has been away for too long.
  const { status } = useStore(mirror);
  useEffect(() => {
    if (what !== 'mirror' || !['running', 'late'].includes(step)) return;
    if (status === 'answers') go('done');
    else if (status === 'silent') go('late');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const start = async () => {
    setStep('sending');
    setProblem('');
    try {
      await (what === 'picture' ? api.post(COMMANDS.picture.path) : send(COMMANDS[what].path));
    } catch (error) {
      setStep('asking');
      setProblem(problemOf(error, power.codes));
      return;
    }
    if (what === 'mirror') {
      expectRestart();
      go('running');
    } else if (what === 'off') {
      go('done');
    } else {
      go('running');
      const end = await waitForPicture(() => isOpen.current);
      if (isOpen.current) go(end);
    }
  };

  const isAsking = step === 'asking' || step === 'sending';
  return (
    <Sheet
      title={isAsking ? texts.ask : texts.title}
      isBusy={step === 'sending'}
      onClose={onClose}
      footer={isAsking
        ? <><Button kind="quiet" isWaiting={step === 'sending'} onClick={onClose}>{shell.cancel}</Button><Button kind="main" isWaiting={step === 'sending'} onClick={start}>{texts.button}</Button></>
        : <Button kind="main" onClick={onClose}>{shell.close}</Button>}
    >
      {isAsking && <p>{texts.text}</p>}
      {step === 'running' && <Notice title={texts.running}>{texts.help}</Notice>}
      {step === 'done' && <Notice tone="green">{texts.done}</Notice>}
      {step === 'late' && <Notice tone="amber">{texts.late}</Notice>}
      {problem && <ActionProblem text={problem} />}
    </Sheet>
  );
};

export const Power = ({ device }) => {
  const { system: { power: texts } } = useTexts();
  const { value: isOffInTheEvening } = useSetting('/system/power/autoShutdownEnabled');
  const { isChanged } = useSetting('/system/power/autoShutdownTime');
  const [asked, setAsked] = useState('');
  const lineOf = (what) => device?.[COMMANDS[what].needs] && (
    <Line title={texts[what].title} help={texts[what].help}>
      <Button aria-label={texts[what].title} onClick={() => setAsked(what)}>{texts[what].button}</Button>
    </Line>
  );
  return (
    <Card title={texts.title}>
      <Lines>
        <LineField><SelectField path="/system/rotation" /></LineField>
        {lineOf('picture')}
        {lineOf('mirror')}
        <SwitchField path="/system/power/autoShutdownEnabled" help={texts.eveningHelp} />
        {(isOffInTheEvening || isChanged) && <LineField><TextField path="/system/power/autoShutdownTime" type="time" /></LineField>}
        {lineOf('off')}
      </Lines>
      {asked && <CommandSheet what={asked} onClose={() => setAsked('')} />}
    </Card>
  );
};
