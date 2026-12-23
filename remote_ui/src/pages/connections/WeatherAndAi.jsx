import { useEffect, useRef, useState } from 'react';
import { CalendarHeart, CloudSun, Sparkles, TriangleAlert } from 'lucide-react';
import { api } from '../../app/api.js';
import { OpenLink } from '../../modules/Beside.jsx';
import { settings, useSettings } from '../../settings/index.js';
import { setAt } from '../../settings/paths.js';
import { useTexts } from '../../texts/index.js';
import { Button } from '../../ui/Button.jsx';
import { Card } from '../../ui/Card.jsx';
import { List, More } from '../../ui/List.jsx';
import { Notice } from '../../ui/Notice.jsx';
import { NumberField, SelectField, TextField } from '../../ui/fields.jsx';
import { useLoaded } from '../../ui/useLoaded.js';
import { DataFrom, Key, Service, TestNow } from './Service.jsx';
import { useConnection } from './useConnection.js';
import { FreeService } from './Ways.jsx';

// Keys that are stored and that no chosen service uses. Nothing on the mirror is hidden.
const OtherKeys = ({ names }) => {
  const { connections: t } = useTexts();
  const { secrets } = useSettings();
  const stored = names.filter((name) => secrets[name]);
  const box = useRef(null);
  const before = useRef({ count: 0, head: null });
  // A key that is removed goes away with its buttons. The keyboard goes on at the head of the row.
  useEffect(() => {
    const { count, head } = before.current;
    if (stored.length < count && document.activeElement === document.body) head.focus();
    before.current = { count: stored.length, head: box.current?.closest('li').querySelector('h3 > button') ?? head };
  }, [stored.length]);
  if (!stored.length) return null;
  return (
    <div ref={box}>
      <More label={t.key.others}>
        <p className="text-small text-soft">{t.key.othersHelp}</p>
        {stored.map((name) => {
          const isOwn = name === 'ai.custom';
          const service = t.choices.provider[name.split('.')[1]];
          return <Key key={name} name={name} service={isOwn ? t.key.ownServer : service} label={service} fields={isOwn ? ['address'] : []} canBeEmpty={isOwn} />;
        })}
      </More>
    </div>
  );
};

// ---- Weather ----

const WEATHER = '/services/weather/provider';
const WEATHER_KEY = 'weather.openweathermap';

const Weather = () => {
  const { connections: t } = useTexts();
  const { draft, saved } = useSettings();
  const connection = useConnection('weather');
  const { provider } = draft.services.weather;
  const isOther = provider !== saved.services.weather.provider;
  const needsKey = provider === 'openweathermap';
  const name = t.choices.provider[provider];
  return (
    <Service id="weather" icon={CloudSun} title={name} sub={t.about[provider]} isOther={isOther}>
      <SelectField path={WEATHER} options={['open-meteo', 'openweathermap'].map((id) => [id, t.choices.provider[id]])} help={needsKey ? t.weather.onlyNow : undefined} />
      {needsKey ? <Key name={WEATHER_KEY} service={name} connection={isOther ? null : connection} /> : <OtherKeys names={[WEATHER_KEY]} />}
      <TestNow id="weather" name={name} />
      <DataFrom id={provider} />
    </Service>
  );
};

// ---- AI ----

const LLM = '/services/llm';
const PROVIDERS = ['anthropic', 'openai', 'google', 'custom'];
const OTHER = ' other'; // no model is called like this
const askForModels = () => api.get('/llm/providers', { isByItself: true });
const askForNotice = () => api.get('/llm/notice', { isByItself: true });

// OpenAI takes models away. The mirror replaces them by itself, and here somebody can choose for good.
const ModelNotice = () => {
  const { connections: { ai: t }, format } = useTexts();
  const { draft, savedTimes, secrets } = useSettings();
  const { provider, model } = draft.services.llm;
  const { data: notice } = useLoaded(askForNotice, `${savedTimes} ${Boolean(secrets['ai.openai'])}`);
  const sentence = t.notice[notice?.state];
  if (!sentence || provider !== 'openai' || model !== notice.model) return null;
  const { replacement, lastDay } = notice;
  return (
    <Notice tone="amber" icon={TriangleAlert} action={<Button onClick={() => settings.set(`${LLM}/model`, replacement)}>{t.take(replacement)}</Button>}>
      {sentence({ model, replacement, day: lastDay ? format.day(lastDay) : '' })}
    </Notice>
  );
};

