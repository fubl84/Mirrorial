// What the family told the mirror about an entry (the type EntryRule of brief/entryRules.js), as it is stored in
// config.json. Only what the brief can use is kept.

const { safeTimeZone } = require('../time/zone');
const { TRAVEL_MODES } = require('./household');

const MAX_EARLY = 480; // minutes
// 'list' is a word of the old lists that was changed, or deleted and brought back. A keyword stays in its profile.
const STORED_ORIGINS = ['answer', 'list'];

const textOf = (value) => (typeof value === 'string' ? value.trim() : '');
const textsIn = (value) => (Array.isArray(value) ? value.map(textOf).filter(Boolean) : []);

const matchOf = (match) => {
  if (!match || typeof match !== 'object') return null;
  const title = textOf(match.title);
  switch (match.scope) {
    case 'entry': return textOf(match.id) && textOf(match.start) ? { scope: 'entry', id: textOf(match.id), title, start: textOf(match.start) } : null;
    case 'series': return textOf(match.uid) ? { scope: 'series', uid: textOf(match.uid), title } : null;
    case 'words': return textsIn(match.words).length ? { scope: 'words', words: textsIn(match.words) } : null;
    default: return null;
  }
};

// false = not a journey. A clock is only shown for a zone that exists.
const journeyOf = (journey) => {
  if (journey === false) return false;
  const to = textOf(journey?.to);
  const zone = textOf(journey?.zone);
  return to ? { to, zone: safeTimeZone(zone) === zone ? zone : '' } : null;
};

const READ = {
  people: (value) => (textsIn(value).length ? textsIn(value) : null),
  nobody: (value) => value === true || null,
  tentative: (value) => value === true || null,
  hide: (value) => value === true || null,
  pin: (value) => value === true || null,
  skip: (value) => value === true || null,
  placeId: (value) => textOf(value) || null,
  place: (value) => textOf(value) || null,
  bring: (value) => textOf(value) || null,
  early: (value) => (Number.isFinite(value) && value >= 0 ? Math.min(MAX_EARLY, Math.round(value)) : null),
  mode: (value) => (TRAVEL_MODES.includes(value) ? value : null),
  outdoor: (value) => value === true || null,
  routine: (value) => (typeof value === 'boolean' ? value : null),
  journey: journeyOf,
  note: (value) => textOf(value) || null,
};

// -> EntryRule, or null when nobody can say which entries it is about.
const normalizeEntryRule = (rule, fallbackId) => {
  const match = matchOf(rule.match);
  const says = Object.entries(READ).map(([field, read]) => [field, read(rule[field])]).filter(([, value]) => value !== null);
  return match && {
    id: textOf(rule.id) || fallbackId,
    origin: STORED_ORIGINS.includes(rule.origin) ? rule.origin : 'manual',
    createdAt: textOf(rule.createdAt),
    enabled: rule.enabled !== false,
    match,
    ...Object.fromEntries(says),
  };
};

module.exports = { normalizeEntryRule };
