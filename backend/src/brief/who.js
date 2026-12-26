// Whose entry is it? A name is only used with evidence. No evidence means an empty list, never a guess.

const { getLocalDateKey } = require('../time/zone');
const { JOINING, hasPhrase, tokensOf, words } = require('./text');

const CHILD_UNTIL = 14; // years
const SMALL_UNTIL = 11;
const CHILD_TAGS = ['kid', 'child', 'Kind'];

// How the words in the name of a work calendar begin, as words() folds them: "Arbeit", "Dienstplan", "Bürotermine". Nothing
// of such a calendar goes to the AI, so in doubt it is work.
const WORK = ['arbeit', 'work', 'buro', 'buero', 'office', 'job', 'dienst', 'business', 'praxis', 'schicht', 'shift'];
// Begins in the same way and is something else.
const NOT_WORK = ['arbeiter', 'burokrat', 'burow', 'dienstag', 'jobst', 'workout', 'workshop'];
// The dates of the bins that the family has entered by hand are entries of this calendar (brief/bins.js). It stands in no list.
const BINS_BY_HAND = 'bins-by-hand';
const KNOWN_INFO = [['#holiday@group.v.calendar.google.com', 'holidays'], ['#contacts@group.v.calendar.google.com', 'birthdays'], [BINS_BY_HAND, 'bins']];

const firstNameOf = (member) => `${member.name || ''}`.trim().split(/\s+/)[0];
// "Jonas, Joni": each of them means him in a title, and the mirror prints the first one.
const nicknamesOf = (member) => `${member.nickname || ''}`.split(',').map((name) => name.trim()).filter(Boolean);
// What the mirror prints.
const shortNameOf = (member) => nicknamesOf(member)[0] || firstNameOf(member);
const namesOf = (member) => [...new Set([member.name, firstNameOf(member), ...nicknamesOf(member)])].filter(Boolean);

// The names of a member as lists of words. Every word of every title is compared with them, so they are taken apart only once.
const takenApart = new WeakMap();
const nameWordsOf = (member) => {
  if (!takenApart.has(member)) takenApart.set(member, namesOf(member).map(words).filter((name) => name.length));
  return takenApart.get(member);
};
const isFullName = (name) => name.length > 1;

const ageOn = (birthdate, today) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate || '')) return null;
  const years = Number(today.slice(0, 4)) - Number(birthdate.slice(0, 4));
  return today.slice(5) < birthdate.slice(5) ? years - 1 : years;
};

// The members of the household with what the brief has to know about them.
const membersOf = (household, now, timeZone) => {
  const today = getLocalDateKey(now, timeZone);
  return (household.members || []).filter((member) => member.name).map((member) => {
    const age = ageOn(member.birthdate, today);
    const taggedAsChild = CHILD_TAGS.some((tag) => (member.tags || []).some((own) => hasPhrase(own, tag)));
    return {
      ...member,
      shortName: shortNameOf(member),
      child: age === null ? taggedAsChild : age < CHILD_UNTIL,
      small: age !== null && age < SMALL_UNTIL,
      isPrivate: member.shareInBrief === false,
    };
  });
};

const looksLikeWork = (calendarName) => words(calendarName)
  .some((word) => WORK.some((start) => word.startsWith(start)) && !NOT_WORK.some((start) => word.startsWith(start)));

// What a calendar says about its entries. Until the user has saved it, the work mark comes from the calendar's name.
const calendarOf = (calendarId, household, name = '') => {
  const saved = household.calendarRoles?.[calendarId];
  const owners = (household.members || []).filter((member) => member.calendarIds?.includes(calendarId)).map((member) => member.id);
  const knownInfo = KNOWN_INFO.find(([ending]) => `${calendarId}`.endsWith(ending))?.[1];
  const role = saved?.role || (knownInfo && 'info') || (owners.length ? 'person' : 'shared');
  return {
    role,
    owners,
    info: role === 'info' ? saved?.info || knownInfo || 'other' : null,
    work: saved?.work ?? looksLikeWork(name),
    mayLeave: saved?.mayLeave === true,
  };
};

// "Lena", and with a genitive s "Lenas".
//   name  a list of words
const placesOfName = (tokens, name) => {
  const last = name.at(-1);
  return tokens.flatMap((_, from) => {
    const to = from + name.length - 1;
    const isStart = name.slice(0, -1).every((word, offset) => tokens[from + offset]?.word === word);
    const genitive = last.length > 2 && tokens[to]?.word === `${last}s`;
    return isStart && (genitive || tokens[to]?.word === last) ? [{ from, to, genitive }] : [];
  });
};

// Words that go with the name of somebody else: "Frau Jonas", "Tante Mia", "St. Martin".
const FORMS_OF_ADDRESS = ['frau', 'herr', 'herrn', 'dr', 'prof', 'professor', 'familie', 'fam', 'mr', 'mrs', 'ms', 'miss', 'family', 'tante', 'onkel',
  'oma', 'opa', 'cousin', 'cousine', 'aunt', 'auntie', 'uncle', 'grandma', 'grandpa', 'granny', 'pastor', 'pfarrer', 'st', 'sankt', 'saint'];

const hasFormOfAddress = (text, tokens, { from }) => {
  const before = tokens[from - 1];
  return FORMS_OF_ADDRESS.includes(before?.word) && /^\.?\s+$/.test(text.slice(before.end, tokens[from].start));
};

