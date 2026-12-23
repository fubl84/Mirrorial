// What the family told the mirror about its entries. Answers to questions, hand-made rules, the keywords in a member's
// profile and the old word lists are one thing: an EntryRule.
//
//   { id, origin: 'manual' | 'answer' | 'profile' | 'list', createdAt, enabled, match, ...what it says }
//   match: { scope: 'entry', id, title, start } | { scope: 'series', uid, title } | { scope: 'words', words }
//   says:  people, nobody, tentative, hide, pin, skip, placeId, place, bring, remind, early, mode, outdoor, routine, journey, note
//          remind: a sentence of the family that the card shows word for word
//          oldText: what an earlier version sent to an AI. It is kept for the family and never on the card

const { readOldTexts } = require('./oldTexts');
const { fold, hasPhrase } = require('./text');
const { namedIn, namesOf } = require('./who');

const STRENGTH = { words: 1, series: 2, entry: 3 };
const SAYS = ['tentative', 'hide', 'pin', 'skip', 'bring', 'remind', 'early', 'mode', 'outdoor', 'routine', 'journey'];
const SAYS_AT_ALL = [...SAYS, 'people', 'nobody', 'placeId', 'place'];
const LISTS = { alwaysShow: { pin: true }, neverShow: { hide: true }, routineHints: { routine: true } };
// The placeholder of the old keyword field. Many people typed it in.
const PLACEHOLDER = ['parent', 'kid', 'child', 'student', 'adult', 'Eltern', 'Kind', 'Schüler'].map(fold);

const seriesIdOf = (event) => event.recurringEventId || event.id;

// A rule from the editor of earlier versions has keywords instead of a match. That editor began every rule with the car, so
// "car" does not say that anybody chose it.
const fromOldRule = (old, members) => {
  const person = members.find((member) => namesOf(member).some((name) => fold(name) === fold(old.personLabel)));
  const { bring, remind, oldText } = readOldTexts(old);
  return {
    id: old.id,
    origin: 'manual',
    createdAt: '',
    enabled: old.enabled !== false,
    match: { scope: 'words', words: old.keywords || [] },
    ...(person && { people: [person.id] }),
    ...(bring && { bring }),
    ...(remind && { remind }),
    ...(old.locationAddress && { place: old.locationAddress }),
    ...(old.arriveEarlyMinutes > 0 && { early: old.arriveEarlyMinutes }),
    ...(old.transportMode !== 'car' && { mode: old.transportMode }),
    ...(old.weatherRule && old.weatherRule !== 'none' && { outdoor: true }),
    ...(oldText && { oldText }),
  };
};

const keywordRuleId = (memberId, keyword) => `profile:${memberId}:${fold(keyword).trim()}`;

// A keyword that two members share says nothing.
const fromProfiles = (members) => {
  const tags = members.flatMap((member) => (member.tags || []).map((tag) => ({ id: member.id, tag: tag.trim(), key: fold(tag).trim() })));
  return tags
    .filter(({ id, key }) => key.length > 1 && !PLACEHOLDER.includes(key) && tags.every((other) => other.key !== key || other.id === id))
    .map(({ id, tag }) => ({
      id: keywordRuleId(id, tag), origin: 'profile', createdAt: '', enabled: true, match: { scope: 'words', words: [tag] }, people: [id],
    }));
};

const listRuleId = (list, word) => `list:${list}:${fold(word)}`;
const fromLists = (rules) => Object.entries(LISTS).flatMap(([list, says]) => (rules?.[list] || []).map((word) => ({
  id: listRuleId(list, word), origin: 'list', createdAt: '', enabled: true, match: { scope: 'words', words: [word] }, ...says,
})));

// The only reader of the three places where rules are stored: services.context.eventHintRules, services.context.rules
// and household.members[].tags.
const collectRules = ({ eventHintRules = [], rules = {}, members = [] }) => [
  ...eventHintRules.map((rule) => (rule.match ? rule : fromOldRule(rule, members))),
  ...fromProfiles(members),
  ...fromLists(rules),
];

const matches = ({ origin, match }, event, calendar) => {
  // A keyword says whose entry it is only where the calendar does not.
  if (origin === 'profile' && calendar.role !== 'shared') return false;
  switch (match.scope) {
    // The title and the start find the copy of the entry in a second calendar.
    case 'entry': return match.id === event.id
      || (fold(match.title) === fold(event.title) && Date.parse(match.start) === Date.parse(event.start));
    case 'series': return match.uid === seriesIdOf(event)
      || (event.isRecurring === true && fold(match.title) === fold(event.title));
    default: return match.words.some((word) => hasPhrase(event.title, word));
  }
};

