import { useState } from 'react';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Notice } from '../ui/Notice.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { isPin, useHasPin } from './pin.js';
import { usePinForm } from './usePinForm.jsx';

// Choosing the first PIN of the family, or another one.
//   code  the access code, when somebody has typed it a moment ago
export const PinSheet = ({ code, onSaved, onClose }) => {
  const { shell } = useTexts();
  const words = shell.pin;
  const hasPin = useHasPin() !== false;
  const [hadPin] = useState(hasPin);
  const [isSaved, setIsSaved] = useState(false);
  const { form, formId, isBusy, isTouched } = usePinForm({
    code,
    onSaved: () => {
      setIsSaved(true);
      onSaved?.();
    },
  });
  const title = hadPin ? words.chooseNew : words.choose;
  if (isSaved) {
    return (
      <Sheet title={title} onClose={onClose} footer={<Button kind="main" onClick={onClose}>{shell.close}</Button>}>
        <Notice tone="green" title={words.saved}>{words.use}</Notice>
      </Sheet>
    );
  }
  return (
    <Sheet
      title={title}
      isBusy={isBusy}
      isTouched={isTouched}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button>
          <Button kind="main" type="submit" form={formId} isWaiting={isBusy}>{isBusy ? shell.saving : words.save}</Button>
        </>
      )}
    >
      {!hadPin && <p className="text-soft">{words.text}</p>}
      {form}
    </Sheet>
  );
};

// For a sheet in which somebody has just typed something into the CodeField. When it was the access code, they can choose a PIN with
// it and never have to look it up again.
export const PinOffer = ({ code }) => {
  const { shell: { pin: words, code: { forgotten } } } = useTexts();
  const hasPin = useHasPin();
  const [isOpen, setIsOpen] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  if (isPin(code)) return null;
  return (
    <>
      {!isSaved && <Notice title={hasPin ? forgotten : words.none} action={<Button onClick={() => setIsOpen(true)}>{hasPin ? words.chooseNew : words.choose}</Button>}>{words.offer}</Notice>}
      {isOpen && <PinSheet code={code} onSaved={() => setIsSaved(true)} onClose={() => setIsOpen(false)} />}
    </>
  );
};
