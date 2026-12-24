import { useEffect, useRef, useState } from 'react';
import { useStore } from '../settings/createStore.js';
import { useTexts } from '../texts/index.js';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { useLoaded } from '../ui/useLoaded.js';
import { access, postponeLogin, signIn } from './access.js';
import { api, logIn } from './api.js';
import { CodeField, OtherProblem } from './CodeField.jsx';
import logo from './logo.png';
import { isPin } from './pin.js';
import { usePinForm } from './usePinForm.jsx';

const askStatus = () => api.get('/security/status', { isByItself: true });

//   onIn  gets what was typed, and whether the family has a PIN
const useLogin = (onIn) => {
  const { shell: { login, start } } = useTexts();
  const { data, loading } = useLoaded(askStatus);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (isBusy || !code.trim()) return;
    setIsBusy(true);
    setError(null);
    try {
      const key = await logIn(code);
      onIn?.(code, data?.hasPin);
      signIn(key);
    } catch (problem) {
      setError(problem);
      setIsBusy(false);
    }
  };
  const isLoading = loading && !data;
  const field = !isLoading && (
    <>
      <CodeField
        autoFocus
        hasPin={data?.hasPin}
        value={code}
        error={error}
        onChange={(text) => {
          setCode(text);
          setError(null);
        }}
      />
      <OtherProblem error={error} />
    </>
  );
  const hint = !isLoading && <p className="text-small text-soft">{login.fromOther}</p>;
  const text = (isLoading && start.loading) || (data?.hasPin === false ? login.textToken : login.text);
  return { login, text, field, hint, submit, isBusy };
};

const Frame = ({ title, children }) => {
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); }, []);
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="grid w-full max-w-[460px] gap-5 rounded-card border border-line bg-card p-5 md:p-7">
        <div className="flex items-center gap-3"><img src={logo} alt="" className="h-9 w-9 rounded-[9px]" /><h1 ref={heading} tabIndex={-1} className="text-heading font-bold leading-tight">{title}</h1></div>
        {children}
      </div>
    </main>
  );
};

// The first thing on a new device.
export const LoginPage = () => {
  // Whoever had to type the access token is asked for a PIN next.
  const { login, text, field, hint, submit, isBusy } = useLogin((code, had) => { if (!isPin(code)) access.set({ typed: { code, hadPin: had } }); });
  return (
    <Frame title={login.title}>
      <p className="text-soft">{text}</p>
      <form onSubmit={submit} className="grid gap-5">
        {field}
        <Button kind="main" type="submit" isWaiting={isBusy}>{isBusy ? login.checking : login.enter}</Button>
        {hint}
      </form>
    </Frame>
  );
};

// The step after it. The access token that was typed is only in the memory of the page, and is forgotten after this.
export const PinPage = () => {
  const { shell } = useTexts();
  const { typed: { code, hadPin } } = useStore(access);
  const goOn = () => access.set({ typed: null });
  const { form, formId, isBusy } = usePinForm({ code, onSaved: goOn });
  const words = shell.pin;
  return (
    <Frame title={hadPin ? words.chooseNew : words.choose}>
      <p className="text-soft">{hadPin ? words.textForgotten : words.text}</p>
      {form}
      <div className="flex flex-wrap items-center justify-end gap-3 max-md:[&>button]:flex-1">
        <Button kind="quiet" isWaiting={isBusy} onClick={goOn}>{hadPin ? words.keep : words.later}</Button>
        <Button kind="main" type="submit" form={formId} isWaiting={isBusy}>{isBusy ? shell.saving : words.save}</Button>
      </div>
    </Frame>
  );
};

// Later, when the mirror refuses the key of this device. The page behind it keeps what is not saved, and what was asked goes on.
const LoginSheet = () => {
  const { login, field, hint, submit, isBusy } = useLogin();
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
      <form id="login" onSubmit={submit} className="grid gap-4">{field}{hint}</form>
    </Sheet>
  );
};

export const LoginWhenNeeded = () => (useStore(access).isAsking ? <LoginSheet /> : null);
