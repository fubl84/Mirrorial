import { useLayoutEffect, useRef } from 'react';
import { MOST_LETTERS, SIGNS, lettersIn, readable } from '../../../backend/src/notes/text.mjs';
import { Handwriting } from './Handwriting.jsx';
import { announce } from './announce.js';
import { chipClass } from './styles.js';

// The page for the phones has nothing but the note, so there it is larger.
const HAND = 'whitespace-pre-wrap pt-7 text-center font-hand text-[length:var(--hand,1.75rem)] leading-[1.25] [overflow-wrap:anywhere]';

// An iPhone and an iPad put 3 more pixels beside the text of such a field, and no style takes them away.
const INSIDE = 'px-4 supports-[-webkit-touch-callout:none]:px-[calc(1rem-3px)]';

// What somebody writes stands there as it will on the mirror. A text field cannot colour a single letter, so the letters are drawn
// below it and its own ones are not seen.
//   texts    { label, example }, as in texts/note.en.js
//   onChange (text) => void
//   field    a ref for the text field
//   notesId  of what says how many letters there are
export const NoteField = ({ text, onChange, name, color, isWrong, field, notesId, texts }) => {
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
          onChange(next);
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

// The five signs that the handwriting has, and how many letters there are.
export const Signs = ({ text, onChange, color, field, notesId, texts }) => {
  const letters = lettersIn(text);
  const isFull = letters >= MOST_LETTERS;
  const add = (sign) => {
    if (isFull) return;
    const { selectionStart: from, selectionEnd: to } = field.current;
    onChange(`${text.slice(0, from)}${sign}${text.slice(to)}`);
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
