import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { ActionProblem } from '../ui/Panel.jsx';
import { SecretInput } from '../ui/SecretInput.jsx';
import { isAboutCode, problemOf } from './problem.js';

const COMMAND = 'cat ~/.config/mirrorial/access-token';

// No device shows the access token, so whoever has to type it reads here where it is.
export const WhereToken = () => (
  <p className="text-small text-soft">{useTexts().shell.code.where} <code className="mt-1 block w-fit break-all rounded bg-raised px-1.5 py-0.5 text-ink">{COMMAND}</code></p>
);

// The one field for the PIN and for the access token. The mirror takes both in it. It asks for the PIN when there is one, and then
// a phone shows its keys for digits. "Forgotten the PIN?" turns it to the access token and to all letters.
//   hasPin  undefined while nobody knows it
//   label   for the PIN, when it is not simply "PIN"
//   error   a MirrorError. What is not about the PIN or the access token stands below the form (OtherProblem)
export const CodeField = ({ hasPin, label, help, value, onChange, error, ...input }) => {
  const { shell: { code: words } } = useTexts();
  const [isForgotten, setIsForgotten] = useState(false);
  const box = useRef(null);
  const isLocked = Boolean(isAboutCode(error) && error.body.waitSeconds);
  // The access token is the way in now.
  useEffect(() => { if (isLocked) setIsForgotten(true); }, [isLocked]);
  useEffect(() => { if (isAboutCode(error)) box.current.querySelector('input').focus(); }, [error]);

  const isPin = hasPin !== false && !isForgotten;
  // It is another field then. A phone changes its keys only when the focus moves to one.
  const shown = useRef(isPin);
  useLayoutEffect(() => {
    if (shown.current === isPin) return;
    shown.current = isPin;
    box.current.querySelector('input').select();
  }, [isPin]);
  // An iPhone shows its keys only for a focus that is set while it handles the tap.
  const turn = () => flushSync(() => {
    setIsForgotten(!isForgotten);
    onChange('');
  });
  return (
    <div ref={box} className="grid gap-3">
      <SecretInput key={isPin ? 'pin' : 'token'} {...input} inputMode={isPin ? 'numeric' : 'text'} label={isPin ? label ?? words.pin : words.token} help={help} value={value} onChange={onChange} error={isAboutCode(error) ? problemOf(error) : undefined} />
      {!isPin && hasPin !== false && <p className="text-small text-soft">{words.instead}</p>}
      {!isPin && <WhereToken />}
      {hasPin !== false && <Button kind="quiet" className="-ml-4 w-fit !text-pink" onClick={turn}>{isForgotten ? words.toPin : words.forgotten}</Button>}
    </div>
  );
};

//   words  { code: text } for what only happens there
export const OtherProblem = ({ error, words }) => (error && !isAboutCode(error) ? <ActionProblem text={problemOf(error, words)} /> : null);
