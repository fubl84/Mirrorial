// Calendar events -> entries. Everything read from an event carries its evidence. What nobody said stays unknown.

const { NO_TITLE } = require('../calendar/title');
const { addDaysToKey, dayKeyDiff, getLocalDateKey, zonedWallTimeToMs } = require('../time/zone');
const { readBirthday } = require('./birthdayTitle');
const { applyRules, seriesIdOf } = require('./entryRules');
const { departureAirport, isOnlyJourney, joinEntries, mergeCopies, readJourney } = require('./journeys');
const { staysInHouse } = require('./privacy');
const { JOINING, fold, hasPhrase, tokensOf, words } = require('./text');
const { joinThings, splitThings, typedThings } = require('./things');
const { calendarOf, membersOf, namedIn, namesOf, resolvePeople } = require('./who');

const HOUR = 3600000;
const DAY = 24 * HOUR;
const KEEP_ENDED = 12 * HOUR;
const KEEP_JOURNEYS = 30 * DAY; // the way there says that somebody is away
const ROUTINE_DAYS = 8;
const MEET_AT_MOST_BEFORE = 3 * HOUR;

const UNKNOWN = { value: null, evidence: 'unknown' };

const wallTime = (day, time, timeZone) => {
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return zonedWallTimeToMs({ year, month, day: date, hour, minute }, timeZone);
};

// ---- the title ----

// Anybody in the hall could change a booking with its code.
const CODE_AFTER_WORD = new RegExp('[\\s,;-]*\\b(?:(?:best[aä]tigung|buchung|reservierung)(?:s?[ -]?(?:code|nummer|nr))?|(?:booking|confirmation|reservation)(?: (?:code|no|number|id|ref(?:erence)?))?|pnr)\\b'
  + '\\.?(?: (?:ist|lautet|is)\\b)?\\s*[:#]?\\s*([A-Z0-9-]{4,})', 'gi');
const LONG_NUMBER = /[\s,;-]*\b\d{6,}\b/g;
const isCode = (text) => /\d/.test(text) || /^[A-Z]{5,}$/.test(text);
const withoutCodes = (title) => title.replace(/\s+/g, ' ')
  .replace(CODE_AFTER_WORD, (match, code) => (isCode(code) ? '' : match))
  .replace(LONG_NUMBER, '')
  .trim();

const KEEPS_NAME_BEHIND = ['mit', 'bei', 'von', 'zu', 'an', 'fur', 'with', 'for', 'to', 'at', 'from', 'about', 'uber', 'ohne', 'without', 'oder', 'or',
  'call', 'meet', 'ask', 'anrufen', 'fragen', 'treffen'];

// "Zahnarzt Mia" -> "Zahnarzt". Only names at the very start or end go, and only when all names of the title are there:
// what is cut off is printed in front of the label again.
const withoutNames = (title, people) => {
  const tokens = tokensOf(title);
  const hits = people.flatMap(({ hits: own }) => own);
  const isName = (index) => hits.some(({ from, to, genitive }) => !genitive && index >= from && index <= to);
  const isJoined = (index) => JOINING.includes(tokens[index]?.word);
  const coversAll = (from, to) => people.every(({ hits: own }) => own.some((hit) => hit.from >= from && hit.to <= to));

  let head = 0;
  while (isName(head) || (head > 0 && isJoined(head) && isName(head + 1))) head += 1;
  if (head > 0 && head < tokens.length && coversAll(0, head - 1)) {
    const rest = title.slice(tokens[head - 1].end);
    // "Lena nicht da" is a sentence about Lena.
    if (/^\s*[:,\-–|/]/.test(rest) || /^\s+[\p{Lu}\d]/u.test(rest)) {
      return rest.replace(/^[\s:,\-–|/]+/, '');
    }
  }
  let tail = tokens.length;
  while (isName(tail - 1) || (tail < tokens.length && isJoined(tail - 1) && isName(tail - 2))) tail -= 1;
  if (tail > 0 && tail < tokens.length && coversAll(tail, tokens.length - 1) && /^[\s)]*$/.test(title.slice(tokens.at(-1).end))
    && !KEEPS_NAME_BEHIND.includes(tokens[tail - 1].word)) {
    return title.slice(0, tokens[tail].start).replace(/[\s:,\-–|/(]+$/, '');
  }
  return title;
};

