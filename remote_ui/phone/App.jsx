import { useEffect, useId, useRef, useState } from 'react';
import {
  CircleCheck, ClipboardCopy, Hourglass, Moon, PenLine, Send, Smartphone, Trash2, WifiOff,
} from 'lucide-react';
import { endOf as endFor } from '../src/pages/home/noteWords.js';
import { useStore } from '../src/settings/createStore.js';
import { Announce } from '../src/ui/Announce.jsx';
import { Handwriting } from '../src/ui/Handwriting.jsx';
import { NoteField, Signs } from '../src/ui/NoteField.jsx';
import { announce } from '../src/ui/announce.js';
import { fieldClass } from '../src/ui/styles.js';
import { now } from './clock.js';
import { device } from './device.js';
import {
  Button, Choice, Head, Problem, State, Switch,
} from './parts.jsx';
import {
  phone, send, showNote, showWriting, start, takeAway, useLink as takeLink, write,
} from './phone.js';
import { texts } from './texts.js';
import { LASTS, endOf } from './times.js';

const { format, note: words } = texts;
const FIRST_ANSWER = 5000; // ms. A mirror that is on has answered by then

const clockAt = (time) => texts.at(format.clock(new Date(time)));
const endAt = (until) => endFor(until, format, new Date(now()));

