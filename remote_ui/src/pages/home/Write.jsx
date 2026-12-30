import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PenLine, X } from 'lucide-react';
import { MOST_LETTERS, SIGNS, lettersIn, readable } from '../../../../backend/src/notes/text.mjs';
import { colorOf } from '../../../../backend/src/settings/people.mjs';
import { mirror } from '../../app/mirror.js';
import { chooseWriter, loadNotes, notes, sendNote, takeAway, write } from '../../app/notes.js';
import { problemOf } from '../../app/problem.js';
import { goToSetting } from '../../app/route.js';
import { useStore } from '../../settings/createStore.js';
import { useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Handwriting } from '../../ui/Handwriting.jsx';
import { Avatar, IconTile } from '../../ui/Lead.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { ActionProblem } from '../../ui/Panel.jsx';
import { announce } from '../../ui/announce.js';
import { ChoiceField, SwitchField } from '../../ui/fields.jsx';
import { keepFocus } from '../../ui/focus.js';
import { chipClass } from '../../ui/styles.js';
import { showPlace } from '../mirror/actions.js';
import { isShown, placeFor } from '../mirror/parts.js';
import { endOf, sentAt, signatureOf } from './noteWords.js';

const CARD = 'write';
const HAND = 'whitespace-pre-wrap pt-7 text-center font-hand text-[1.75rem] leading-[1.25] [overflow-wrap:anywhere]';

// An iPhone and an iPad put 3 more pixels beside the text of such a field, and no style takes them away.
const INSIDE = 'px-4 supports-[-webkit-touch-callout:none]:px-[calc(1rem-3px)]';

// What somebody writes stands there as it will on the mirror. A text field cannot colour a single letter, so the letters are drawn
// below it and its own ones are not seen.
const NoteField = ({ text, name, color, isWrong, field, notesId }) => {
  const { home: { write: texts } } = useTexts();
  const caret = useRef(null);
  // The pictures of a phone become one of the five signs, and then the browser would put the cursor at the end.
  useLayoutEffect(() => {
    if (caret.current !== null) field.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text, field]);
  return (
    <div className={`relative rounded-card border bg-black ${isWrong ? 'border-red' : 'border-control'}`}>
      <p aria-hidden className={`${HAND} px-4 ${text ? 'text-[#fff7ed]' : 'text-soft'}`}><Handwriting text={text || texts.example} color={color} />{'\u200b'}</p>
      <p aria-hidden style={{ color }} className="min-h-[2.3rem] px-5 pb-2.5 text-right font-hand text-[1.4rem] leading-tight">{name}</p>
      <textarea
        ref={field}
        aria-label={texts.label}
        aria-describedby={notesId}
        aria-invalid={isWrong || undefined}
        placeholder={texts.example}
        maxLength={MOST_LETTERS}
        enterKeyHint="done"
        autoComplete="off"
        rows={1}
        value={text}
        onChange={({ target }) => {
          const next = readable(target.value);
          if (next !== target.value) caret.current = readable(target.value.slice(0, target.selectionStart)).length;
          write({ text: next });
        }}
        // A note is one piece of text, and Enter must not put half of it on the wall. On a phone it puts the keyboard away.
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (window.matchMedia('(pointer: coarse)').matches) event.currentTarget.blur();
        }}
        // Safari leaves a field where it is as soon as a part of it is seen, and the menu of a phone can lie over the rest.
        onKeyUp={({ key, currentTarget }) => { if (key === 'Tab') currentTarget.scrollIntoView({ block: 'nearest' }); }}
        className={`absolute inset-0 h-full w-full resize-none overflow-hidden rounded-card bg-transparent text-ink [-webkit-text-fill-color:transparent] selection:bg-pink/40 placeholder:text-transparent ${INSIDE} ${HAND}`}
      />
    </div>
  );
};