// label: what is printed. nameInLabel: it says itself who is meant, so no name goes in front.
const labelOf = (event, about, { members, fullNameOnly, isPickup }) => {
  const title = withoutCodes(event.title);
  const named = namedIn(title, members, { fullNameOnly }).filter(({ member }) => about.some((person) => person.id === member.id));
  // "Ben abholen" is a sentence.
  const short = isPickup || !named.length ? title : withoutNames(title, named);
  const label = short.length > 2 ? short : title;
  return { label, nameInLabel: label === title && about.length > 0 && about.every((person) => named.some(({ member }) => member.id === person.id)) };
};

// ---- closed word lists ----

const BIN = /^(\p{L}*mull|\p{L}*tonne|altpapier|wertstoffe?|gelber|sack|gelbe|trash|garbage|rubbish|recycling|paper|general|garden|food|waste|bins?|abholung|abfuhr|collection)$/u;
const STRONG_BIN = /(mull|tonne|altpapier|wertstoffe?|^sack|^trash|^garbage|^rubbish|^recycling|^waste|^bins?)$/u;
const PICKUP = ['abholen', 'holen', 'hinbringen', 'pickup', 'collect'];
const CANCELLED = /(?<!\b(?:nicht|not)\s)\b(abgesagt|entfallt|cancell?ed|fallt aus)\b(?! nicht\b)/;
const ONLINE = /https?:\/\/|\b(teams|zoom|webex|google meet|online)\b/i;

const isBins = (event) => {
  const title = words(event.title);
  return event.isAllDay && title.length > 0 && title.length <= 3 && title.every((word) => BIN.test(word)) && title.some((word) => STRONG_BIN.test(word));
};
const isPickup = (event) => words(event.title).some((word) => PICKUP.includes(word)) || /\bpick up\b/i.test(event.title);
const isCancelled = (event) => CANCELLED.test(words(event.title).join(' '));

//   days  how many days the event lasts
const readKind = (event, { calendar, journey, days }) => {
  if (journey) return { value: 'journey', evidence: journey.evidence };
  if (calendar.info && calendar.info !== 'other') return { value: calendar.info, evidence: 'calendar' };
  if (event.isAllDay && days === 1 && calendar.role !== 'ignore' && readBirthday(event.title)) return { value: 'birthdays', evidence: 'title' };
  if (isBins(event)) return { value: 'bins', evidence: 'title' };
  if (isPickup(event)) return { value: 'pickup', evidence: 'title' };
  return UNKNOWN;
};

// ---- things to take ----

