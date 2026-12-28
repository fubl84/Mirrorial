import { useEffect, useRef } from 'react';
import { useStore } from '../settings/createStore.js';
import { settings, useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { Announce } from '../ui/Announce.jsx';
import { announce } from '../ui/announce.js';
import { Button } from '../ui/Button.jsx';
import { access } from './access.js';
import { watchAttention } from './attention.js';
import { ConflictSheet } from './ConflictSheet.jsx';
import { GoBackSheet } from './GoBackSheet.jsx';
import { AppGuard, PageGuard } from './Guard.jsx';
import { LoginPage, LoginWhenNeeded, PinPage } from './Login.jsx';
import { BottomMenu, SideMenu } from './Menu.jsx';
import { checkMirror, mirror, watchMirror } from './mirror.js';
import { PAGES } from './pages.js';
import { problemOf } from './problem.js';
import { route } from './route.js';
import { SaveBar } from './SaveBar.jsx';
import { newsOf, renewPage, updates, watchUpdates, wordsOf } from './updates.js';

// Until the settings are here.
const Start = ({ problem }) => {
  const { shell } = useTexts();
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      {problem
        ? <div className="grid max-w-[460px] justify-items-center gap-4"><h1 className="text-heading font-bold">{shell.start.failed}</h1><p className="text-soft">{problemOf(problem)}</p><Button kind="main" onClick={settings.load}>{shell.tryAgain}</Button></div>
        : <p className="text-soft">{shell.start.loading}</p>}
    </main>
  );
};

// What goes on while somebody works on the page.
const useWatch = (isReady, hasChanges) => {
  const { shell } = useTexts();
  const { savedTimes, secrets } = useSettings();
  const { status } = useStore(mirror);
  const news = newsOf(useStore(updates));

  useEffect(() => {
    if (!isReady) return undefined;
    const ends = [watchMirror(settings.resume), watchAttention(), watchUpdates()];
    // Another device may have changed something while this one was not looked at.
    const look = () => { if (document.visibilityState === 'visible') settings.load({ isByItself: true }); };
    document.addEventListener('visibilitychange', look);
    return () => {
      ends.forEach((end) => end());
      document.removeEventListener('visibilitychange', look);
    };
  }, [isReady]);
  useEffect(() => {
    if (!hasChanges) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = ''; // for older versions of Chrome
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);
  // After a save, another key or a backup file the mirror is asked again how its services are doing, whatever page is open.
  const isFirst = useRef(true);
  useEffect(() => {
    if (!isReady) return;
    if (!isFirst.current) checkMirror();
    isFirst.current = false;
  }, [isReady, savedTimes, secrets]);
  const isOld = news?.is === 'old';
  useEffect(() => (isOld ? renewPage() : undefined), [isOld]);
  // Every page has a notice about it, and here is the voice of it.
  const newsWords = news && Object.values(wordsOf(news, shell.update, hasChanges)).join(' ');
  useEffect(() => { if (newsWords) announce(newsWords); }, [newsWords]);
  // After a save the bar says it.
  useEffect(() => { if (status === 'silent' && settings.get().save.step !== 'unreached') announce(shell.problems.silent); }, [status, shell]);
};

const Everything = () => {
  const { shell } = useTexts();
  const { step, problem, changes } = useSettings();
  const { isAsking, isOut, typed } = useStore(access);
  const { page, address } = useStore(route);
  useEffect(() => { settings.load(); }, []);
  useWatch(step === 'ready', changes.length > 0);

  if (typed) return <PinPage />;
  if (step !== 'ready') return isAsking || isOut ? <LoginPage /> : <Start problem={problem} />;
  const Page = PAGES[page];
  return (
    <div className="[--menu:min(14.75rem,32vw)] [--side:28px] md:grid md:grid-cols-[var(--menu)_minmax(0,1fr)] lg:[--menu:min(17.25rem,30vw)] lg:[--side:40px]">
      <button type="button" onClick={() => document.querySelector('h1').focus()} className="fixed left-3 top-3 z-40 min-h-[44px] -translate-y-24 rounded-control bg-pink px-4 font-semibold text-onpink focus:translate-y-0">{shell.skip}</button>
      <SideMenu />
      <main className="mx-auto w-full max-w-[1360px] px-3.5 pb-[var(--below)] md:px-[var(--side)]"><PageGuard address={address}><Page /></PageGuard></main>
      <BottomMenu />
      <SaveBar />
      <LoginWhenNeeded />
      <ConflictSheet />
      <GoBackSheet />
      <Announce />
    </div>
  );
};

export const App = () => <AppGuard><Everything /></AppGuard>;
