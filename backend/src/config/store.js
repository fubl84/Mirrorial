// The settings in the shape of version 1, for everything in the backend that still reads it (live/, brief/, travel/). It is only
// made in memory: settings/store.js is what reads and writes the files. The last reader of the old shape takes this file with it.

const { calendarOf } = require('../settings/secrets');
const { pasteAll } = require('../settings/sections');
const { normalizeConfig } = require('../settings/version1');
const { normalizeHousehold } = require('./household');

// Version 1 has one set of settings for each kind of part: the ones of the first part on the mirror.
const settingsByType = ({ modules, layouts }) => {
  const onMirror = Object.values(layouts).flatMap(({ places }) => places).flatMap(({ id }) => [id, ...(modules[id].config.pages ?? []).map((page) => page.id)]);
  const all = [...onMirror, ...Object.keys(modules)].map((id) => modules[id]);
  return Object.fromEntries(all.reverse().map(({ type, config }) => [type, config]));
};

const oldSecretsOf = (secrets, { provider }) => {
  const key = (field, name) => (secrets[name]?.value ? { [field]: secrets[name].value } : {});
  return {
    google: key('clientSecret', 'google.clientSecret'),
    llm: key('apiKey', `ai.${provider}`),
    transport: key('apiKey', 'flights.aviationstack'),
    routing: { ...key('apiKey', 'routes.openrouteservice'), ...key('googleRoutesApiKey', 'routes.google') },
    calendarSources: Object.fromEntries(Object.keys(secrets).filter(calendarOf).map((name) => [calendarOf(name), key('password', name)])),
  };
};

const oldConfigOf = ({ values, secrets }, forDisplay) => {
  const {
    system, theme, festive, modules, layouts, services: { google, context, llm, travel, weather, calendars },
  } = pasteAll({}, values);
  const { gridLayouts } = forDisplay({ system, theme, festive, modules, layouts });
  const byType = settingsByType({ modules, layouts });
  const { address: url = '', value: token = '' } = secrets.homeAssistant ?? {};
  return normalizeConfig({
    system,
    theme,
    festive,
    services: {
      google,
      context,
      llm: { ...llm, baseUrl: secrets[`ai.${llm.provider}`]?.address ?? '' },
      // The master switch is gone: every service has its own state.
      travel: { ...travel, enabled: true, routingBaseUrl: secrets['routes.openrouteservice']?.address ?? '' },
    },
    gridLayouts,
    moduleSettings: {
      ...byType,
      weather: { ...byType.weather, provider: weather.provider },
      calendar: { ...byType.calendar, calendarColors: calendars.colors },
      daily_brief: { maxItems: context.maxLines },
      home_assistant: { ...byType.home_assistant, url, token },
    },
  });
};

//   settings   settings/store.js
const createConfigStore = ({ settings, loadForDisplay }) => {
  const { commit, read } = settings;

  const readConfig = async () => oldConfigOf(await read(), await loadForDisplay());
  const readSecrets = async () => {
    const { values, secrets } = await read();
    return oldSecretsOf(secrets, values.connections.services.llm);
  };
  const readHousehold = async () => (await read()).values.people.household;
  const readSecret = async (name) => (await read()).secrets[name] ?? null;

  // The answers and rules of the brief. `change` gets and gives a config of version 1.
  const changeRules = async (change) => {
    const forDisplay = await loadForDisplay();
    await commit(({ values, secrets }) => {
      const { eventHintRules, rules } = normalizeConfig(change(oldConfigOf({ values, secrets }, forDisplay))).services.context;
      return { values: { rules: { services: { context: { eventHintRules, rules } } } } };
    }, { isAnswer: true });
  };
  const changeHousehold = (change) => commit(({ values: { people } }) => ({
    values: { people: { ...people, household: normalizeHousehold(change(people.household)) } },
  }), { isAnswer: true });

  return {
    changeHousehold, changeRules, readConfig, readHousehold, readSecret, readSecrets,
  };
};

module.exports = { createConfigStore };
