// Reads and writes config.json, household.json and secrets.json.

const fs = require('fs-extra');
const { bindSecretsToEndpoints, sameUrlOrigin } = require('../security');
const { restoreHomeAssistantToken } = require('../security/haToken');
const { writeJsonFileAtomic } = require('../runtime/atomicWrite');
const { readJsonIfExists } = require('../runtime/files');
const { createQueue } = require('../runtime/queue');
const { clone, normalizeConfig, validateConfigForSave } = require('../settings/version1');
const { resolveStoredPlace } = require('../travel/geocode');
const { normalizeHousehold, updateHousehold } = require('./household');
const { extractSecretsFromConfig, sanitizeConfigForClient } = require('./secrets');

const createConfigStore = ({ paths, ensureRuntimePaths, readGeocodeCache, writeGeocodeCache }) => {
  const ensureConfig = async () => {
    if (!await fs.pathExists(paths.config)) {
      await fs.copy(paths.configExample, paths.config);
    }
  };

  const readConfig = async () => {
    await ensureConfig();
    const rawConfig = await fs.readJson(paths.config);
    return normalizeConfig(rawConfig);
  };

  const readSecrets = async () => {
    const secrets = await readJsonIfExists(paths.secrets, {});
    const section = (name) => (secrets?.[name] && typeof secrets[name] === 'object' ? secrets[name] : {});
    return {
      google: section('google'),
      llm: section('llm'),
      transport: section('transport'),
      routing: section('routing'),
      calendarSources: section('calendarSources'),
    };
  };

  const writeSecrets = async (secrets) => {
    await ensureRuntimePaths();
    await writeJsonFileAtomic(paths.secrets, secrets, { spaces: 2, mode: 0o600 });
    await fs.chmod(paths.secrets, 0o600).catch(() => {});
  };

  // One change of config.json at a time: a settings page that is being saved must not undo an answer that is being saved.
  //   change  (stored config) -> the new one
  const configInTurn = createQueue();
  const saveConfig = (change) => configInTurn(async () => {
    const [storedSecrets, previousConfig] = await Promise.all([readSecrets(), readConfig()]);
    const nextConfig = validateConfigForSave(normalizeConfig(change(clone(previousConfig))));
    // Stored keys/tokens only stay valid for the endpoint they were entered for.
    const currentSecrets = bindSecretsToEndpoints({ previousConfig, nextConfig, secrets: storedSecrets });
    restoreHomeAssistantToken(nextConfig, previousConfig, sameUrlOrigin);
    const { config, secrets } = extractSecretsFromConfig(nextConfig, currentSecrets);
    await writeSecrets(secrets);
    await writeJsonFileAtomic(paths.config, config, { spaces: 2, mode: 0o600 });
    await fs.chmod(paths.config, 0o600).catch(() => {});
    return sanitizeConfigForClient(config, secrets);
  });

  const readHousehold = async () => normalizeHousehold(await readJsonIfExists(paths.household, {}));

  const writeHousehold = async (household) => {
    await writeJsonFileAtomic(paths.household, household, { spaces: 2, mode: 0o600 });
    await fs.chmod(paths.household, 0o600).catch(() => {});
    return household;
  };

  // One change of household.json at a time, for the same reason as with config.json.
  const householdInTurn = createQueue();
  const changeHousehold = (change) => householdInTurn(async () => writeHousehold(normalizeHousehold(change(await readHousehold()))));

  const saveHousehold = (rawHousehold) => householdInTurn(async () => {
    const household = updateHousehold(await readHousehold(), rawHousehold);
    const geocodeCache = await readGeocodeCache();

    household.home = await resolveStoredPlace(household.home, geocodeCache);
    household.members = await Promise.all(household.members.map(async (member) => ({
      ...member,
      places: {
        work: await resolveStoredPlace(member.places?.work || {}, geocodeCache),
        school: await resolveStoredPlace(member.places?.school || {}, geocodeCache),
      },
    })));
    household.savedPlaces = await Promise.all(household.savedPlaces.map(async (place) => {
      const resolvedPlace = await resolveStoredPlace({
        label: place.name || '',
        address: place.address || '',
        location: place.location || null,
      }, geocodeCache);

      return {
        ...place,
        name: place.name || resolvedPlace.label || '',
        address: resolvedPlace.address || '',
        location: resolvedPlace.location || null,
      };
    }));

    await ensureRuntimePaths();
    await writeGeocodeCache(geocodeCache);
    return writeHousehold(household);
  });

  return { changeHousehold, ensureConfig, readConfig, readHousehold, readSecrets, saveConfig, saveHousehold, writeSecrets };
};

module.exports = { createConfigStore };