// Three things are shown, so nobody needs more of a line than its beginning. An invitation can hold a very long one.
const BRING = /(?<!\b(?:nicht|nie|niemals|not|never|kein\S*)\s|n't\s)\b(?:mitbringen|mitnehmen|bring)\s*:\s*([^\n.<]{3,500})/i;
const NOTHING = /^(?:bitte |please )?(nichts?|nix|nothing|none|no|not|kein\S*)\b/i;
const isThing = (item) => /\p{L}/u.test(item) && item.length <= 60 && !/https?:|@|\d{5,}|\{\{/i.test(item);

const bringFromNotes = (notes) => {
  const items = splitThings(BRING.exec(notes || '')?.[1] || '').filter(isThing);
  return items.some((item) => NOTHING.test(item)) ? [] : items;
};

// A stand-in of the reader model for a person (M1, P1) that was not put back must not reach the mirror.
const bringFromReading = (reading) => (reading?.bring || []).filter((item) => isThing(item) && !/\b[MP]\d+\b|[{}]/.test(item));

const readBring = (event, { rule, reading }) => {
  const [noted = []] = [bringFromNotes(event.description), bringFromReading(reading)]
    .map((found) => found.map(withoutCodes).filter(Boolean)).filter((found) => found.length);
  return joinThings(
    typedThings(rule?.bring ?? '').map((name) => ({ name, evidence: 'user' })),
    noted.map((name) => ({ name, evidence: 'notes' })),
  );
};

// ---- place, meeting time, rhythm ----

const readPlace = (event, { rule, journey, household }) => {
  const saved = household.savedPlaces?.find((place) => place.id === rule?.placeId);
  const typed = saved?.name || rule?.place;
  if (typed) return { value: typed, evidence: 'user' };
  const airport = journey?.mode === 'flight' ? departureAirport(event.title) : null;
  if (airport) return { value: airport, evidence: 'route' };
  const location = `${event.location || ''}`.trim();
  const isSaved = household.savedPlaces?.some(({ name, address }) => [name, address].some((text) => text && fold(text) === fold(location)));
  if (location && isSaved) return { value: location, evidence: 'user' };
  if (location && !ONLINE.test(location)) return { value: location, evidence: journey?.number ? 'number' : 'notes' };
  return UNKNOWN;
};

// When people meet before the start: 'HH:MM' from the reader model, on the day of the entry.
const readMeet = (reading, start, day, timeZone) => {
  if (!reading?.meet) return null;
  const meet = wallTime(day, reading.meet, timeZone);
  return meet < start && start - meet <= MEET_AT_MOST_BEFORE ? meet : null;
};

// Google does not say how often an entry repeats. Then the smallest gap between two of its dates counts. Not those of last
// month: who had three dates then and has one tomorrow does not go there every week.
const rhythmOf = (events, now) => {
  const starts = new Map();
  const seriesKey = (event) => `${event.calendarId}|${seriesIdOf(event)}`;
  events.filter((event) => event.isRecurring && Date.parse(event.end) > now - DAY).forEach((event) => {
    starts.set(seriesKey(event), [...(starts.get(seriesKey(event)) || []), Date.parse(event.start)]);
  });
  const smallestGap = new Map([...starts].map(([key, times]) => {
    const sorted = times.sort((a, b) => a - b);
    return [key, Math.min(...sorted.slice(1).map((time, index) => (time - sorted[index]) / DAY))];
  }));
  return (event) => event.everyDays ?? smallestGap.get(seriesKey(event));
};

// ---- entries without a title ----

const withoutPlaceholder = (event) => (event.title === NO_TITLE ? { ...event, title: '' } : event);

// A calendar that shares only when somebody is busy delivers an appointment once more, without its title.
const withoutBusyCopies = (entries) => entries.filter((entry) => entry.label || !entries.some((other) => (
  other.label && other.start === entry.start && other.end === entry.end && other.busy.some(({ id }) => entry.busy.some((person) => person.id === id)))));

// ---- putting it together ----

// May it fill somebody's time? Known and unknown people alike.
const mayTakeTime = (entry) => !entry.allDay && !entry.cancelled && !entry.hide && !entry.nobody && !['info', 'ignore'].includes(entry.role);
// A plan that is not fixed takes no time from anybody: no clash, no way and no working day is told because of it.
const takesTime = (entry) => mayTakeTime(entry) && !entry.tentative;

// Who says that it is not fixed yet, null = nobody. A calendar only by the status of the entry: that a guest has not
// answered an invitation is written somewhere else and says nothing about the date.
const tentativeBy = (event, rule) => (rule?.tentative && 'user') || (event.status === 'tentative' && 'calendar') || null;

// The same appointment in two calendars, or once per person. Different places are different appointments.
const joinSame = (entries, names) => {
  const plain = (title) => {
    const all = words(title);
    const rest = all.filter((word) => !names.includes(word));
    return (rest.length ? rest : all).sort().join(' ');
  };
  // "Praxis Sommer" and "Praxis Sommer, Hamburg" are one place.
  const isSame = ({ place }, { place: other }) => !place.value || !other.value || hasPhrase(place.value, other.value) || hasPhrase(other.value, place.value);
  const groups = new Map();
  entries.forEach((entry) => {
    const isApart = entry.role === 'info' || entry.role === 'ignore';
    const key = [entry.start, entry.end, isApart ? entry.id : '', plain(entry.title)].join('|');
    const group = groups.get(key) || [];
    const index = group.findIndex((other) => isSame(entry, other));
    if (index < 0) {
      groups.set(key, [...group, entry]);
      return;
    }
    const other = group[index];
    const shorter = other.label.length <= entry.label.length ? other : entry;
    const joined = joinEntries(other, entry);
    group[index] = {
      ...joined,
      label: shorter.label,
      nameInLabel: shorter.nameInLabel && joined.about.every((person) => shorter.about.some(({ id }) => id === person.id)),
      often: other.often && entry.often,
      work: other.work && entry.work,
    };
  });
  return [...groups.values()].flat();
};

// readings         Map: event id -> what the reader model copied from the notes, already checked
// moved            Map: event id -> { from }, from updateSeen()
// routineIsSingle  the user wants to see what repeats every week, too
// -> { entries, withRule }
//   withRule  (rule) -> the entries with one more rule. Only the events that it is about are read again.
const createEntryReader = ({ events, household, rules, readings = new Map(), moved = new Map(), routineIsSingle = false, timeZone, now }) => {
  const members = membersOf(household, now, timeZone);
  const names = members.flatMap(namesOf).flatMap(words);
  const daysBetween = rhythmOf(events, now);

  const readEvent = (event, calendar, rule) => {
    // One appointment can have the same id in two calendars, and only one of them was read.
    const reading = staysInHouse(calendar) ? undefined : readings.get(event.id);
    const journey = readJourney(event, { rule, names });
    const day = event.isAllDay ? event.start.slice(0, 10) : getLocalDateKey(Date.parse(event.start), timeZone);
    const days = event.isAllDay ? Math.max(1, dayKeyDiff(day, event.end.slice(0, 10))) : 1;
    const kind = readKind(event, { calendar, journey, days });
    // A birthday is nobody's time, in whatever calendar it stands.
    const role = kind.value === 'birthdays' ? 'info' : calendar.role;

    const found = resolvePeople(event, { members, calendar, rule, reading });
    // "Flug Oma LH 123" in the calendar of Jonas is not his flight.
    const isOfSomebodyElse = journey && journey.evidence !== 'user'
      && found.about.every((person) => person.evidence === 'calendar') && !isOnlyJourney(withoutCodes(event.title), journey);
    const { about, busy } = isOfSomebodyElse || kind.value === 'birthdays' ? { about: [], busy: [] } : found;

    const start = event.isAllDay ? wallTime(day, '00:00', timeZone) : Date.parse(event.start);
    const end = event.isAllDay ? wallTime(addDaysToKey(day, days), '00:00', timeZone) : Date.parse(event.end);
    const place = readPlace(event, { rule, journey, household });
    return {
      id: event.id,
      ids: [event.id],
      title: event.title,
      ...labelOf(event, about, { members, fullNameOnly: calendar.work || reading?.namesake === true, isPickup: kind.value === 'pickup' }),
      start,
      end: Math.max(start, end),
      allDay: event.isAllDay,
      day,
      days,
      often: rule?.routine ?? (!routineIsSingle && event.isRecurring === true && daysBetween(event) <= ROUTINE_DAYS),
      role,
      info: calendar.info,
      work: calendar.work,
      about,
      busy: busy.filter((person) => role !== 'info' && !(kind.value === 'pickup' && person.child)),
      kind,
      journey,
      place,
      online: ONLINE.test(`${event.location || ''}`) && !place.value,
      outdoor: rule?.outdoor === true || reading?.outdoor === true,
      bring: readBring(event, { rule, reading }),
      remind: rule?.remind || '',
      meet: event.isAllDay ? null : readMeet(reading, start, day, timeZone),
      cancelled: isCancelled(event),
      tentative: tentativeBy(event, rule),
      moved: moved.get(event.id) || null,
      hide: rule?.hide === true,
      nobody: rule?.nobody === true,
      pin: rule?.pin === true,
      skip: rule?.skip === true,
      staysHome: rule?.journey === false,
      early: rule?.early ?? null,
      mode: rule?.mode || null,
    };
  };

  const isPrivate = (id) => members.find((member) => member.id === id)?.isPrivate;
  // "Geschenk für Lena" is about nobody, but it names her.
  const namesPrivate = (event, calendar) => namedIn(event.title, members, { fullNameOnly: calendar.work, everyMention: true }).some(({ member }) => member.isPrivate);
  const read = ({ event, calendar }, withRules) => {
    const entry = readEvent(event, calendar, applyRules(withRules, event, calendar));
    // A title that was nothing but a booking code leaves nothing to say. Without any title an entry still takes time.
    return (entry.label || (!event.title && takesTime(entry))) && !entry.about.some((person) => isPrivate(person.id))
      ? [{ ...entry, busy: entry.busy.filter((person) => !isPrivate(person.id)) }]
      : [];
  };
  const joined = (entries) => joinSame(mergeCopies(withoutBusyCopies(entries)), names)
    .filter((entry) => entry.end > now - (entry.journey ? KEEP_JOURNEYS : KEEP_ENDED))
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));

  const readable = events.map(withoutPlaceholder)
    .filter((event) => !event.declined && event.status !== 'cancelled')
    .map((event) => ({ event, calendar: calendarOf(event.calendarId, household, event.calendarSummary) }))
    .filter(({ event, calendar }) => !calendar.owners.some(isPrivate) && !namesPrivate(event, calendar));
  const own = readable.map((each) => read(each, rules));
  return {
    entries: joined(own.flat()),
    withRule: (rule) => joined(readable.flatMap((each, index) => (
      applyRules([rule], each.event, each.calendar) ? read(each, [...rules, rule]) : own[index]))),
  };
};

const readEntries = (input) => createEntryReader(input).entries;

module.exports = { KEEP_JOURNEYS, createEntryReader, isBins, mayTakeTime, readEntries, takesTime, wallTime, withoutCodes };
