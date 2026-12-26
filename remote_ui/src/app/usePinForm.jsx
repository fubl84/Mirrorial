import { useEffect, useId, useRef, useState } from 'react';
import { useTexts } from '../texts/index.js';
import { announce } from '../ui/announce.js';
import { ActionProblem } from '../ui/Panel.jsx';
import { SecretInput } from '../ui/SecretInput.jsx';
import { api, MirrorError } from './api.js';
import { CodeField } from './CodeField.jsx';
import { checkMirror, mirror } from './mirror.js';
import { useHasPin } from './pin.js';
import { isAboutCode, problemOf } from './problem.js';

const bare = (text) => text.replace(/\s/g, '');

// The fields for a new PIN.
//   code  what somebody has typed a moment ago, so that nobody types it twice. Without it there is a field for it
//   -> { form, formId, isBusy, isTouched }, the button that saves belongs to the form
export const usePinForm = ({ code, onSaved }) => {
  const { shell: { pin: words } } = useTexts();
  const hasPin = useHasPin();
  const [typedCode, setTypedCode] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const box = useRef(null);
  const formId = useId();
  const typing = (set) => (text) => {
    set(text);
    setError(null);
  };
  useEffect(() => { if (error) box.current.querySelector('[aria-invalid]')?.focus(); }, [error]);

  const text = error && problemOf(error, words.codes);
  const place = error && ((error.code === 'not_same' && 'again') || (code === undefined && isAboutCode(error) && 'code') || (error.code in words.codes && error.status === 422 ? 'pin' : 'below'));
  const errorAt = (wanted) => (place === wanted ? text : undefined);

  const save = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    const empty = [...box.current.querySelectorAll('input')].find(({ value }) => !value);
    if (empty) {
      empty.focus();
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      if (bare(pin) !== bare(again)) throw new MirrorError(422, { code: 'not_same' });
      await api.post('/security/pin', { code: code ?? typedCode, pin });
      announce(words.saved);
      const { answer } = mirror.get();
      if (answer) mirror.set({ answer: { ...answer, hasPin: true } }); // Home asks for no PIN until the next answer is there
      checkMirror();
      onSaved();
    } catch (problem) {
      setError(problem);
      setIsBusy(false);
      announce(problemOf(problem, words.codes));
    }
  };
  const form = (
    <form ref={box} id={formId} onSubmit={save} className="grid grid-cols-1 gap-4">
      {code === undefined && <CodeField hasPin={hasPin} label={words.old} value={typedCode} onChange={typing(setTypedCode)} error={place === 'code' ? error : null} />}
      <SecretInput inputMode="numeric" label={words.pin} help={words.help} value={pin} onChange={typing(setPin)} error={errorAt('pin')} />
      <SecretInput inputMode="numeric" label={words.again} value={again} onChange={typing(setAgain)} error={errorAt('again')} />
      {place === 'below' && <ActionProblem text={text} />}
    </form>
  );
  return { form, formId, isBusy, isTouched: Boolean(typedCode || pin || again) };
};
