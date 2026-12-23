import { useId, useState } from 'react';
import { Lock, LockKeyhole } from 'lucide-react';
import { api } from '../app/api.js';
import { problemOf } from '../app/problem.js';
import { settings, useSettings } from '../settings/index.js';
import { useTexts } from '../texts/index.js';
import { announce } from './announce.js';
import { Button } from './Button.jsx';
import { SecretInput } from './SecretInput.jsx';
import { Sheet } from './Sheet.jsx';
import { TextField } from './fields.jsx';

const routeOf = (name) => `/secrets/${encodeURIComponent(name)}`;
// The service can be down although the key is right. A key that has no address is never right.
const CAN_SAVE_ANYWAY = ['auth', 'limit', 'network', 'format', 'not_found'];

const SecretSheet = ({ name, title, where, fields, stored, canBeEmpty, onClose }) => {
  const { shell } = useTexts();
  const { secret } = shell;
  const [value, setValue] = useState('');
  const [address, setAddress] = useState(stored?.host ?? '');
  const [user, setUser] = useState(stored?.user ?? '');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState(null);
  const formId = useId();
  const isTouched = Boolean(value) || address !== (stored?.host ?? '') || user !== (stored?.user ?? '');

  const send = async (more = {}) => {
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      const body = { ...(value.trim() ? { value: value.trim() } : {}), ...(fields.includes('address') ? { address: address.trim() } : {}), ...(fields.includes('user') ? { user: user.trim() } : {}), ...more };
      settings.take(await api.put(routeOf(name), body, { patience: 60_000 }));
      onClose();
      announce(secret.isSaved);
    } catch (problem) {
      setIsBusy(false);
      setError(problem);
      announce(problemOf(problem, secret.codes));
    }
  };
  const typing = (set) => (text) => {
    set(text);
    setError(null);
  };
  const canSaveAnyway = CAN_SAVE_ANYWAY.includes(error?.code);
  return (
    <Sheet
      title={title}
      isBusy={isBusy}
      isTouched={isTouched}
      onClose={onClose}
      footer={(
        <>
          <Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button>
          {canBeEmpty && error?.code === 'key_missing' && <Button isWaiting={isBusy} onClick={() => send({ value: '' })}>{secret.needsNone}</Button>}
          {canSaveAnyway && <Button isWaiting={isBusy} onClick={() => send({ untested: true })}>{secret.saveAnyway}</Button>}
          <Button kind="main" isWaiting={isBusy || !(value.trim() || (fields.includes('address') && isTouched))} type="submit" form={formId}>{isBusy ? secret.testing : secret.testAndSave}</Button>
        </>
      )}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
        className="grid gap-4"
      >
        {fields.includes('address') && <TextField label={secret.address} value={address} onChange={typing(setAddress)} inputMode="url" autoCapitalize="none" />}
        {fields.includes('user') && <TextField label={secret.user} value={user} onChange={typing(setUser)} autoCapitalize="none" />}
        <SecretInput
          label={stored ? secret.newKey : secret.key}
          help={where}
          value={value}
          onChange={typing(setValue)}
          error={error ? [problemOf(error, secret.codes), secret.didNotWork, canSaveAnyway && error.code !== 'auth' && secret.maybeDown].filter(Boolean).join(' ') : undefined}
        />
      </form>
      {stored && <p className="text-soft">{secret.oldStays}</p>}
    </Sheet>
  );
};

const RemoveSheet = ({ name, service, onClose }) => {
  const { shell, system: { copies: words } } = useTexts();
  const { secret } = shell;
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [copies, setCopies] = useState(undefined); // old copies of the settings that still have it, null when nobody knows
  const remove = async () => {
    setIsBusy(true);
    try {
      const { secrets, oldCopies = [] } = await api.delete(routeOf(name));
      settings.take({ secrets });
      announce(secret.isRemoved);
      if (oldCopies?.length === 0) onClose();
      else setCopies(oldCopies);
      setIsBusy(false);
    } catch (error) {
      setIsBusy(false);
      setProblem(problemOf(error));
      announce(problemOf(error));
    }
  };
  if (copies !== undefined) {
    return (
      <Sheet title={secret.isRemoved} onClose={onClose} footer={<><Button kind="quiet" onClick={onClose}>{shell.close}</Button><Button kind="main" to="system/copies">{words.toCopies}</Button></>}>
        <p>{copies ? words.stillIn(copies.length) : words.maybeIn}</p>
        <p className="text-soft">{words.endIt}</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      title={secret.removeTitle(service)}
      isBusy={isBusy}
      onClose={onClose}
      footer={<><Button kind="quiet" isWaiting={isBusy} onClick={onClose}>{shell.cancel}</Button><Button kind="danger" isWaiting={isBusy} onClick={remove}>{shell.remove}</Button></>}
    >
      <p>{secret.removeText}</p>
      {problem && <p className="font-semibold text-red">{problem}</p>}
    </Sheet>
  );
};

// A key or a password. The page never gets it back, so there is no field with it, only what one can do.
//   name        on the mirror, for example "routes.google"
//   service     whose key it is, in words
//   title       of the sheet, for example "Replace the Google Routes key"
//   where       one sentence: where a person finds the key
//   fields      ['address', 'user'], what belongs to it and stands in the sheet too
//   isRefused   the service did not take it at the last try
//   canBeEmpty  another address can do without a key, for example a server at home
//   canRemove   false where a key without its thing makes no sense
export const Secret = ({ name, service, title, where, fields = [], isRefused = false, canBeEmpty = false, canRemove = true }) => {
  const { shell: { secret, remove } } = useTexts();
  const stored = useSettings().secrets[name] || null;
  const [open, setOpen] = useState('');
  const close = () => setOpen('');
  const about = stored ? [stored.host, stored.user].filter(Boolean).join(', ') : '';
  const Icon = isRefused ? LockKeyhole : Lock;
  return (
    <div data-setting={`/secrets/${name}`}>
      {stored
        ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-input py-2 pl-3.5 pr-2">
            <Icon size={20} aria-hidden className={isRefused ? 'text-amber' : 'text-green'} />
            <p className="min-w-0 flex-1 basis-48">
              <span className={`block font-semibold ${isRefused ? 'text-amber' : ''}`}>{isRefused ? secret.refused : secret.saved}</span>
              <span className="block text-small text-soft">{about && <span className="block break-all">{about}</span>}{secret.neverShown}</span>
            </p>
            <span className="flex flex-wrap gap-1">
              <Button onClick={() => setOpen('replace')}>{secret.replace}</Button>
              {canRemove && <Button kind="quiet" onClick={() => setOpen('remove')}>{remove}</Button>}
            </span>
          </div>
        )
        : <><Button onClick={() => setOpen('replace')}>{secret.enter}</Button>{where && <p className="mt-1.5 text-small text-soft">{where}</p>}</>}
      {open === 'replace' && <SecretSheet {...{ name, title, where, fields, stored, canBeEmpty }} onClose={close} />}
      {open === 'remove' && <RemoveSheet name={name} service={service} onClose={close} />}
    </div>
  );
};