// What the page says goes on with the time, also when nothing is asked.
const useMinute = (ms = 20_000) => {
  const [, again] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => again((count) => count + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
};

const stateOf = ({ state, isLeaving, sent }) => {
  if (['away', 'full', 'often'].includes(state)) return state;
  if (isLeaving) return 'leaving';
  return state ?? (now() - sent < FIRST_ANSWER ? 'sent' : 'waiting');
};
const LOOKS = {
  sent: [Send], waiting: [Moon, 'amber'], home: [CircleCheck, 'green'], shown: [CircleCheck, 'green'], leaving: [Hourglass], away: [Trash2], full: [Hourglass, 'amber'], often: [Hourglass, 'amber'],
};
const PROBLEMS = { noAnswer: [WifiOff, texts.noAnswer, texts.noAnswerText], tooMany: [Hourglass, texts.tooMany, texts.tooManyText], failed: [Hourglass, texts.failed, texts.failedText] };
const Failed = ({ problem }) => {
  if (!problem) return null;
  const [icon, title, text] = PROBLEMS[problem];
  return <Problem icon={icon} title={title}>{text}</Problem>;
};

const copy = async (text) => {
  await navigator.clipboard.writeText(text);
  announce(texts.copied);
};
const CopyButton = ({ text, children }) => {
  const [isDone, setIsDone] = useState(false);
  return <Button icon={ClipboardCopy} onClick={() => copy(text).then(() => setIsDone(true), () => {})}>{isDone ? texts.copied : children}</Button>;
};

// A piece of the mirror, with what stands on it. It is black by day too, and the frame around it is not.
const Glass = ({ children, className = '' }) => (
  <div className="rounded-[24px] border-[6px] border-frame bg-black shadow-[0_14px_30px_rgba(60,20,40,0.22)]">
    <div className={`glass rounded-card text-[#fff7ed] [--hand:2.1rem] ${className}`}>{children}</div>
  </div>
);
const NoteOnGlass = ({ text, me }) => (
  <Glass className="px-4 pb-2.5 pt-7">
    <p className="text-center text-[length:var(--hand)] leading-[1.25]"><Handwriting text={text} color={me.color} /></p>
    <p style={{ color: me.color }} className="min-h-[2.3rem] px-1 text-right font-hand text-[1.4rem] leading-tight">{me.isNamed && me.name}</p>
  </Glass>
);

const SentFromHere = ({ notes }) => {
  useMinute(5000);
  return (
    <section aria-label={texts.sentFromHere} className="border-t border-line pt-3">
      <h2 className="text-label font-bold">{texts.sentFromHere}</h2>
      <ul className="divide-y divide-line">
        {notes.map((note) => (
          <li key={note.id}>
            <button type="button" onClick={() => showNote(note.id)} className="block w-full rounded-control py-2.5 text-left">
              <Handwriting text={note.text} color="rgb(var(--pink))" className="block text-[1.35rem] leading-tight" />
              <span className="block text-label text-soft">{texts.states[stateOf(note)].line(note.at && clockAt(note.at), endAt(note.until))}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};

const Write = ({ me, notes, draft: { text, lasts, writesItself } }) => {
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState('');
  const [isEmpty, setIsEmpty] = useState(false);
  const field = useRef(null);
  const notesId = useId();
  useMinute();
  const change = (next) => {
    setIsEmpty(false);
    write({ text: next });
  };
  const put = async () => {
    if (!text.trim()) {
      setIsEmpty(true);
      field.current.focus();
      return;
    }
    setIsSending(true);
    setProblem('');
    const failed = await send();
    if (!failed) return; // another view stands here now
    setProblem(failed);
    setIsSending(false);
  };
  return (
    <>
      <Head phone={me} />
      <div>
        <Glass><NoteField {...{ text, field, notesId }} texts={words} onChange={change} color={me.color} name={me.isNamed ? me.name : ''} isWrong={isEmpty} /></Glass>
        <Signs {...{ text, field, notesId }} texts={words} onChange={change} color="rgb(var(--pink))" />
        {isEmpty && <p role="alert" className="mt-2 text-label font-semibold text-red">{words.empty}</p>}
        {!me.isNamed && <p className="mt-2 text-label text-soft">{texts.noName}</p>}
      </div>
      <Choice label={words.howLong} name="lasts" value={lasts} onChange={(next) => write({ lasts: next })} options={LASTS.map((each) => [each, words.lasts[each]])} help={words.until(endAt(endOf(lasts)))} />
      <Switch label={words.writesItself} help={words.writesItselfHelp} value={writesItself} onChange={(next) => write({ writesItself: next })} />
      <div className="grid gap-3">
        <Failed problem={problem} />
        <Button kind="main" icon={Send} isWaiting={isSending} onClick={put}>{(isSending && words.sending) || (problem ? texts.tryAgain : texts.send)}</Button>
        <p className="text-center text-small text-soft">{texts.onlyYours}</p>
      </div>
      {notes.length > 0 && <SentFromHere notes={[...notes].reverse()} />}
    </>
  );
};

const Note = ({ me, note }) => {
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState('');
  useMinute(1000);
  const state = stateOf(note);
  const said = texts.states[state];
  const [icon, tone] = LOOKS[state];
  const title = said.title(note.at && clockAt(note.at));
  useEffect(() => announce(title), [title]);
  const remove = async () => {
    setIsAsking(true);
    setProblem(await takeAway(note));
    setIsAsking(false);
  };
  const wasRefused = ['full', 'often'].includes(state);
  return (
    <>
      <Head phone={me} />
      <NoteOnGlass text={note.text} me={me} />
      <State key={state} icon={icon} tone={tone} title={title}><p>{said.text(endAt(note.until))}</p></State>
      <div className="mt-auto grid gap-3">
        {problem && <Failed problem={problem} />}
        <Button kind="main" icon={PenLine} onClick={() => showWriting(wasRefused ? note.text : '')}>{wasRefused ? texts.writeAgain : texts.another}</Button>
        {['sent', 'waiting', 'home', 'shown'].includes(state) && <Button icon={Trash2} isWaiting={isAsking} onClick={remove}>{words.takeAway}</Button>}
      </div>
    </>
  );
};

const HomeScreen = () => {
  const { homeScreen: said } = texts;
  return (
    <>
      <Head sub={texts.first} />
      <State icon={Smartphone} title={said.title}><p>{said.text[device] ?? said.text.iphone}</p></State>
      <ol className="grid gap-4">
        {said.steps.map(([what, more], index) => (
          <li key={what} className="grid grid-cols-[32px_1fr] gap-3">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-pink/10 text-label font-extrabold text-pink">{index + 1}</span>
            <div className="pt-1"><p className="font-bold leading-snug">{what}</p><p className="text-label text-soft">{more}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-auto grid gap-2">
        <CopyButton text={window.location.href}>{said.copy}</CopyButton>
        <p className="text-center text-small text-soft">{said.copyHelp}</p>
      </div>
    </>
  );
};

const Asking = ({ me, isSilent }) => (
  <>
    <Head phone={me} sub={texts.first} />
    <Glass className="grid place-items-center px-4 py-12"><p className="font-hand text-[4.5rem] leading-none tracking-wide">{`${me.number.slice(0, 3)} ${me.number.slice(3)}`}</p></Glass>
    <State icon={Smartphone} title={texts.asking.title}><p>{texts.asking.text}</p></State>
    <p role="status" className="mt-auto text-center text-label text-soft">{isSilent ? texts.asking.noAnswer : texts.asking.waits}</p>
  </>
);

const Unknown = ({ me, why, draft }) => {
  const { unknown: said } = texts;
  const [link, setLink] = useState('');
  const [isWrong, setIsWrong] = useState(false);
  const { title, text } = said[why];
  return (
    <>
      <Head phone={me} sub={me ? undefined : texts.first} />
      {draft.text && me && <NoteOnGlass text={draft.text} me={me} />}
      <State icon={Smartphone} tone="amber" title={title}><p>{text}</p></State>
      <div className="mt-auto grid gap-4">
        {draft.text && me && <CopyButton text={draft.text}>{texts.copy}</CopyButton>}
        {why !== 'broken' && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setIsWrong(!takeLink(link));
            }}
          >
            <label htmlFor="link" className="text-label font-bold">{said.link}</label>
            <input id="link" type="text" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} value={link} onChange={({ target }) => { setLink(target.value); setIsWrong(false); }} aria-invalid={isWrong || undefined} aria-describedby="link-help" className={`${fieldClass({ isWrong })} text-[1rem]`} />
            <p id="link-help" role={isWrong ? 'alert' : undefined} className={`text-label ${isWrong ? 'font-semibold text-red' : 'text-soft'}`}>{isWrong ? said.linkWrong : said.linkHelp}</p>
            <button type="submit" className="min-h-[46px] rounded-control border border-control px-4 font-semibold">{said.goOn}</button>
          </form>
        )}
      </div>
    </>
  );
};

const NoAnswer = () => (
  <>
    <Head sub={texts.first} />
    <State icon={WifiOff} tone="amber" title={texts.start.noAnswer}><p>{texts.start.noAnswerText}</p></State>
    <div className="mt-auto"><Button kind="main" onClick={start}>{texts.tryAgain}</Button></div>
  </>
);

export const App = () => {
  const {
    view, why, phone: me, notes, openNote, draft, isSilent,
  } = useStore(phone);
  const note = notes.find(({ id }) => id === openNote);
  return (
    <>
      <main className="mx-auto flex min-h-[100dvh] max-w-[480px] flex-col gap-5 px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-[max(18px,env(safe-area-inset-top))]">
        {view === 'homeScreen' && <HomeScreen />}
        {view === 'noAnswer' && <NoAnswer />}
        {view === 'asking' && <Asking me={me} isSilent={isSilent} />}
        {view === 'unknown' && <Unknown me={me} why={why} draft={draft} />}
        {view === 'note' && note && <Note key={note.id} me={me} note={note} />}
        {(view === 'write' || (view === 'note' && !note)) && <Write me={me} notes={notes} draft={draft} />}
      </main>
      <Announce />
    </>
  );
};
