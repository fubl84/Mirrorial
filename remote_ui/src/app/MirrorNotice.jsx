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
import { UPDATES, newsOf, updates } from './updates.js';
import { UpdateNotice } from './UpdateNotice.jsx';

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
// does not answer, it answers but its picture stands still, or it was restarted on purpose. A dark monitor is no problem. An
// update that is on its way comes first, because then the mirror is away for a good reason. Its card says the same itself.
export const MirrorNotice = () => {
  const { shell, format } = useTexts();
  const { status, since, isPictureStill } = useStore(mirror);
  const { changes, save } = useSettings();
  const { page, address } = useStore(route);
  const news = newsOf(useStore(updates));
  const updateNotice = news && address !== UPDATES ? <UpdateNotice /> : null;
  const { isOut } = useStore(access);
  if (isOut) return <Notice tone="amber" title={shell.login.isOut} action={<Button onClick={() => { access.set({ isOut: false }); checkMirror(); }}>{shell.login.now}</Button>}>{shell.login.isOutText}</Notice>;
  if (news?.is === 'running') return updateNotice;
  if (status === 'restarting') return <Notice tone="plain" icon={RotateCw} title={shell.restarting.title}>{shell.restarting.text}</Notice>;
  if (status === 'silent') {
    const text = (!changes.length && shell.silent.nothing) || (save.step === 'unreached' ? shell.silent.savesItself : shell.silent.canSaveLater);
    return <Notice tone="amber" icon={WifiOff} title={shell.silent.title(format.clock(since))}>{text}</Notice>;
  }
  // Home has a place of its own for it, "Needs a look".
  return isPictureStill && page !== 'home' ? <StandsStill /> : updateNotice;
};
