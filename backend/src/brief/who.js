// Whose entry is it? A name is only used with evidence. No evidence means an empty list, never a guess.

const { getLocalDateKey } = require('../time/zone');
const { JOINING, hasPhrase, tokensOf, words } = require('./text');

const CHILD_UNTIL = 14; // years
const SMALL_UNTIL = 11;
const CHILD_TAGS = ['kid', 'child', 'Kind'];

const WORK_NAMES = ['Arbeit', 'Work', 'Büro', 'Office', 'Job', 'Dienst', 'Business'];
const GOOGLE_INFO = [['#holiday@group.v.calendar.google.com', 'holidays'], ['#contacts@group.v.calendar.google.com', 'birthdays']];

const firstNameOf = (member) => `${member.name || ''}`.trim().split(/\s+/)[0];
// "Jonas, Joni": each of them means him in a title, and the mirror prints the first one.
const nicknamesOf = (member) => `${member.nickname || ''}`.split(',').map((name) => name.trim()).filter(Boolean);
const isFullName = (name) => words(name).length > 1;
const namesOf = (member) => [...new Set([member.name, firstNameOf(member), ...nicknamesOf(member)])].filter(Boolean);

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
      shortName: nicknamesOf(member)[0] || firstNameOf(member),
      child: age === null ? taggedAsChild : age < CHILD_UNTIL,
      small: age !== null && age < SMALL_UNTIL,
      isPrivate: member.shareInBrief === false,
    };
  });
};

// What a calendar says about its entries. Until the user has saved it, the work mark comes from the calendar's name.
const calendarOf = (calendarId, household, name = '') => {
  const saved = household.calendarRoles?.[calendarId];
  const owners = (household.members || []).filter((member) => member.calendarIds?.includes(calendarId)).map((member) => member.id);
  const googleInfo = GOOGLE_INFO.find(([ending]) => `${calendarId}`.endsWith(ending))?.[1];
  const role = saved?.role || (googleInfo && 'info') || (owners.length ? 'person' : 'shared');
  return {
    role,
    owners,
    info: role === 'info' ? saved?.info || googleInfo || 'other' : null,
    work: saved?.work ?? WORK_NAMES.some((word) => hasPhrase(name, word)),
  };
};

// "Lena", and with a genitive s "Lenas".
const placesOfName = (tokens, name) => {
  const wanted = words(name);
  const last = wanted.at(-1);
  if (!last) return [];
  return tokens.flatMap((_, from) => {
    const to = from + wanted.length - 1;
    const isStart = wanted.slice(0, -1).every((word, offset) => tokens[from + offset]?.word === word);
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

const isNameOrAnd = ({ word }, members) => JOINING.includes(word) || members.some((other) => namesOf(other).some((name) => words(name).includes(word)));

// "Anna-Lena" and "Jonas-Kirche". "Mia-Ben" are two members.
const isPartOfLongerName = (text, tokens, { from, to }, members) => (
  (/\p{L}-$/u.test(text.slice(0, tokens[from].start)) && !isNameOrAnd(tokens[from - 1], members))
  || (/^-\p{L}/u.test(text.slice(tokens[to].end)) && !isNameOrAnd(tokens[to + 1], members)));

// "Geburtstag Lena Vogt" is about another Lena: a first name in mid-title, followed by a capitalised word that is
// neither the surname of the member nor the name of another member. "Mia und Ben Schwimmen" starts with both names.
const hasOtherSurname = (text, tokens, { from, to }, member, members) => {
  const next = tokens[to + 1];
  return Boolean(next) && !tokens.slice(0, from).every((token) => isNameOrAnd(token, members))
    && /^\s+$/.test(text.slice(tokens[to].end, next.start))
    && /^\p{Lu}\p{Ll}+/u.test(next.raw)
    && !words(member.name).includes(next.word)
    && !members.some((other) => other !== member && namesOf(other).some((name) => words(name)[0] === next.word));
};

// "Geschenk für Lena" and "Kino ohne Lena" take nobody's time from Lena.
const NOT_THERE = ['fur', 'for', 'ohne', 'without', 'statt'];
const isNotThere = (tokens, { from }) => NOT_THERE.includes(tokens[from - 1]?.word);

// The members a text names: [{ member, hits: [{ from, to, genitive }] }], where a hit is a range of tokensOf(text).
//   everyMention  also those who are named without being there
const namedIn = (text, members, { fullNameOnly = false, everyMention = false } = {}) => {
  const tokens = tokensOf(text);
  const isSomebodyElse = (hit, member) => hasFormOfAddress(text, tokens, hit) || hasOtherSurname(text, tokens, hit, member, members);
  return members.flatMap((member) => {
    const hits = namesOf(member)
      .filter((name) => !fullNameOnly || isFullName(name))
      .flatMap((name) => placesOfName(tokens, name).filter((hit) => isFullName(name) || !isSomebodyElse(hit, member)))
      .filter((hit) => !isPartOfLongerName(text, tokens, hit, members) && (everyMention || !isNotThere(tokens, hit)));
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

module.exports = { calendarOf, membersOf, namedIn, namesOf, nicknamesOf, resolvePeople };
