import { useMemo, useState } from 'react';
import { ChevronRight, CircleCheck, Pencil } from 'lucide-react';
import { api } from '../../app/api.js';
import { attention } from '../../app/attention.js';
import { mirror } from '../../app/mirror.js';
import { notes } from '../../app/notes.js';
import { goToSetting, hrefOf } from '../../app/route.js';
import { updates } from '../../app/updates.js';
import { uprightSize } from '../../mirror/bridge.js';
import LiveMirror from '../../mirror/LiveMirror.jsx';
import { OpenLink } from '../../modules/Beside.jsx';
import { iconOf } from '../../modules/index.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { Page } from '../../ui/Page.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { placesAt } from '../mirror/parts.js';
import { listCalendars } from '../people/calendarList.js';
import { CommandSheet } from '../system/Power.jsx';
import { keepFocus } from '../../ui/focus.js';
import { factOf } from './facts.js';
import { reasonsOf } from './reasons.js';
import { Write } from './Write.jsx';

const CARD = 'needs-a-look';
const EVERY = 5 * 60_000;
const askCalendars = () => api.get('/calendars', { isByItself: true });
const askCopies = () => api.get('/settings/old-copies', { isByItself: true });
const askCard = () => api.get('/display/context', { isByItself: true });

const HIDDEN = 'mirrorial.hiddenCopies';
const readHidden = () => {
  try { return JSON.parse(window.localStorage.getItem(HIDDEN)) ?? []; } catch { return []; }
};
// Names of damaged files and new versions that somebody has seen, and 'pin' for somebody who wants none. Every device says it once.
const useHidden = () => {
  const [hidden, setHidden] = useState(readHidden);
  const hide = (names) => {
    const next = [...hidden, ...names];
    setHidden(next);
    keepFocus(CARD);
    try { window.localStorage.setItem(HIDDEN, JSON.stringify(next)); } catch { /* it counts until the page is closed */ }
  };
  return [hidden, hide];
};

const Reason = ({ reason: { icon, isFriendly, title, text, button, to, setting, what, hides }, onHide, onCommand }) => {
  const { home: { look } } = useTexts();
  const { saved } = useSettings();
  const act = () => (setting ? goToSetting(setting, saved) : onCommand(what));
  return (
    <li className="grid grid-cols-[42px_minmax(0,1fr)] items-start gap-x-3.5 py-3 md:items-center">
      <IconTile icon={icon} tone={isFriendly ? 'text-pink' : 'text-amber'} />
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2.5">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="font-semibold leading-snug">{title}</h3>
          <p className="mt-0.5 text-small text-soft [overflow-wrap:anywhere]">{text}</p>
        </div>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
          {hides && <Button kind="quiet" onClick={() => onHide(hides)}>{look.damaged.hide}</Button>}
          <Button to={to} onClick={to ? undefined : act}>{button}</Button>
        </div>
      </div>
    </li>
  );
};

//   isAsking     an answer is still to come
//   isUncertain  the mirror could not answer one of the questions
const NeedsALook = ({ reasons, silent, isAsking, isUncertain, onHide }) => {
  const { home: { look }, format } = useTexts();
  const { status } = useStore(mirror);
  const [command, setCommand] = useState('');
  const nothing = (status !== 'answers' && look.unknown) || (isUncertain && look.uncertain) || (isAsking && look.asking) || (silent.length ? look.nothingToDo : look.none);
  const isFine = nothing === look.none || nothing === look.nothingToDo;
  return (
    <Card id={CARD} title={look.title}>
      {reasons.length > 0
        ? <ul aria-label={look.title} className="divide-y divide-line">{reasons.map((reason) => <Reason key={reason.id} reason={reason} onHide={onHide} onCommand={setCommand} />)}</ul>
        : <p className="flex items-center gap-2.5 py-1.5">{isFine && <CircleCheck size={22} aria-hidden className="shrink-0 text-green" />}{nothing}</p>}
      {silent.length > 0 && <p className="mt-2 text-small text-soft">{look.silent(format.list(silent))}</p>}
      {/* Not in the reason: when the picture is back, that is gone, and the sheet still has to say so. */}
      {command && <CommandSheet what={command} onClose={() => { setCommand(''); keepFocus(CARD); }} />}
    </Card>
  );
};

