// How the ten services are doing, and the one test for all of them.
//
// What a service said last stands where it is asked: live/poller.js, travel/items.js, brief/reader.js, weather/service.js and
// the calendars. Nobody remembers Home Assistant, because the wall talks to it by itself, so this file asks and remembers it.

const { fieldsForModel } = require('../brief/gate');
const { buildGoogleTokenStatus } = require('../google/account');
const { buildGoogleCalendarErrorSource } = require('../google/calendars');
const { PublicError } = require('../security/errors');
const { testSecret } = require('../settings/secretTests');

const MIN = 60 * 1000;
const ASK_HOME_ASSISTANT_EVERY = 5 * MIN;
const FIRST_ANSWER_WITHIN = 1500; // the page waits for it once
const SHORTEST_REFRESH = 5 * MIN; // of the ways, as in travel/items.js

const CALENDAR_LIST = 'https://www.googleapis.com/calendar/v3/users/me/calendarList';

//   way   how travel/items.js calls it
const WITH_KEY = {
  googleRoutes: { secret: 'routes.google', way: 'google_routes', isUsed: ({ travel }) => travel.googleRoutesEnabled },
  openRouteService: { secret: 'routes.openrouteservice', way: 'openrouteservice', isUsed: ({ travel }) => travel.routingProvider === 'openrouteservice' },
  aviationStack: { secret: 'flights.aviationstack', isUsed: ({ travel }) => travel.transportProvider === 'aviationstack' },
};
const WITHOUT_KEY = ['transitous', 'brightSky', 'openHolidays'];
const IDS = ['googleRoutes', 'openRouteService', 'transitous', 'aviationStack', 'googleCalendar', 'homeAssistant', 'weather', 'ai', 'brightSky', 'openHolidays'];

const isoOf = (time) => (Number.isFinite(time) ? new Date(time).toISOString() : null);
const newest = (times) => Math.max(-Infinity, ...times.filter(Number.isFinite));

const resting = (state, lastAnswerAt = NaN) => ({ state, code: null, lastAnswerAt: isoOf(lastAnswerAt) });
// What happened last counts. An answer takes the failure before it away, so in the same moment the failure is the later one.
//   answers   when it answered, in milliseconds
//   failures  [{ code, at }]
const settle = (answers, failures) => {
  const lastAnswer = newest(answers);
  const lastFailure = newest(failures.map(({ at }) => at));
  if (lastFailure < lastAnswer) return resting('works', lastAnswer);
  if (lastFailure === -Infinity) return resting('not_asked');
  return { state: 'problem', code: failures.find(({ at }) => at === lastFailure).code, lastAnswerAt: isoOf(lastAnswer) };
};

// Of a live source. A key that was refused is only a problem while it is the one that is stored.
const ofSource = ({ state, key, error, lastAnswerAt }) => ({
  answers: [lastAnswerAt],
  failures: error && (error.kind !== 'auth' || key === 'none' || state === 'key_refused') ? [{ code: error.kind, at: error.at }] : [],
});

// Of the ways on the wall. How long a way has failed is not known, only that it is asked again after `refresh`. So an answer
// that is younger than that counts more.
const ofWays = (way, { updatedAt, items }, { refresh, since }) => {
  const mine = items.filter(({ service }) => way && service === way);
  const answers = mine.map(({ fetchedAt }) => Date.parse(fetchedAt));
  const failed = mine.find(({ code }) => code && code !== 'not_found');
  const at = Date.parse(updatedAt);
  const isOver = answers.some(Number.isFinite) || !(at > since); // of the key before
  return { answers, failures: failed && !isOver ? [{ code: failed.code, at: Math.max(at - refresh, since) }] : [] };
};

