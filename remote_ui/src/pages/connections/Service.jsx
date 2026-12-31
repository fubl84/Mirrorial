import { ExternalLink, Play } from 'lucide-react';
import { api } from '../../app/api.js';
import { useIsChangedAt, useSettings } from '../../settings/index.js';
import { useTexts } from '../../texts/index.js';
import { announce } from '../../ui/announce.js';
import { Button } from '../../ui/Button.jsx';
import { IconTile } from '../../ui/Lead.jsx';
import { Row } from '../../ui/List.jsx';
import { Secret } from '../../ui/Secret.jsx';
import { State } from '../../ui/State.jsx';
import { useRun } from '../../ui/useRun.js';
import { learn, switchOn, useConnection } from './useConnection.js';

// What every service on this page has: its row, its key and its test.

const PATIENCE = 60_000;

const DOTS = { works: 'works', problem: 'problem' };

//   words    { state: text } where the usual words do not fit
//   isOther  in the draft is another service than the one that the mirror speaks of
export const Service = ({ id, icon, title, sub, words = {}, isOther = false, children }) => {
  const { connections: t } = useTexts();
  const { state, code } = useConnection(id) ?? {};
  const text = state === 'problem' ? t.problems[code] ?? t.problems.other : words[state] ?? t.states[state];
  return (
    <Row id={id} lead={<IconTile icon={icon} />} title={title ?? t.names[id]} sub={sub ?? t.about[id]} state={state && !isOther ? <State is={DOTS[state] ?? 'off'}>{text}</State> : undefined}>
      {children}
    </Row>
  );
};

// A key with its label.
//   name     on the mirror, for example "routes.google"
//   service  whose key it is, in words
//   use      [path, value], the setting that puts the service to use. The first key does it
export const Key = ({ name, service, label, connection, use, ...rest }) => {
  const { connections: t } = useTexts();
  const isStored = Boolean(useSettings().secrets[name]);
  const connect = t.key.connect[name]; // a key with an address
  return (
    <div>
      <p className="mb-1.5 text-label font-semibold">{label ?? (connect ? t.key.withAddress : t.settings.key)}</p>
      <Secret
        {...{ name, service }}
        title={isStored ? t.key.replaceTitle[name] ?? t.key.replace(service) : connect ?? t.key.enter(service)}
        enter={connect && t.connect}
        where={t.key.where[name]}
        isRefused={connection?.code === 'auth'}
        onSaved={() => { if (!isStored && use) switchOn(...use); }}
        {...rest}
      />
    </div>
  );
};

const useLastAnswer = (connection) => {
  const { connections: t, format } = useTexts();
  if (!connection?.lastAnswerAt) return connection?.state === 'not_asked' ? t.noAnswerYet : '';
  const isToday = new Date(connection.lastAnswerAt).toDateString() === new Date().toDateString();
  return isToday ? t.lastAnswerAt(format.clock(connection.lastAnswerAt)) : t.lastAnswer(format.when(connection.lastAnswerAt));
};

// Asks the service now, with what is stored on the mirror. Without a key there is nothing to ask.
//   why  { code: sentence } where the usual one does not fit
export const TestNow = ({ id, name, why = {} }) => {
  const { connections: t } = useTexts();
  const connection = useConnection(id);
  const { secrets } = useSettings();
  const isChanged = useIsChangedAt(`connections/${id}`);
  const lastAnswer = useLastAnswer(connection);
  const { busy, problem, outcome, run } = useRun();
  if (!connection || connection.state === 'no_key') return null;

  const sentence = (code) => why[code] ?? t.why[code] ?? t.why.other;
  const test = () => run('test', async () => {
    const answer = await api.post(`/connections/${id}/test`, {}, { patience: PATIENCE });
    learn(answer.connection);
    announce(answer.works ? t.itWorks : sentence(answer.code));
    return { ...answer, secrets };
  });
  // What the last test said counts until there is another key, or the mirror knows something else.
  const isSame = outcome?.secrets === secrets && outcome.connection.state === connection.state && outcome.connection.code === connection.code;
  const { works, code } = isSame ? outcome : connection;
  const text = busy ? t.testing : t.test;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button icon={Play} aria-label={`${text}: ${name}`} isWaiting={Boolean(busy) || isChanged} onClick={test}>{text}</Button>
      <p className="min-w-0 flex-1 basis-44 text-small">
        {/* What the mirror knows can be about another service than the one that is chosen now. */}
        {isChanged ? <span className="block text-soft">{t.saveFirst}</span> : (
          <>
            {problem && <span className="block font-semibold text-red">{problem}</span>}
            {works && <span className="block font-semibold text-green">{t.itWorks}</span>}
            {code && <span className="block font-semibold text-amber">{sentence(code)}</span>}
            {lastAnswer && <span className="block text-soft">{lastAnswer}</span>}
          </>
        )}
      </p>
    </div>
  );
};

// Who the data comes from. Some of the services ask for it in return.
const SOURCES = {
  googleRoutes: ['Google Maps', 'https://www.google.com/maps'],
  openRouteService: ['openrouteservice.org by HeiGIT', 'https://openrouteservice.org/'],
  transitous: ['Transitous', 'https://transitous.org/sources/'],
  aviationStack: ['aviationstack', 'https://aviationstack.com/'],
  'open-meteo': ['Open-Meteo.com', 'https://open-meteo.com/'],
  cams: ['CAMS ENSEMBLE, Copernicus', 'https://atmosphere.copernicus.eu/'],
  openweathermap: ['OpenWeather', 'https://openweathermap.org/'],
  brightSky: ['Deutscher Wetterdienst, Bright Sky', 'https://brightsky.dev/'],
  openHolidays: ['OpenHolidays API', 'https://www.openholidaysapi.org/'],
};
export const DataFrom = ({ id }) => {
  const { connections: t } = useTexts();
  const [name, address] = SOURCES[id];
  return (
    <p className="text-small text-soft">
      {t.dataFrom}{' '}
      <a href={address} target="_blank" rel="noreferrer" className="-my-2.5 inline-flex min-h-[44px] items-center gap-1.5 font-semibold text-pink">{name}<ExternalLink size={14} aria-hidden /></a>
    </p>
  );
};
