import { useState } from 'react';
import { MonitorX, RotateCw, WifiOff } from 'lucide-react';
import { useStore } from '../settings/createStore.js';
import { useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Notice } from '../ui/Notice.jsx';
import { useRun } from '../ui/useRun.js';
import { access } from './access.js';
import { api } from './api.js';
import { checkMirror, mirror } from './mirror.js';
import { route } from './route.js';

// The picture on the wall stands still, although the mirror answers.
const StandsStill = () => {
  const { shell } = useTexts();
  const { run, busy, problem } = useRun();
  const [isDone, setIsDone] = useState(false);
  const restart = () => run('restart', async () => {
    await api.post('/system/restart-display');
    setIsDone(true);
  });
  return (
    <Notice
      tone="amber"
      icon={MonitorX}
      title={shell.still.title}
      action={!isDone && <Button isWaiting={Boolean(busy)} onClick={restart}>{shell.still.restart}</Button>}
    >
      {problem || (isDone ? shell.still.isStarting : shell.still.text)}
    </Notice>
  );
};

// What is wrong with the mirror itself, on every page. Three cases look the same from a sofa, and need different things: it
// does not answer, it answers but its picture stands still, or it was restarted on purpose. A dark monitor is no problem.
export const MirrorNotice = () => {
  const { shell, format } = useTexts();
  const { status, since, isPictureStill } = useStore(mirror);
  const { changes, save } = useSettings();
  const { page } = useStore(route);
  const { isOut } = useStore(access);
  if (isOut) return <Notice tone="amber" title={shell.login.isOut} action={<Button onClick={() => { access.set({ isOut: false }); checkMirror(); }}>{shell.login.now}</Button>}>{shell.login.isOutText}</Notice>;
  if (status === 'restarting') return <Notice tone="plain" icon={RotateCw} title={shell.restarting.title}>{shell.restarting.text}</Notice>;
  if (status === 'silent') {
    const text = (!changes.length && shell.silent.nothing) || (save.step === 'unreached' ? shell.silent.savesItself : shell.silent.canSaveLater);
    return <Notice tone="amber" icon={WifiOff} title={shell.silent.title(format.clock(since))}>{text}</Notice>;
  }
  // Home has a place of its own for it, "Needs a look".
  return isPictureStill && page !== 'home' ? <StandsStill /> : null;
};
