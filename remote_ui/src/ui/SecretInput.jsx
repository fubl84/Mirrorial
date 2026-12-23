import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTexts } from '../texts/index.js';
import { Field } from './Field.jsx';

// A key or a password while somebody types it. The eye shows it, because a long key is hard to check. "new-password" keeps the
// browser from filling in the access token of the mirror, which would then go to the service that the key is for.
export const SecretInput = ({ label, help, error, value, onChange, ...input }) => {
  const { shell } = useTexts();
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeOff : Eye;
  return (
    <Field {...{ label, help, error, value, onChange }}>
      {(control) => (
        <span className="relative block">
          <input
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            {...input}
            {...control}
            type={isShown ? 'text' : 'password'}
            className={`${control.className} pr-12`}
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
