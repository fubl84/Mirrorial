import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Lightbulb } from 'lucide-react';
import { OpenLink } from '../../modules/Beside.jsx';
import { api } from '../../app/api.js';
import { checkMirror } from '../../app/mirror.js';
import { useIsChangedAt, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { List, More } from '../../ui/List.jsx';
import { Sheet } from '../../ui/Sheet.jsx';
import { TextField } from '../../ui/fields.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { useRun } from '../../ui/useRun.js';
import { Key, Service, TestNow } from './Service.jsx';
import { useConnection } from './useConnection.js';
import { useSignIn } from './useSignIn.js';

// ---- Google Calendar ----

const askForStatus = () => api.get('/auth/google/status', { isByItself: true });

const SignOutSheet = ({ onClose, onDone }) => {
  const { shell, connections: { google: t } } = useTexts();
  const { busy, problem, run } = useRun();
  const signOut = () => run('signOut', async () => {
    await api.post('/auth/google/disconnect');
    onClose();
    onDone();
    announce(t.isSignedOut);
  });
  return (
    <Sheet
      title={t.signOutTitle}
      isBusy={Boolean(busy)}
      onClose={onClose}
      footer={<><Button kind="quiet" isWaiting={Boolean(busy)} onClick={onClose}>{shell.cancel}</Button><Button kind="danger" isWaiting={Boolean(busy)} onClick={signOut}>{t.signOut}</Button></>}
    >
      <p>{t.signOutText}</p>
      {problem && <p role="alert" className="font-semibold text-red">{problem}</p>}
    </Sheet>
  );
};

// A setting that somebody has fixed on the device. What stands in the settings does not count then.
const OnDevice = ({ label }) => {
  const { connections: { google: t } } = useTexts();
  return (
    <div>
      <p className="mb-1.5 text-label font-semibold">{label}</p>
      <p className="text-small text-soft">{t.onDevice}</p>
    </div>
  );
};

const Client = ({ status }) => {
  const { connections: t } = useTexts();
  const { onDevice } = status;
  return (
    <>
      {onDevice.clientId ? <OnDevice label={t.settings.clientId} /> : <TextField path="/services/google/clientId" autoCapitalize="none" spellCheck={false} />}
      {onDevice.clientSecret ? <OnDevice label={t.key.clientSecret} /> : <Key name="google.clientSecret" service={t.names.googleCalendar} label={t.key.clientSecret} />}
      {onDevice.redirectUri
        ? <OnDevice label={t.settings.redirectUri} />
        : <TextField path="/services/google/redirectUri" help={t.google.redirectHelp} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder={status.redirectUri} />}
    </>
  );
};

const isHere = (address) => {
  try { return new URL(address).hostname !== 'localhost' || window.location.hostname === 'localhost'; } catch { return true; }
};

const Account = ({ status, connection, onDone }) => {
  const { connections: { google: t, names, why, whyGoogle, saveBeforeSignIn }, format } = useTexts();
  const [isLeaving, setIsLeaving] = useState(false);
  const isChanged = useIsChangedAt('connections/googleCalendar');
  const { isBusy, problem, signIn } = useSignIn(onDone);
  const { email, clientConfigured, redirectUri, tokenStatus } = status;
  const isConnected = connection.state !== 'no_key';
  const needsSignIn = !isConnected || ['signed_out', 'auth'].includes(connection.code);
  return (
    <>
      {!isConnected && <p className="text-small text-soft">{clientConfigured ? t.easier : `${t.easier} ${t.needsClient}`}</p>}
      {!needsSignIn && email && <p className="break-words font-semibold">{t.signedInAs(email)}</p>}
      {isConnected && needsSignIn && <p className="font-semibold text-amber">{whyGoogle[connection.code] ?? why[connection.code]}</p>}
      {!needsSignIn && tokenStatus.refreshTokenExpiresAt && <p className="text-small text-soft">{t.endsOn(format.day(tokenStatus.refreshTokenExpiresAt))}</p>}
      {(clientConfigured || isConnected) && (
        <div className="flex flex-wrap items-center gap-2">
          {needsSignIn && <Button kind="main" isWaiting={isBusy || isChanged} onClick={signIn}>{(isBusy && t.waiting) || (isConnected ? t.signInAgain : t.signIn)}</Button>}
          {isConnected && <Button kind={needsSignIn ? 'quiet' : 'normal'} onClick={() => setIsLeaving(true)}>{t.signOut}</Button>}
        </div>
      )}
      {needsSignIn && isChanged && <p className="text-small text-soft">{saveBeforeSignIn}</p>}
      {needsSignIn && clientConfigured && !isHere(redirectUri) && <p className="text-small text-soft">{t.onlyThere}</p>}
      {problem && <p className="text-small font-semibold text-red">{problem}</p>}
      {!isConnected && <p><OpenLink to="people">{t.toCalendars}</OpenLink></p>}
      {!needsSignIn && <TestNow id="googleCalendar" name={names.googleCalendar} />}
      {isLeaving && <SignOutSheet onClose={() => setIsLeaving(false)} onDone={onDone} />}
    </>
  );
};

const GoogleCalendar = () => {
  const { connections: t } = useTexts();
  const { savedTimes, secrets } = useSettings();
  const connection = useConnection('googleCalendar');
  const clientSecret = secrets['google.clientSecret'];
  const { data: status, problem, reload } = useLoaded(askForStatus, `${savedTimes} ${Boolean(clientSecret)} ${connection?.state}`);
  const lookAgain = useCallback(() => {
    reload();
    checkMirror();
  }, [reload]);
  // A sign-in in another window, when the browser has not let it speak to this page.
  useEffect(() => {
    window.addEventListener('focus', lookAgain);
    return () => window.removeEventListener('focus', lookAgain);
  }, [lookAgain]);
  const isConnected = connection && connection.state !== 'no_key';
  return (
    <Service id="googleCalendar" icon={CalendarDays} sub={isConnected && status?.email ? status.email : undefined} words={{ no_key: t.notConnected }}>
      {problem && <p className="font-semibold text-red">{problem}</p>}
      {status && connection && (
        <>
          <Account {...{ status, connection }} onDone={lookAgain} />
          {status.clientConfigured ? <More label={t.google.client}><Client status={status} /></More> : <Client status={status} />}
        </>
      )}
    </Service>
  );
};

// ---- Home Assistant ----

const hostOf = (address) => {
  try { return new URL(address).hostname; } catch { return address; }
};

const HomeAssistant = () => {
  const { connections: t } = useTexts();
  const connection = useConnection('homeAssistant');
  const stored = useSettings().secrets.homeAssistant;
  return (
    <Service id="homeAssistant" icon={Lightbulb} sub={stored?.host ? hostOf(stored.host) : undefined} words={{ no_key: t.notConnected }}>
      <Key name="homeAssistant" service={t.names.homeAssistant} connection={connection} fields={['address']} />
      <TestNow id="homeAssistant" name={t.names.homeAssistant} why={t.whyHomeAssistant} />
    </Service>
  );
};

export const Accounts = () => {
  const { connections: { cards } } = useTexts();
  return (
    <Card title={cards.accounts}>
      <List label={cards.accounts}>
        <GoogleCalendar />
        <HomeAssistant />
      </List>
    </Card>
  );
};
