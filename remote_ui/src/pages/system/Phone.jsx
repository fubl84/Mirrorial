import { useMemo, useRef, useState } from 'react';
import { Check, Copy, QrCode } from 'lucide-react';
import { access, addressWithToken } from '../../app/access.js';
import { useStore } from '../../settings/createStore.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Field } from '../../ui/Field.jsx';
import { More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { Line } from './Line.jsx';
import { qrOf } from './qr.js';

const COMMAND = 'cat ~/.config/mirrorial/access-token';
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

const PhoneSheet = ({ onClose }) => {
  const { system: { phone: texts }, shell } = useTexts();
  const { token } = useStore(access);
  const { hostname, origin } = window.location;
  // Another device cannot reach this address.
  const isAtMirror = ['localhost', '127.0.0.1', '[::1]'].includes(hostname) || !token;
  return (
    <Sheet title={texts.title} onClose={onClose} footer={<Button kind="main" onClick={onClose}>{shell.close}</Button>}>
      {isAtMirror
        ? (
          <>
            <p className="font-semibold">{texts.noCode}</p>
            <p>{texts.noCodeText}</p>
            <code className="block overflow-x-auto rounded-xl border border-line bg-input px-3.5 py-2.5 text-small" tabIndex={0}>{COMMAND}</code>
          </>
        )
        : (
          <>
            <p>{texts.steps}</p>
            <Code text={addressWithToken(token)} label={texts.code} />
            <Notice tone="amber">{texts.careful}</Notice>
            <More label={texts.byHand}>
              <CopyField label={texts.address} value={origin} />
              <CopyField label={texts.token} value={token} />
            </More>
          </>
        )}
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
