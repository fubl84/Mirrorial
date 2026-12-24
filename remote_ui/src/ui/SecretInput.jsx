import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { Field } from './Field.jsx';

// A key or a password while somebody types it. The eye shows it, because a long key is hard to check.
//
// It only looks like a field for passwords. For a real one Chrome offers to keep what was typed, and then it offers that to
// everybody who touches a field for a password on this page: whoever finds the device would have the access token with two taps.
export const SecretInput = ({ label, help, error, value, onChange, ...input }) => {
  const { shell } = useTexts();
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  const box = useRef(null);
  // React keeps the last field that had the focus, with all that is in it, also when its sheet is closed long ago.
  useEffect(() => {
    const input = box.current.querySelector('input');
    return () => { input.value = ''; };
  }, []);
  return (
    <Field {...{ label, help, error, value, onChange }}>
      {(control) => (
        <span ref={box} className="relative block">
          <input
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            {...input}
            {...control}
            type="text"
            className={`${control.className} pr-12 ${isShown ? '' : '[-webkit-text-security:disc]'}`}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <button type="button" aria-pressed={isShown} aria-label={shell.secret.show} title={shell.secret.show} onClick={() => setIsShown(!isShown)} className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-xl text-soft hover:text-ink">
            <Icon size={19} aria-hidden />
          </button>
        </span>
      )}
    </Field>
  );
};
