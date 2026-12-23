// The settings in the shape of version 1, for everything in the backend that still reads it (live/, brief/, travel/), and for
// the old routes. It is only made in memory: settings/store.js is what reads and writes the files. The last reader of the old
// shape takes this file with it.

const { isDeepStrictEqual } = require('node:util');
const { isObject } = require('../runtime/jsonStore');
const { bindSecretsToEndpoints, sameUrlOrigin } = require('../security');
const { restoreHomeAssistantToken } = require('../security/haToken');
const { calendarOf, readSecretsFile } = require('../settings/secrets');
const { cutAll, pasteAll } = require('../settings/sections');
const { withSpots } = require('../settings/spots');
const { clone, normalizeConfig, validateConfigForSave } = require('../settings/version1');
const { normalizeHousehold, updateHousehold } = require('./household');
const { extractSecretsFromConfig, sanitizeConfigForClient } = require('./secrets');

// ---- version 2 -> version 1 ----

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

// ---- a change in the old shape -> version 2 ----

// Lays what is different between `from` and `to` over what is stored. So a page that does not know the new settings, and a
// conversion that is not exact, change nothing that they were not asked to change.
const withDifference = (stored, from, to) => {
  if (isDeepStrictEqual(from, to)) return stored;
  if (![stored, from, to].every(isObject)) return to;
  const names = [...new Set([...Object.keys(stored), ...Object.keys(to)])]
    .filter((name) => name in to || !(name in from));
  return Object.fromEntries(names.map((name) => [name, withDifference(stored[name], from[name], to[name])]));
};

//   settings     settings/store.js
//   toVersion2   settings/migrate.js
const createConfigStore = ({
  settings, loadForDisplay, toVersion2, readGeocodeCache, writeGeocodeCache,
}) => {
  const { commit, read } = settings;

  const readConfig = async () => oldConfigOf(await read(), await loadForDisplay());
  const readSecrets = async () => {
    const { values, secrets } = await read();
    return oldSecretsOf(secrets, values.connections.services.llm);
  };
  const readHousehold = async () => (await read()).values.people.household;
  const readSecret = async (name) => (await read()).secrets[name] ?? null;

  //   change    (config of version 1) -> the new one. Keys that somebody typed may be in it
  //   options   of commit()
  const saveConfig = async (change, options) => {
    const forDisplay = await loadForDisplay();
    let answer = null;
    await commit((stored) => {
      const previousConfig = oldConfigOf(stored, forDisplay);
      const old = { config: previousConfig, secrets: oldSecretsOf(stored.secrets, previousConfig.services.llm) };
      const nextConfig = validateConfigForSave(normalizeConfig(change(clone(previousConfig))));
      // Stored keys/tokens only stay valid for the endpoint they were entered for.
      const currentSecrets = bindSecretsToEndpoints({ previousConfig, nextConfig, secrets: old.secrets });
      restoreHomeAssistantToken(nextConfig, previousConfig, sameUrlOrigin);
      const next = extractSecretsFromConfig(nextConfig, currentSecrets);
      answer = sanitizeConfigForClient(next.config, next.secrets);

      const [from, to] = [old, next].map(({ config, secrets }) => {
        const files = toVersion2({ config: clone(config), household: {}, sources: { sources: [] }, secrets: clone(secrets), calendarCache: {} });
        return { values: cutAll(files.config), secrets: readSecretsFile(files.secrets) };
      });
      return { values: withDifference(stored.values, from.values, to.values), secrets: withDifference(stored.secrets, from.secrets, to.secrets) };
    }, options);
    return answer;
  };

  const changePeople = async (change, options) => {
    const { values } = await commit(({ values: { people } }) => ({
      values: { people: { ...people, household: normalizeHousehold(change(people.household)) } },
    }), options);
    return values.people.household;
  };

  const saveHousehold = async (rawHousehold) => {
    const { people: { household: stored }, brief: { services: { llm: { privacyMode } } } } = (await read()).values;
    const household = await withSpots(updateHousehold(stored, rawHousehold), stored, { privacyMode, readGeocodeCache, writeGeocodeCache });
    return changePeople((present) => updateHousehold(present, household));
  };

  // The answers and rules of the brief. `change` gets and gives a config of version 1.
  const changeRules = async (change) => {
    const forDisplay = await loadForDisplay();
    await commit(({ values, secrets }) => {
      const { eventHintRules, rules } = normalizeConfig(change(oldConfigOf({ values, secrets }, forDisplay))).services.context;
      return { values: { rules: { services: { context: { eventHintRules, rules } } } } };
    }, { isAnswer: true });
  };
  const changeHousehold = (change) => changePeople(change, { isAnswer: true });

  return {
    changeHousehold, changeRules, readConfig, readHousehold, readSecret, readSecrets, saveConfig, saveHousehold,
  };
};

module.exports = { createConfigStore };