const Picture = ({ settings, reported, isWide }) => {
  const { home: { picture: texts }, mirror: { times }, format } = useTexts();
  const { status, since, isPictureStill } = useStore(mirror);
  const { width, height, now } = reported ?? {};
  const { scene, until } = now ?? {};
  // The mirror says how it is every 30 seconds, and the picture is only given what is new.
  const picture = useMemo(() => <LiveMirror settings={settings} now={scene ? { scene, until } : null} size={width ? { width, height } : null} />, [settings, scene, until, width, height]);
  const time = format.clock(since);
  const isOld = status !== 'answers';
  const title = (isOld && texts.titleOld) || (isPictureStill ? texts.titleStill : texts.title);
  const about = (isOld && texts.old(time)) || (isPictureStill ? texts.still : texts.live(time));
  return (
    <section aria-label={title} className={`flex min-w-0 flex-wrap items-center gap-x-6 gap-y-4 px-3 xl:block xl:px-0 ${isWide ? 'flex-col [&>*]:w-full' : ''}`}>
      <div data-may-cut className={`min-w-0 overflow-hidden rounded-[18px] border border-line bg-raised/60 p-1.5 xl:w-full xl:max-w-none xl:p-2 ${isWide ? '' : 'w-[42%] max-w-[300px]'}`}>
        <div className={`overflow-hidden rounded-xl ${isOld ? 'opacity-50 grayscale' : ''}`}>{picture}</div>
      </div>
      <div className={`flex min-w-0 flex-col items-start gap-3 xl:mt-3.5 xl:flex-row xl:flex-wrap xl:items-center xl:justify-between xl:px-2 ${isWide ? '' : 'flex-1 basis-32'}`}>
        <div className="min-w-0">
          <h2 className="text-title font-bold leading-snug xl:hidden">{title}</h2>
          <p className="mt-1 text-small text-soft xl:mt-0">{about}</p>
        </div>
        <Button icon={Pencil} to="mirror">{texts.change}</Button>
        {settings.scenes.enabled && <div className="min-w-0 xl:w-full"><OpenLink to="mirror/times">{times.title}</OpenLink><p className="-mt-2 text-small text-soft">{times.line(settings.scenes.starts)}</p></div>}
      </div>
    </section>
  );
};

const Parts = ({ tree, side, about }) => {
  const texts = useTexts();
  const { home: { parts: words }, modules } = texts;
  const parts = placesAt(tree, side).filter(({ id }) => tree.modules[id]);
  return (
    <Card title={words.title}>
      {!parts.length && <div className="grid justify-items-start gap-3"><p>{words.none}</p><Button to="mirror">{words.choose}</Button></div>}
      <ul aria-label={words.title} className="divide-y divide-line">
        {parts.map(({ id }) => {
          const { type } = tree.modules[id];
          return (
            <li key={id}>
              <a href={hrefOf(`mirror/${id}`)} className="flex min-h-[64px] items-center gap-3.5 rounded-lg py-2.5">
                <IconTile icon={iconOf(type)} />
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3.5">
                  <span className="w-[7.5rem] font-semibold">{modules.types[type] ?? type}</span>
                  <span className="min-w-0 flex-1 basis-28 text-small text-soft [overflow-wrap:anywhere]">{factOf(tree.modules[id], about, texts)}</span>
                </span>
                <ChevronRight size={20} aria-hidden className="shrink-0" />
              </a>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

// The mirror at a glance, as it is saved.
export const HomePage = () => {
  const texts = useTexts();
  const { saved, secrets, names, savedTimes } = useSettings();
  const { answer, isUnknown, isPictureStill, since } = useStore(mirror);
  const { brief: questions = 0 } = useStore(attention);
  const { answer: ofUpdates } = useStore(updates);
  const { notes: written } = useStore(notes);
  const [hidden, hide] = useHidden();
  const round = `${savedTimes} ${Math.floor(since / EVERY)}`;
  const calendars = useLoaded(askCalendars, round);
  const copies = useLoaded(askCopies, round);
  const card = useLoaded(askCard, round);

  const { width, height } = uprightSize(answer?.mirror, saved.system.rotation);
  const side = width > height ? 'landscape' : 'portrait';
  const facts = { tree: saved, secrets, names, side, now: since, isPictureStill, questions, answer, calendars: calendars.data, copies: copies.data, updates: ofUpdates, hidden };
  const { reasons, silent } = reasonsOf(facts, texts);
  const isAsking = !answer || !calendars.data || !copies.data;
  const isUncertain = Boolean(isUnknown || calendars.problem || copies.problem);
  const onMirror = calendars.data && listCalendars({ saved, draft: saved, secrets, names, answer: calendars.data }).filter(({ isOn }) => isOn).reduce((sum, { kind, parts }) => sum + (kind === 'account' ? parts.length : 1), 0);
  return (
    <Page address="home" title={texts.home.title} sub={texts.home.sub}>
      <div className="grid min-w-0 grid-cols-1 items-start gap-5 md:gap-[22px] xl:grid-cols-[408px_minmax(0,1fr)] xl:grid-rows-[auto_auto_1fr] xl:gap-x-9">
        <div className="min-w-0 xl:col-start-2"><NeedsALook {...{ reasons, silent, isAsking, isUncertain }} onHide={hide} /></div>
        <div className="min-w-0 xl:col-start-2"><Write side={side} /></div>
        <div className="min-w-0 xl:col-start-1 xl:row-span-3 xl:row-start-1"><Picture settings={saved} reported={answer?.mirror} isWide={side === 'landscape'} /></div>
        <div className="min-w-0 xl:col-start-2"><Parts tree={saved} side={side} about={{ tree: saved, card: card.data?.card, cardAt: card.data?.generatedAt, calendars: onMirror ?? null, notes: written }} /></div>
      </div>
    </Page>
  );
};