// "Anna-Lena" and "Jonas-Kirche". "Mia-Ben" are two members.
const isPartOfLongerName = (text, tokens, { from, to }, isNameOrAnd) => (
  (/\p{L}-$/u.test(text.slice(0, tokens[from].start)) && !isNameOrAnd(tokens[from - 1]))
  || (/^-\p{L}/u.test(text.slice(tokens[to].end)) && !isNameOrAnd(tokens[to + 1])));

// "Geburtstag Lena Vogt" is about another Lena: a first name in mid-title, followed by a capitalised word that is
// neither the surname of the member nor the name of another member. "Mia und Ben Schwimmen" starts with both names.
//   namesAtStart  how many words at the start of the title are names of members
const hasOtherSurname = (text, tokens, { from, to }, member, { members, namesAtStart }) => {
  const next = tokens[to + 1];
  return Boolean(next) && from > namesAtStart
    && /^\s+$/.test(text.slice(tokens[to].end, next.start))
    && /^\p{Lu}\p{Ll}+/u.test(next.raw)
    && !words(member.name).includes(next.word)
    && !members.some((other) => other !== member && nameWordsOf(other).some(([first]) => first === next.word));
};

// "Geschenk für Lena" and "Kino ohne Lena" take nobody's time from Lena.
const NOT_THERE = ['fur', 'for', 'ohne', 'without', 'statt'];
const isNotThere = (tokens, { from }) => NOT_THERE.includes(tokens[from - 1]?.word);

// The members a text names: [{ member, hits: [{ from, to, genitive }] }], where a hit is a range of tokensOf(text).
//   everyMention  also those who are named without being there
const namedIn = (text, members, { fullNameOnly = false, everyMention = false } = {}) => {
  const tokens = tokensOf(text);
  const ofNames = new Set([...JOINING, ...members.flatMap(nameWordsOf).flat()]);
  const isNameOrAnd = ({ word }) => ofNames.has(word);
  const firstOther = tokens.findIndex((token) => !isNameOrAnd(token));
  const around = { members, namesAtStart: firstOther < 0 ? tokens.length : firstOther };
  const isSomebodyElse = (hit, member) => hasFormOfAddress(text, tokens, hit) || hasOtherSurname(text, tokens, hit, member, around);
  return members.flatMap((member) => {
    const hits = nameWordsOf(member)
      .filter((name) => !fullNameOnly || isFullName(name))
      .flatMap((name) => placesOfName(tokens, name).filter((hit) => isFullName(name) || !isSomebodyElse(hit, member)))
      .filter((hit) => !isPartOfLongerName(text, tokens, hit, isNameOrAnd) && (everyMention || !isNotThere(tokens, hit)));
    return hits.length ? [{ member, hits }] : [];
  });
};

const isInvited = (member, event) => (member.emails || []).some((email) => (event.attendees || [])
  .some((attendee) => attendee.toLowerCase() === email.toLowerCase()));

const unique = (people) => people.filter((person, index) => people.findIndex((other) => other.id === person.id) === index);

// about: whose name is printed. busy: whose time it takes. [] = unknown, or nobody.
//   members  from membersOf()
//   rule     from applyRules(), reading: what the model read. It can only take a first name away.
const resolvePeople = (event, { members, calendar, rule, reading }) => {
  if (rule?.hide || rule?.nobody) {
    return { about: [], busy: [] };
  }
  const refer = (list, evidence) => list.map(({ id, shortName, child, small }) => ({ id, name: shortName, child, small, evidence }));
  const byId = (ids = []) => members.filter((member) => ids.includes(member.id));
  // In a work calendar "Lena" is a pupil or a colleague.
  const fullNameOnly = calendar.work || reading?.namesake === true;
  const titled = refer(namedIn(event.title, members, { fullNameOnly }).map(({ member }) => member), 'title');

  if (rule?.people) {
    const answered = refer(byId(rule.people), 'user');
    const children = titled.filter((person) => person.child && !rule.people.includes(person.id));
    // "Kinderarzt Ben", answered with Jonas: it is about Ben, and Jonas goes along.
    return children.length && answered.every((person) => !person.child)
      ? { about: children, busy: [...answered, ...children] }
      : { about: answered, busy: answered };
  }

  const invited = refer(members.filter((member) => isInvited(member, event)), 'attendee');
  const owner = calendar.role === 'person' && calendar.owners.length === 1 ? refer(byId(calendar.owners), 'calendar') : [];
  // A keyword of an adult says who goes. The keyword of a child names the topic and takes nobody's time.
  const keyword = refer(byId(rule?.profile), 'profile');
  const goes = keyword.filter((person) => !person.child);
  const byKeyword = goes.length ? goes : keyword;

  const about = [titled, invited, goes.length > 1 ? [] : byKeyword, owner].find((list) => list.length) || [];
  // "Lena Yoga" in the calendar of Jonas takes no time from Jonas.
  const isOfAnotherAdult = titled.some((person) => !person.child && !owner.some((own) => own.id === person.id));
  const busy = [...titled, ...invited, ...(about === goes ? goes : []), ...(isOfAnotherAdult ? [] : owner)];
  return { about, busy: unique(busy) };
};

module.exports = { BINS_BY_HAND, calendarOf, looksLikeWork, membersOf, namedIn, namesOf, nicknamesOf, resolvePeople, shortNameOf };
