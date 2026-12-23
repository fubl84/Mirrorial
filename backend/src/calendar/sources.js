// The calendars by link: the list in calendar-sources.json, their passwords in secrets.json.

const fs = require('fs-extra');
const { PublicError, assertSafeOutboundUrl } = require('../security');
const { normalizeCalendarSource, sanitizeCalendarSourcesForClient } = require('../config/secrets');
const { writeJsonFileAtomic } = require('../runtime/atomicWrite');
const { readJsonIfExists } = require('../runtime/files');
const { clone } = require('../settings/version1');

const createCalendarSources = ({ paths, ensureRuntimePaths, readSecrets, writeSecrets }) => {
  const readCalendarSources = async () => {
    const raw = await readJsonIfExists(paths.calendarSources, { sources: [] });
    const sources = Array.isArray(raw.sources) ? raw.sources : [];
    return {
      sources: sources.map((source, index) => normalizeCalendarSource(source, index)),
    };
  };

  const saveCalendarSources = async (rawSources) => {
    const currentSecrets = await readSecrets();
    const sourceList = Array.isArray(rawSources?.sources) ? rawSources.sources : [];
    const normalizedSources = sourceList.map((source, index) => normalizeCalendarSource(source, index));
    // Validate on save only; reading stored sources must never throw and block the sync loop.
    normalizedSources.forEach((source) => {
      if (!source.url) {
        return;
      }
      try {
        assertSafeOutboundUrl(source.url.replace(/^webcal:\/\//i, 'https://'), `Calendar URL "${source.name || source.url}"`);
      } catch (error) {
        throw new PublicError(error.message, 400, 'address');
      }
    });
    const nextSecrets = clone(currentSecrets);
    nextSecrets.calendarSources = nextSecrets.calendarSources || {};

    normalizedSources.forEach((source) => {
      const incomingPassword = typeof sourceList.find((entry) => `${entry?.id || ''}` === source.id)?.password === 'string'
        ? sourceList.find((entry) => `${entry?.id || ''}` === source.id).password.trim()
        : '';
      if (!nextSecrets.calendarSources[source.id]) {
        nextSecrets.calendarSources[source.id] = {};
      }
      if (incomingPassword) {
        nextSecrets.calendarSources[source.id].password = incomingPassword;
      }
    });

    const knownIds = new Set(normalizedSources.map((source) => source.id));
    Object.keys(nextSecrets.calendarSources || {}).forEach((sourceId) => {
      if (!knownIds.has(sourceId)) {
        delete nextSecrets.calendarSources[sourceId];
      }
    });

    await writeSecrets(nextSecrets);
    await ensureRuntimePaths();
    await writeJsonFileAtomic(paths.calendarSources, { sources: normalizedSources }, { spaces: 2, mode: 0o600 });
    await fs.chmod(paths.calendarSources, 0o600).catch(() => {});

    return sanitizeCalendarSourcesForClient({ sources: normalizedSources }, nextSecrets);
  };

  return { readCalendarSources, saveCalendarSources };
};

module.exports = { createCalendarSources };
