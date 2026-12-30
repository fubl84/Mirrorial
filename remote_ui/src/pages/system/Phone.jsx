import { useId, useState } from 'react';
import { QrCode } from 'lucide-react';
import { addressWithKey } from '../../app/access.js';
import { api } from '../../app/api.js';
import { CodeField, OtherProblem, WhereToken } from '../../app/CodeField.jsx';
import { useHasPin } from '../../app/pin.js';
import { PinOffer } from '../../app/PinSheet.jsx';
import { problemOf } from '../../app/problem.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { Code, CopyField } from './Code.jsx';
import { Line } from './Line.jsx';

// Another device cannot reach this address.
const isAtMirror = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

const NoCode = () => {
  const { system: { phone: texts } } = useTexts();
  const hasPin = useHasPin() !== false;
  return (
    <>
      <p className="font-semibold">{texts.noCode}</p>
      <p>{texts.noCodeText} {hasPin ? texts.asksPin : texts.asksToken}</p>
      {!hasPin && <WhereToken />}
    </>
  );
};

// The picture holds the key of a device. It and what somebody has typed here are gone with the sheet.
const NewDevice = ({ deviceKey, code }) => {
  const { system: { phone: texts } } = useTexts();
  const hasPin = useHasPin() !== false;
  return (
    <>
      <p>{texts.steps}</p>
      <Code text={addressWithKey(deviceKey)} label={texts.code} />
      <Notice tone="amber">{texts.careful}</Notice>
      <More label={texts.byHand}>
        <p className="text-soft">{texts.open} {hasPin ? texts.asksPin : texts.asksToken}</p>
        <CopyField label={texts.address} value={window.location.origin} />
      </More>
      <PinOffer code={code} />
    </>
  );
};

const PhoneSheet = ({ onClose }) => {
  const { system: { phone: texts }, shell } = useTexts();
  const hasPin = useHasPin();
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const [deviceKey, setDeviceKey] = useState('');
  const formId = useId();

  const show = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    if (!code) {
      event.currentTarget.querySelector('input').focus();
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      setDeviceKey((await api.post('/security/device-key', { code })).deviceKey);
      announce(texts.steps);
    } catch (problem) {
      setError(problem);
      announce(problemOf(problem));
    }
    setIsBusy(false);
  };

  if (deviceKey || isAtMirror()) {
    return (
      <Sheet title={texts.title} onClose={onClose} footer={<Button kind="main" onClick={onClose}>{shell.close}</Button>}>
        {deviceKey ? <NewDevice deviceKey={deviceKey} code={code} /> : <NoCode />}
      </Sheet>
    );
  }
  return (
    <Sheet
      title={texts.title}
      isBusy={isBusy}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button>
          <Button kind="main" icon={QrCode} type="submit" form={formId} isWaiting={isBusy}>{isBusy ? shell.login.checking : texts.button}</Button>
        </>
      )}
    >
      <form id={formId} onSubmit={show} className="grid grid-cols-1 gap-4">
        <CodeField
          hasPin={hasPin}
          help={texts.codeHelp}
          value={code}
          error={error}
          onChange={(text) => {
            setCode(text);
            setError(null);
          }}
        />
        <OtherProblem error={error} />
      </form>
    </Sheet>
  );
};

export const Phone = () => {
  const { system: { phone: texts } } = useTexts();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Line title={texts.title} help={texts.help}>
      <Button icon={QrCode} onClick={() => setIsOpen(true)}>{texts.button}</Button>
      {isOpen && <PhoneSheet onClose={() => setIsOpen(false)} />}
    </Line>
  );
};