const Signs = ({ text, color, field, notesId }) => {
  const { home: { write: texts } } = useTexts();
  const letters = lettersIn(text);
  const isFull = letters >= MOST_LETTERS;
  const add = (sign) => {
    if (isFull) return;
    const { selectionStart: from, selectionEnd: to } = field.current;
    write({ text: `${text.slice(0, from)}${sign}${text.slice(to)}` });
    // After the page is drawn again.
    requestAnimationFrame(() => field.current?.setSelectionRange(from + sign.length, from + sign.length));
    announce(texts.signs[sign]);
  };
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="flex flex-wrap gap-2 max-md:gap-1.5">
        {SIGNS.map((sign) => (
          // The keyboard of a phone stays open, because the field keeps the focus.
          <button key={sign} type="button" aria-label={texts.addSign(texts.signs[sign])} title={texts.signs[sign]} aria-disabled={isFull || undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => add(sign)} className={`${chipClass(false, true)} hover:bg-raised aria-disabled:opacity-40`}>
            <Handwriting text={sign} color={color} className="text-[1.4rem] leading-none" />
          </button>
        ))}
      </div>
      <p id={notesId} className="ml-auto text-small tabular-nums text-soft">{texts.count(letters, MOST_LETTERS)}</p>
    </div>
  );
};

// The note has a switch of its own only while the animations are on. A switch that does nothing would be a puzzle.
const Movement = ({ moves, writesItself }) => {
  const { home: { write: texts } } = useTexts();
  const { saved } = useSettings();
  if (moves) return <SwitchField label={texts.writesItself} help={texts.writesItselfHelp} value={writesItself} onChange={(next) => write({ writesItself: next })} />;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 py-1.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold">{texts.still}</p>
        <p className="mt-0.5 text-small text-soft">{texts.stillHelp}</p>
      </div>
      <Button onClick={() => goToSetting('/festive/animations', saved)}>{texts.animations}</Button>
    </div>
  );
};

// A mirror that has no tile for the notes. It is offered, and nothing changes before somebody saves it.
//   side  how the mirror hangs
const Place = ({ side }) => {
  const { home: { write: { place: texts } } } = useTexts();
  const { draft, moduleTypes } = useSettings();
  const isChosen = isShown(draft, side, 'notes');
  const place = useMemo(() => (isChosen ? null : placeFor(draft, moduleTypes, side, 'notes')), [draft, moduleTypes, side, isChosen]);
  if (isChosen) return <Notice tone="amber" title={texts.isChosen}>{texts.isChosenText}</Notice>;
  const button = place ? <Button onClick={() => showPlace(place)}>{place.how === 'turns' ? texts.addToSlides : texts.choose}</Button> : <Button to="mirror">{texts.toMirror}</Button>;
  return <Notice tone="amber" title={texts.title} action={button}>{texts[place?.how ?? 'full']}</Notice>;
};

const OnMirrorNow = ({ list, hasPlace }) => {
  const { home: { write: texts }, format } = useTexts();
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const title = hasPlace ? texts.now : texts.waiting;
  const remove = async (id) => {
    setBusy(id);
    setProblem('');
    try {
      await takeAway(id);
      announce(texts.isAway);
      keepFocus(CARD);
    } catch (error) {
      setProblem(problemOf(error, texts.codes));
    }
    setBusy('');
  };
  return (
    <div className="mt-4 border-t border-line pt-3.5">
      <h3 className="text-label font-semibold">{title}</h3>
      <ul aria-label={title} className="divide-y divide-line">
        {list.map(({ id, text, from, sent, until }) => (
          <li key={id} className="flex flex-wrap items-center gap-x-3.5 py-2.5">
            {from?.name ? <Avatar name={from.name} color={from.color} /> : <IconTile icon={PenLine} />}
            <div className="min-w-0 flex-1 basis-28">
              <p className="text-[1.35rem] leading-tight"><Handwriting text={text} color={from?.color} /></p>
              <p className="mt-0.5 text-small text-soft">{texts.line(from?.name ?? '', sent && sentAt(sent, format), until && endOf(until, format)) || texts.noTime}</p>
            </div>
            <Button kind="quiet" icon={X} aria-label={texts.takeAwayIt(text)} isWaiting={busy === id} onClick={() => remove(id)} className="-mr-2.5 ml-auto"><span className="max-md:hidden">{texts.takeAway}</span></Button>
          </li>
        ))}
      </ul>
      {problem && <ActionProblem text={problem} />}
    </div>
  );
};