const createConnections = ({
  briefService, getGoogleSettings, getStoredGoogleAccount, loadCalendarCache, readTravelTimeDebug, settings, syncCalendarData, weather, withGoogleClient, now = Date.now,
}) => {
  const outcomes = {}; // id -> { answeredAt, failure: { code, at } | null }, of the tests of this file
  const keys = {}; // id -> { key, since }, `since` is -Infinity for the first one that was seen

  // Another key is another beginning.
  const sinceWhen = (id, { value = '', address = '' } = {}) => {
    const key = `${address}\n${value}`;
    if (keys[id]?.key !== key) {
      keys[id] = { key, since: keys[id] ? now() : -Infinity };
      delete outcomes[id];
    }
    return keys[id].since;
  };
  const note = (id, code) => {
    outcomes[id] = code ? { answeredAt: outcomes[id]?.answeredAt, failure: { code, at: now() } } : { answeredAt: now(), failure: null };
    return code;
  };
  const ofTests = (id) => ({ answers: [outcomes[id]?.answeredAt], failures: outcomes[id]?.failure ? [outcomes[id].failure] : [] });
  const settleAll = (...all) => settle(all.flatMap(({ answers }) => answers), all.flatMap(({ failures }) => failures));

  // -> the code of what is wrong, or null
  const askWithKey = (name, secret, values) => testSecret(name, secret, values).then(() => null, ({ code }) => code || 'format');

  // ---- one service after the other ----

  const withKey = (id, { values, secrets, sources, ways }) => {
    const { secret, way, isUsed } = WITH_KEY[id];
    const { travel } = values.connections.services;
    const source = sources.find((one) => one.id === id);
    const since = sinceWhen(id, secrets[secret]);
    if (!secrets[secret]?.value) return resting('no_key');
    if (!isUsed({ travel })) return resting('key_unused', source?.lastAnswerAt);
    const { answers, failures } = source ? ofSource(source) : { answers: [], failures: [] };
    return settleAll(
      { answers, failures: failures.filter(({ at }) => at >= since) },
      ofWays(way, ways, { refresh: Math.max(SHORTEST_REFRESH, travel.refreshMinutes * MIN), since }),
    );
  };

  // Nobody can switch these on or off. Without a train in the calendar there is nothing to ask.
  const withoutKey = (id, { sources }) => {
    const source = sources.find((one) => one.id === id);
    if (!source) return resting('not_asked');
    const state = settleAll(ofSource(source));
    return state.state === 'not_asked' && source.nextPollAt === null ? resting('off') : state;
  };

  const ai = ({ values, secrets, sources }) => {
    const { llm } = values.connections.services;
    const { enabled, privacyMode } = values.brief.services.llm;
    const { value: key = '', address: baseUrl = '' } = secrets[`ai.${llm.provider}`] ?? {};
    const source = sources.find((one) => one.id === 'model');
    if (!key && llm.provider !== 'custom') return resting('no_key');
    if (!fieldsForModel({ enabled, privacyMode, provider: llm.provider, baseUrl }).length) return resting(key ? 'key_unused' : 'off');
    if (!source) return resting('not_asked');
    // It knows for which settings it has failed.
    const isWaiting = ['key_refused', 'waiting'].includes(source.state);
    return settle([source.lastAnswerAt], isWaiting && source.error ? [{ code: source.error.kind, at: source.error.at }] : []);
  };

  const googleCalendar = async () => {
    const [account, { settings: client }, cache] = await Promise.all([getStoredGoogleAccount(), getGoogleSettings(), loadCalendarCache()]);
    const source = cache.sources.find(({ id }) => id === 'google');
    if (account ? !client.clientId || !client.clientSecret : !source) return resting('no_key');
    const lastSuccess = Date.parse(source?.lastSuccessAt);
    if (!account || buildGoogleTokenStatus(account).needsReconnect) return { state: 'problem', code: 'signed_out', lastAnswerAt: isoOf(lastSuccess) };
    const code = source?.reconnectRequired ? 'signed_out' : source?.code || 'format';
    return settleAll(
      { answers: [lastSuccess], failures: source?.status === 'error' ? [{ code, at: Date.parse(cache.syncedAt) }] : [] },
      ofTests('googleCalendar'),
    );
  };

  let asking = null;
  const askHomeAssistant = (secret, values) => {
    asking ??= askWithKey('homeAssistant', secret, values).then((code) => {
      if (keys.homeAssistant?.key === `${secret.address}\n${secret.value}`) note('homeAssistant', code);
      return code;
    }).finally(() => { asking = null; });
    return asking;
  };
  // Only while somebody looks at a page. A refused key is asked once: Home Assistant takes it for an attempt to break in.
  const homeAssistant = async ({ values, secrets }) => {
    const secret = secrets.homeAssistant;
    sinceWhen('homeAssistant', secret);
    if (!secret?.value || !secret.address) return resting('no_key');
    const { answeredAt, failure } = outcomes.homeAssistant ?? {};
    if (failure?.code !== 'auth' && now() - newest([answeredAt, failure?.at]) >= ASK_HOME_ASSISTANT_EVERY) {
      const answer = askHomeAssistant(secret, values);
      if (!outcomes.homeAssistant) {
        let timer;
        await Promise.race([answer, new Promise((resolve) => { timer = setTimeout(resolve, FIRST_ANSWER_WITHIN); })]);
        clearTimeout(timer);
      }
    }
    return settleAll(ofTests('homeAssistant'));
  };

  // ---- for the routes ----

  const read = async () => {
    const [{ values, secrets }, sources, ways] = await Promise.all([
      settings.read(),
      briefService.sources().catch(() => []), // it has said in the log why there is no brief
      readTravelTimeDebug(),
    ]);
    const all = { values, secrets, sources, ways };
    const stateOf = (id) => {
      if (WITH_KEY[id]) return withKey(id, all);
      if (WITHOUT_KEY.includes(id)) return withoutKey(id, all);
      return { googleCalendar, homeAssistant, ai, weather: weather.state }[id](all);
    };
    return Promise.all(IDS.map(async (id) => ({ id, ...await stateOf(id) })));
  };

  // A small question to the account. When it answers again, the calendars are read too.
  const testGoogle = async () => {
    const found = await withGoogleClient().then((client) => client ?? { code: 'key_missing' }, (error) => ({ code: buildGoogleCalendarErrorSource(error).code }));
    if (found.code) return found.code;
    const code = await found.client.request({ url: CALENDAR_LIST, params: { maxResults: 1 } }).then(() => null, (error) => buildGoogleCalendarErrorSource(error).code);
    const { sources } = await loadCalendarCache();
    if (!code && sources.some(({ id, status }) => id === 'google' && status === 'error')) {
      syncCalendarData().catch((error) => console.error('Calendar sync failed:', error.message));
    }
    return note('googleCalendar', code);
  };

  // The brief counts what it asks, and an answer ends its waiting. It only knows a service that is switched on.
  const testUsed = async (id) => {
    const { works, error } = await briefService.testSource(id) ?? { works: false, error: 'format' };
    return works ? null : error;
  };

  const ask = async (id, { values, secrets }) => {
    if (id === 'weather') return (await weather.test()).code;
    if (id === 'googleCalendar') return testGoogle();
    if (id === 'homeAssistant') return askHomeAssistant(secrets.homeAssistant, values);
    if (WITHOUT_KEY.includes(id)) return testUsed(id);
    const { services } = values.connections;
    const name = id === 'ai' ? `ai.${services.llm.provider}` : WITH_KEY[id].secret;
    const isUsed = id === 'ai' ? (await briefService.sources()).some((source) => source.id === 'model') : WITH_KEY[id].isUsed(services);
    return isUsed ? testUsed(id === 'ai' ? 'model' : id) : askWithKey(name, secrets[name] ?? { value: '', address: '' }, values);
  };

  // -> { works, code, connection }
  const test = async (id) => {
    if (!IDS.includes(id)) throw new PublicError('There is no such service.', 404, 'no_such_service');
    const find = async () => (await read()).find((one) => one.id === id);
    if ((await find()).state === 'no_key') throw new PublicError('There is no key for this service.', 422, 'key_missing');
    const code = await ask(id, await settings.read());
    return { works: !code, code, connection: await find() };
  };

  return { read, test };
};

module.exports = { createConnections };
