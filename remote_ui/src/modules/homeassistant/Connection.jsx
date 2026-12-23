/* eslint-disable no-restricted-syntax, react/jsx-no-literals -- words from before the new admin */
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check } from 'lucide-react';
import { Field } from '../../ui/Field';
import { Tick } from '../../ui/old';
import { BUTTON_CLASS, LABEL_CLASS, QUIET_BUTTON_CLASS } from '../../ui/styles';
import { tokenState } from './things.js';

const Token = ({ token, hasStored, onChange }) => {
  const [typed, setTyped] = useState(null); // null until somebody wants to replace the stored one
  const replaceButton = useRef(null);
  // A token that was saved or discarded is gone from here, and with it the field. An empty field stays, somebody is typing.
  if (hasStored && !token && typed !== '') {
    return (
      <div>
        <div className={LABEL_CLASS}>Access token</div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 text-sm text-emerald-200"><Check size={18} aria-hidden /> Saved on the mirror</span>
          <button ref={replaceButton} type="button" onClick={() => setTyped('')} className={BUTTON_CLASS}>Replace the token</button>
        </div>
      </div>
    );
  }
  const type = (text) => {
    setTyped(text);
    onChange(text);
  };
  const keep = () => {
    flushSync(() => {
      setTyped(null);
      onChange('');
    });
    replaceButton.current.focus();
  };
  return (
    <div>
      <Field label="Access token" help="In Home Assistant: your profile, Security, Long-lived access tokens, Create token.">
        {(control) => <input {...control} type="password" autoComplete="new-password" autoFocus={typed === ''} value={token} onChange={(event) => type(event.target.value)} />}
      </Field>
      {hasStored && <button type="button" onClick={keep} className={`-ml-3 mt-1 ${QUIET_BUTTON_CLASS}`}>Keep the saved one</button>}
    </div>
  );
};

// Where Home Assistant is and how the mirror gets in.
//   saved      as the mirror has it
//   onConnect  () -> void: asks Home Assistant with what stands in the fields
export const Connection = ({ settings, saved, isAsking, onChange, onConnect }) => (
  <div className="space-y-5">
    <Tick label="Show Home Assistant on the mirror" checked={settings.enabled} onChange={(enabled) => onChange((current) => ({ ...current, enabled }))} />
    <Field label="Address" help="As you open it in the browser, with the port. For example http://homeassistant.local:8123">
      {(control) => (
        <input {...control} type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} value={settings.url} onChange={(event) => onChange((current) => ({ ...current, url: event.target.value }))} />
      )}
    </Field>
    {saved.tokenConfigured && tokenState(saved, settings) === 'missing' && (
      <p className="text-sm text-amber-300">The saved token belongs to {saved.url}. Enter one for the new address.</p>
    )}
    <Token token={settings.token} hasStored={tokenState(saved, { ...settings, token: '' }) === 'stored'} onChange={(token) => onChange((current) => ({ ...current, token }))} />
    <button type="button" onClick={onConnect} disabled={!settings.url || tokenState(saved, settings) === 'missing'} className={BUTTON_CLASS}>{isAsking ? 'Connecting…' : 'Test the connection'}</button>
  </div>
);
