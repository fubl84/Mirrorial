import { useMemo, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Field } from '../../ui/Field.jsx';
import { qrOf } from './qr.js';

const EDGE = 4; // squares of white around it, or a camera does not find it

// A code for a camera. There is none for a text that is too long.
export const Code = ({ text, label }) => {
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
//   select  () => {}, marks what is to be copied
const CopyButton = ({ label, select, className }) => {
  const { system: { phone: texts } } = useTexts();
  const [isCopied, setIsCopied] = useState(false);
  const copy = () => {
    select();
    if (!document.execCommand('copy')) return;
    setIsCopied(true);
    announce(texts.copied);
  };
  return <Button icon={isCopied ? Check : Copy} aria-label={isCopied ? undefined : texts.copyIt(label)} onClick={copy} className={className}>{isCopied ? texts.copied : texts.copy}</Button>;
};

export const CopyField = ({ label, value }) => {
  const box = useRef(null);
  return (
    <div ref={box}>
      <Field label={label} value={value} onChange={() => {}}>
        {(control) => (
          <span className="flex gap-2">
            <input {...control} type="text" readOnly value={value} />
            <CopyButton label={label} select={() => box.current.querySelector('input').select()} />
          </span>
        )}
      </Field>
    </div>
  );
};

// A text that is too long for a field. All of it can be seen.
export const CopyText = ({ label, help, text }) => {
  const box = useRef(null);
  return (
    <div className="grid grid-cols-1 gap-2">
      <p className="text-label font-semibold">{label}</p>
      <code ref={box} className="block rounded-xl border border-control bg-input px-3.5 py-2.5 text-small [font-variant-ligatures:none] [overflow-wrap:anywhere]">{text}</code>
      <CopyButton label={label} select={() => window.getSelection().selectAllChildren(box.current)} className="justify-self-start" />
      <p className="text-small text-soft">{help}</p>
    </div>
  );
};
