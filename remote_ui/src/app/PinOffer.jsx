import { useEffect, useState } from 'react';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Notice } from '../ui/Notice.jsx';
import { isPin, useHasPin } from './pin.js';
import { usePinForm } from './usePinForm.jsx';

const PinChoice = ({ code, onSaved }) => {
  const { shell } = useTexts();
  const { form, formId, isBusy } = usePinForm({ code, onSaved });
  useEffect(() => { document.getElementById(formId).querySelector('input').focus(); }, [formId]);
  return (
    <>
      {form}
      <Button kind="main" type="submit" form={formId} isWaiting={isBusy} className="justify-self-start">{isBusy ? shell.saving : shell.pin.save}</Button>
    </>
  );
};

// For a sheet in which somebody has just typed something into the CodeField. When it was the access token, they can choose a PIN with
// it and never have to look it up again.
export const PinOffer = ({ code }) => {
  const { shell: { pin: words, code: { forgotten } } } = useTexts();
  const hasPin = useHasPin();
  const [step, setStep] = useState('offer'); // 'offer', 'choosing', 'saved'
  if (isPin(code)) return null;
  if (step === 'saved') return <Notice tone="green" title={words.saved}>{words.use}</Notice>;
  if (step === 'choosing') return <PinChoice code={code} onSaved={() => setStep('saved')} />;
  return <Notice title={hasPin ? forgotten : words.none} action={<Button onClick={() => setStep('choosing')}>{hasPin ? words.chooseNew : words.choose}</Button>}>{words.offer}</Notice>;
};
