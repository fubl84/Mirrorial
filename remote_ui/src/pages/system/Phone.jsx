import { useId, useMemo, useRef, useState } from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import { addressWithKey } from '../../app/access.js';
import { api } from '../../app/api.js';
import { CodeField, OtherProblem, WhereToken } from '../../app/CodeField.jsx';
import { useHasPin } from '../../app/pin.js';
import { PinOffer } from '../../app/PinSheet.jsx';
import { problemOf } from '../../app/problem.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Field } from '../../ui/Field.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { Line } from './Line.jsx';
import { qrOf } from './qr.js';

const EDGE = 4; // squares of white around it, or a camera does not find it

const Code = ({ text, label }) => {
  const rows = useMemo(() => qrOf(text), [text]);
  if (!rows) return null;
  const size = rows.length + EDGE * 2;
  const squares = rows.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x + EDGE} ${y + EDGE}h1v1h-1z` : ''))).join('');
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto block h-[min(280px,50dvh)] w-[min(280px,50dvh)] rounded-control bg-white">
      <path d={squares} fill="#000" />
    </svg>
  );
};

// The mirror has a plain http:// address, where a browser gives no page the newer way to copy.
const CopyField = ({ label, value }) => {
  const { system: { phone: texts } } = useTexts();
  const [isCopied, setIsCopied] = useState(false);
  const box = useRef(null);
  const copy = () => {
    box.current.querySelector('input').select();
    if (!document.execCommand('copy')) return;
    setIsCopied(true);
    announce(texts.copied);
  };
  return (
    <div ref={box}>
      <Field label={label} value={value} onChange={() => {}}>
        {(control) => (
          <span className="flex gap-2">
            <input {...control} type="text" readOnly value={value} />
            <Button icon={isCopied ? Check : Copy} aria-label={isCopied ? undefined : texts.copyIt(label)} onClick={copy}>{isCopied ? texts.copied : texts.copy}</Button>
          </span>
        )}
      </Field>
    </div>
  );
};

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
