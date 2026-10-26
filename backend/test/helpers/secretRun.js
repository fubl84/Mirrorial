const { extractCases, sanitizeCases, sourceCases } = require('./secretCases');

// Runs every secret/source case through the given functions and returns plain data. Used by the snapshot
// recording and by the test, so both always do exactly the same thing.
//
// The config cases are passed through normalizeConfig first, exactly as in the app: saveConfig and readConfig
// only ever hand normalized configs to these functions (a raw one has no services.transport / services.routing).
const runAll = ({
  extractSecretsFromConfig, sanitizeConfigForClient, normalizeCalendarSource, sanitizeCalendarSourcesForClient, attachCalendarSourceStatuses,
  normalizeConfig,
}) => {
  const attempt = (fn) => {
    try {
      return fn();
    } catch (error) {
      return { throws: error.constructor.name };
    }
  };
  const copy = (value) => JSON.parse(JSON.stringify(value));
  // `raw` cases deliberately skip normalization to pin what happens with a config that is NOT in the usual shape.
  const prepared = (entry) => (entry.raw ? copy(entry.config) : normalizeConfig(copy(entry.config)));

  return {
    extract: Object.fromEntries(Object.entries(extractCases).map(([name, entry]) => [
      name,
      attempt(() => extractSecretsFromConfig(prepared(entry), copy(entry.secrets))),
    ])),
    sanitize: Object.fromEntries(Object.entries(sanitizeCases).map(([name, entry]) => [
      name,
      attempt(() => sanitizeConfigForClient(prepared(entry), copy(entry.secrets))),
    ])),
    sources: {
      normalize: sourceCases.normalize.map((source, index) => attempt(() => normalizeCalendarSource(copy(source), index))),
      client: attempt(() => sanitizeCalendarSourcesForClient(copy(sourceCases.clientSources.sources), copy(sourceCases.clientSources.secrets))),
      statuses: attempt(() => attachCalendarSourceStatuses(copy(sourceCases.statuses.safe), copy(sourceCases.statuses.cache))),
    },
  };
};

module.exports = { runAll };