// What one rule says about the entry, or null. Words make a routine only of what repeats: a single entry with the same
// words is an exception, and those are what the mirror is for. Whatever else the rule says holds for both.
const ruleOn = (rule, event, calendar) => {
  if (rule.enabled === false || !matches(rule, event, calendar)) return null;
  if (!rule.routine || rule.match.scope !== 'words' || event.isRecurring) return rule;
  const { routine, ...rest } = rule;
  return SAYS_AT_ALL.some((field) => rest[field] !== undefined) ? rest : null;
};

// Everything the rules say about one entry, or null. Rules for different things add up. For the same thing the
// narrower one wins, then the newer one. Keywords stay apart in `profile`, because a name in the title beats them.
const applyRules = (rules, event, calendar) => {
  const hits = rules
    .map((rule) => ruleOn(rule, event, calendar))
    .filter(Boolean)
    .sort((a, b) => (STRENGTH[a.match.scope] - STRENGTH[b.match.scope]) || `${a.createdAt || ''}`.localeCompare(`${b.createdAt || ''}`));
  if (!hits.length) {
    return null;
  }
  return hits.reduce((said, rule) => {
    const next = { ...said, ids: [...said.ids, rule.id] };
    if (rule.origin === 'profile') {
      return { ...next, profile: [...(said.profile || []), ...rule.people] };
    }
    SAYS.filter((field) => rule[field] !== undefined).forEach((field) => { next[field] = rule[field]; });
    if (rule.people?.length || rule.nobody) {
      Object.assign(next, { people: rule.nobody ? undefined : rule.people, nobody: rule.nobody });
    }
    if (rule.placeId || rule.place) {
      Object.assign(next, { placeId: rule.placeId, place: rule.place });
    }
    return next;
  }, { ids: [] });
};

const ME = ['i', 'ich'];
const NOBODY = ['nobody', 'no one', 'niemand', 'keiner', 'keinen'];
const HIDE = ['hide', 'ausblenden'];
const NOT = ['not', 'nicht', 'without', 'ohne', "don't", "isn't", "doesn't"];

// Reads the user's own words for the answer form. What it cannot read it leaves out: the user sees the result before
// anything is saved.
//   owners: the member ids of the calendar's owners. "I" is only clear when there is one.
const parseAnswer = (text, { members = [], savedPlaces = [], owners = [] }) => {
  const says = (phrases) => phrases.some((phrase) => hasPhrase(text, phrase));
  const named = namedIn(text, members).map(({ member }) => member.id);
  const me = says(ME) && owners.length === 1 ? owners : [];
  const place = savedPlaces.find((saved) => [saved.name, ...(saved.tags || [])].some((name) => hasPhrase(text, name)));
  return {
    people: says(NOT) || says(NOBODY) ? [] : [...new Set([...me, ...named])],
    placeId: place?.id || '',
    nobody: says(NOBODY),
    hide: says(HIDE) && !says(NOT),
  };
};

const upsertRule = (list, rule) => (list.some((own) => own.id === rule.id)
  ? list.map((own) => (own.id === rule.id ? rule : own))
  : [...list, rule]);

// Takes a rule out of config.json. A keyword belongs to a profile: removeKeyword().
const removeRule = (config, id) => {
  const context = config.services?.context || {};
  const lists = Object.fromEntries(Object.keys(LISTS)
    .filter((list) => context.rules?.[list])
    .map((list) => [list, context.rules[list].filter((word) => listRuleId(list, word) !== id)]));
  return {
    ...config,
    services: {
      ...config.services,
      context: {
        ...context,
        eventHintRules: (context.eventHintRules || []).filter((rule) => rule.id !== id),
        rules: { ...context.rules, ...lists },
      },
    },
  };
};

const removeKeyword = (household, id) => ({
  ...household,
  members: household.members.map((member) => ({ ...member, tags: member.tags.filter((tag) => keywordRuleId(member.id, tag) !== id) })),
});

module.exports = { applyRules, collectRules, parseAnswer, removeKeyword, removeRule, seriesIdOf, upsertRule };