// Somebody writes a note, and it stands on the mirror. On a phone this is one field until somebody taps it.
export const Write = ({ side }) => {
  const { home: { write: texts }, shell, format } = useTexts();
  const { saved } = useSettings();
  const { since } = useStore(mirror);
  const { notes: list, ends, draft: { text, from, lasts, writesItself } } = useStore(notes);
  const [isOpen, setIsOpen] = useState(Boolean(text));
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState('');
  const field = useRef(null);
  const notesId = useId();

  // As often as the mirror says how it is: another phone can write too, and when a note ends moves on with the time.
  useEffect(() => { loadNotes(); }, [since]);

  const { members } = saved.household;
  const place = members.findIndex(({ id }) => id === from);
  const writer = members[place];
  const color = writer && colorOf(place);
  const signature = writer ? signatureOf(writer) : '';
  const moves = saved.festive.animations;
  const hasPlace = isShown(saved, side, 'notes');
  const isEmpty = problem === texts.empty;
  // "Write something first" goes with the first letter. Any other problem goes with the words: when only the answer of the mirror was
  // lost, the note is there after all.
  useEffect(() => setProblem((now) => ((now === texts.empty) === Boolean(text.trim()) ? '' : now)), [text, texts]);
  const only = isOpen ? '' : 'max-md:hidden'; // on a phone only after the tap

  const send = async () => {
    if (!text.trim()) {
      setProblem(texts.empty);
      field.current.focus();
      return;
    }
    setIsSending(true);
    setProblem('');
    try {
      await sendNote({ from: writer?.id ?? null, moves });
      const { until } = notes.get().notes[0] ?? {};
      announce(hasPlace ? texts.sent(until && endOf(until, format)) : texts.waits);
      setIsOpen(false);
      keepFocus(CARD);
    } catch (error) {
      setProblem(`${problemOf(error, texts.codes)} ${texts.staysHere}`);
    }
    setIsSending(false);
  };

  return (
    <Card id={CARD} title={texts.title}>
      {/* Whatever takes the focus in it opens it, also the keyboard and a screen reader. */}
      <div onFocus={() => setIsOpen(true)}>
        <NoteField {...{ text, color, field, notesId }} name={signature} isWrong={isEmpty} />
        <div className={only}>
          <Signs {...{ text, color, field, notesId }} />
          <div className="mt-3 grid grid-cols-1 gap-4">
            {members.length > 0 && (
              <ChoiceField
                asButtons
                label={texts.from}
                value={writer ? from : ''}
                onChange={chooseWriter}
                help={writer && !signature ? texts.noName(writer.name) : undefined}
                options={[...members.map(({ id, name }, index) => [id, <><Avatar isSmall name={name} place={index} />{name}</>]), ['', texts.nobody]]}
              />
            )}
            <ChoiceField asButtons label={texts.howLong} value={lasts} onChange={(next) => write({ lasts: next })} options={texts.lasts} help={ends ? texts.until(endOf(ends[lasts], format)) : (list && texts.noTime)} />
            <Movement moves={moves} writesItself={writesItself} />
            {!hasPlace && <Place side={side} />}
            {problem && <ActionProblem text={problem} />}
            <Button kind="main" icon={PenLine} isWaiting={isSending} onClick={send} className="w-full">{(isSending && texts.sending) || (problem && !isEmpty ? shell.tryAgain : texts.send)}</Button>
          </div>
        </div>
      </div>
      {!isOpen && !hasPlace && list?.length > 0 && <div className="mt-3 md:hidden"><Place side={side} /></div>}
      {list?.length > 0 && <OnMirrorNow list={list} hasPlace={hasPlace} />}
    </Card>
  );
};
