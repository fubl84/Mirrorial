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
export const CopyField = ({ label, value }) => {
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
