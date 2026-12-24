import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useHasPin } from '../../app/pin.js';
import { usePinForm } from '../../app/usePinForm.jsx';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';

const PinSheet = ({ hadPin, onClose }) => {
  const { shell } = useTexts();
  const words = shell.pin;
  const [isSaved, setIsSaved] = useState(false);
  const { form, formId, isBusy, isTouched } = usePinForm({ onSaved: () => setIsSaved(true) });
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

export const Pin = () => {
  const { system: { pin: texts }, shell } = useTexts();
  const hasPin = useHasPin();
  const [sheet, setSheet] = useState(null);
  return (
    <Card title={texts.title} help={hasPin === false ? texts.none : texts.help}>
      <Button icon={KeyRound} onClick={() => setSheet({ hadPin: hasPin !== false })}>{hasPin === false ? shell.pin.choose : shell.pin.chooseNew}</Button>
      {sheet && <PinSheet hadPin={sheet.hadPin} onClose={() => setSheet(null)} />}
    </Card>
  );
};
