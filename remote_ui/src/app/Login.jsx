import { useState } from 'react';
import { useStore } from '../settings/createStore.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { SecretInput } from '../ui/SecretInput.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { access, postponeLogin, signIn } from './access.js';
import { tryToken } from './api.js';
import logo from './logo.png';

const COMMAND = 'cat ~/.config/mirrorial/access-token';

const useLogin = () => {
  const { shell: { login } } = useTexts();
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (isBusy) return;
    setIsBusy(true);
    const result = token.trim() ? await tryToken(token.trim()) : 'refused';
    setIsBusy(false);
    if (result === 'ok') signIn(token.trim());
    else setError(login[result]);
  };
  const field = (
    <>
      <SecretInput
        label={login.token}
        value={token}
        error={error}
        name="mirrorial-access-token"
        autoComplete="current-password"
        onChange={(text) => {
          setToken(text);
          setError('');
        }}
      />
      <div className="text-small text-soft">
        <p>{login.where}</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>{login.fromOther}</li>
          <li>{login.fromMirror} <code className="break-all rounded bg-raised px-1.5 py-0.5 text-ink">{COMMAND}</code></li>
        </ul>
      </div>
    </>
  );
  return { login, field, submit, isBusy };
};

// The first thing on a new device.
export const LoginPage = () => {
  const { login, field, submit, isBusy } = useLogin();
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="grid w-full max-w-[460px] gap-5 rounded-card border border-line bg-card p-5 md:p-7">
        <div className="flex items-center gap-3"><img src={logo} alt="" className="h-9 w-9 rounded-[9px]" /><h1 className="text-heading font-bold leading-tight">{login.title}</h1></div>
        <p className="text-soft">{login.text}</p>
        {field}
        <Button kind="main" type="submit" isWaiting={isBusy} onClick={undefined}>{isBusy ? login.checking : login.enter}</Button>
      </form>
    </main>
  );
};

// Later, when the mirror refuses the token. The page behind it keeps what is not saved, and what was asked goes on.
const LoginSheet = () => {
  const { login, field, submit, isBusy } = useLogin();
  return (
    <Sheet
      title={login.again}
      isBusy={isBusy}
      onClose={postponeLogin}
      footer={(
        <>
          <Button kind="quiet" onClick={postponeLogin}>{login.later}</Button>
          <Button kind="main" type="submit" form="login" isWaiting={isBusy}>{isBusy ? login.checking : login.enter}</Button>
        </>
      )}
    >
      <p className="text-soft">{login.sheetText}</p>
      <form id="login" onSubmit={submit} className="grid gap-4">{field}</form>
    </Sheet>
  );
};

export const LoginWhenNeeded = () => (useStore(access).isAsking ? <LoginSheet /> : null);