const Model = ({ suggestions }) => {
  const { connections: { ai: t } } = useTexts();
  const { model } = useSettings().draft.services.llm;
  const [isTyping, setIsTyping] = useState(false);
  const path = `${LLM}/model`;
  if (!suggestions.length) return <TextField path={path} autoCapitalize="none" spellCheck={false} />;
  const own = suggestions.some(({ id }) => id === model) || !model ? [] : [[model, model]];
  const options = [...suggestions.map(({ id }) => [id, t.models[id] ? `${id}, ${t.models[id]}` : id]), ...own, [OTHER, t.otherModel]];
  const choose = (id) => {
    setIsTyping(id === OTHER);
    if (id !== OTHER) settings.set(path, id);
  };
  return (
    <>
      <SelectField path={path} options={options} help={t.modelHelp} value={isTyping ? OTHER : model} onChange={choose} />
      {isTyping && <TextField label={t.modelName} value={model} onChange={(name) => settings.set(path, name)} autoCapitalize="none" spellCheck={false} />}
    </>
  );
};

const Ai = () => {
  const { connections: t } = useTexts();
  const { draft, saved, secrets } = useSettings();
  const connection = useConnection('ai');
  const { data } = useLoaded(askForModels);
  const { provider, model } = draft.services.llm;
  const isOther = provider !== saved.services.llm.provider;
  const isOwn = provider === 'custom';
  // The mirror only stores the address of a server that has answered, and that needs a model that it knows. No list has one.
  const isTooEarly = isOwn && !secrets['ai.custom'] && (isOther || !model || model !== saved.services.llm.model);
  const name = t.choices.provider[provider];
  const suggestions = data?.providers[provider]?.models ?? [];
  // A model of one service is none of another one.
  const choose = (id) => settings.change((tree) => {
    const next = id === saved.services.llm.provider ? saved.services.llm.model : data?.providers[id]?.models[0]?.id ?? '';
    return setAt(setAt(tree, `${LLM}/provider`, id), `${LLM}/model`, next);
  });
  return (
    <Service id="ai" icon={Sparkles} title={name} isOther={isOther} words={{ off: t.aiOff, ...(isOwn ? { no_key: t.notConnected } : {}) }}>
      <ModelNotice />
      <SelectField path={`${LLM}/provider`} options={PROVIDERS.map((id) => [id, t.choices.provider[id]])} value={provider} onChange={choose} />
      {isOwn && <Model suggestions={suggestions} />}
      {isTooEarly
        ? <p className="text-small text-soft">{t.ai.modelFirst}</p>
        : <Key name={`ai.${provider}`} service={isOwn ? t.key.ownServer : name} connection={isOther ? null : connection} fields={isOwn ? ['address'] : []} canBeEmpty={isOwn} />}
      {!isOwn && <Model key={provider} suggestions={suggestions} />}
      <NumberField path={`${LLM}/timeoutSeconds`} min={10} max={180} unit={t.ai.seconds} />
      <TestNow id="ai" name={name} />
      <p><OpenLink to="brief">{t.ai.toBrief}</OpenLink></p>
      <OtherKeys names={PROVIDERS.filter((id) => id !== provider && secrets[`ai.${id}`]).map((id) => `ai.${id}`)} />
    </Service>
  );
};

export const WeatherAndAi = () => {
  const { connections: { cards } } = useTexts();
  return (
    <Card title={cards.weatherAndAi}>
      <List label={cards.weatherAndAi}>
        <Weather />
        <Ai />
      </List>
    </Card>
  );
};

export const FreeServices = () => {
  const { connections: { cards } } = useTexts();
  return (
    <Card title={cards.free}>
      <List label={cards.free}>
        <FreeService id="brightSky" icon={TriangleAlert} />
        <FreeService id="openHolidays" icon={CalendarHeart} />
      </List>
    </Card>
  );
};
