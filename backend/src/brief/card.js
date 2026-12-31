// What the mirror shows at one moment. The same input gives the same card.

const { addDaysToKey, formatLocalTime, getLocalDateKey } = require('../time/zone');
const { takesTime } = require('./entries');
const { journeyStates } = require('./journeyState');
const { buildLines, nextLine } = require('./lines');
const { chooseNote } = require('./note');
const { awaySpans, homeCitiesOf, workDays } = require('./spans');
const { membersOf } = require('./who');
const { WORDS } = require('./words');

const MAX_LINES = 3; // a family sees the whole card in one look
const MAX_CLAUSES = 3;
const MAX_CLAUSES_NOBODY_FREE = 4;
const EVENING_FROM = '17:00';
const BROKEN = /undefined|NaN|\bnull\b|[{}]/;

// Marks of a mistake in this code. Titles, things to take and reminders are the words of the family, who may write what they like.
const brokenTextIn = (entries) => {
  const theirs = entries.flatMap(({ label, title, bring, remind }) => [label, title, remind, ...bring.map(({ name }) => name)]);
  return ({ text }) => BROKEN.test(text) && BROKEN.test(theirs.reduce((rest, words) => rest.replaceAll(words, ''), text));
};

const contextOf = ({ entries, household, live: answers = {}, journeys = {}, lastWeek = {}, calendarReadAt = null, air = [], now, timeZone, locale }) => {
  const clockIn = (ms, zone) => formatLocalTime(ms, zone);
  const clock = (ms) => clockIn(ms, timeZone);
  const dayOf = (ms) => getLocalDateKey(ms, timeZone);
  const today = dayOf(now);
  const tomorrow = addDaysToKey(today, 1);
  const members = membersOf(household, now, timeZone);
  const homeCities = homeCitiesOf(household.home);
  // A value that is too old is the same as no value.
  const live = Object.fromEntries(Object.entries(answers).filter(([, value]) => value.status !== 'unknown' && value.validUntil > now));
  const journeysNow = journeyStates({ live, journeys });
  return {
    entries,
    household,
    lastWeek,
    calendarReadAt,
    air,
    now,
    timeZone,
    locale,
    clockIn,
    clock,
    dayOf,
    today,
    tomorrow,
    members,
    homeCities,
    say: WORDS[locale],
    evening: clock(now) >= EVENING_FROM,
    adults: members.filter((member) => !member.child),
    timed: entries.filter(takesTime),
    live,
    ...journeysNow,
    away: awaySpans(entries, { members, homeCities, ...journeysNow }),
    workDays: workDays(entries, [today, tomorrow]),
  };
};

// The first clauses. A sentence of the family always stays.
const firstOf = (clauses, most) => {
  const counted = clauses.filter((clause) => !clause.isOwn).slice(0, most);
  return clauses.filter((clause) => clause.isOwn || counted.includes(clause));
};

const toIso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

const drawn = ({ key, rank, when, main, clauses, until }) => ({
  key,
  tone: rank <= 1 ? 'act' : 'normal',
  when,
  main,
  detail: clauses.map(({ text }) => text),
  until: toIso(until),
  liveUntil: toIso(Math.min(...clauses.map((clause) => clause.until ?? Infinity))),
});

// The switches of the settings page. What is switched off is not drawn, but it still counts: a journey says who is away.
const switchOf = ({ reason, entryId, detail, end }, { entries }) => {
  if (['journey', 'arrival'].includes(reason)) return 'travel';
  if (reason === 'bins' || entries.find(({ id }) => id === entryId)?.kind.value === 'pickup') return 'household';
  return ['single', 'all_day'].includes(reason) && !detail.length && !end ? 'highlights' : null;
};

const leftOut = ({ entryId, title, actAt }, why) => ({ entryId, title, why, actAt });

//   entries         from readEntries()
//   live            { [key]: LiveValue }
//   journeys        from updateJourneys()
//   lastWeek        { 'memberId|YYYY-MM-DD': end of the working day }
//   calendarReadAt  when the calendars were read for the last time, 0 = one of them never, null = not known
//   air             what is raised in the air today, from air/service.js
//   isOff           whether the user has switched something off: (name in services.context.signals) -> boolean
// -> { card: { lines, note }, left: [{ entryId, title, why, actAt }], basis: [{ key, ids, named, live }] }
//   left   what is not drawn. actAt is there for what would have been a line: a working day and a warning have no entry
//   basis  what each line rests on: the entries it is about, the others it names, the lookups whose answers it uses
const composeCard = ({ maxLines = MAX_LINES, isOff = () => false, ...input }) => {
  const context = contextOf(input);
  const { lines, left } = buildLines(context);
  const isLineOff = (line) => isOff(switchOf(line, context));
  const ranked = lines.filter((line) => !isLineOff(line)).sort((a, b) => a.rank - b.rank || a.actAt - b.actAt);
  const chosen = ranked.slice(0, maxLines).sort((a, b) => a.actAt - b.actAt);
  const cut = ranked.slice(maxLines);
  const note = chooseNote(context, { lines: chosen, cut, isOff });
  // Pollen are high for weeks. They must not hide the next event for as long.
  const next = chosen.length || (note && note.kind !== 'air') || isOff('nextEvent') ? null : nextLine(context);
  const shown = next ? [next] : chosen;

  const isBroken = brokenTextIn(context.entries);
  const broken = [];
  const finished = shown.map((line) => {
    line.detail.filter(isBroken).forEach(({ text }) => broken.push(leftOut(line, `a broken text was left out: ${text}`)));
    return { ...line, clauses: firstOf(line.detail.filter((clause) => !isBroken(clause)), line.reason === 'nobody_free' ? MAX_CLAUSES_NOBODY_FREE : MAX_CLAUSES) };
  });
  const noRoom = cut.map((line) => leftOut(line, `no room: ${line.reason}, rank ${line.rank}`));
  const off = lines.filter(isLineOff).map((line) => leftOut(line, 'switched off in the settings'));
  return {
    card: { lines: finished.map(drawn), note: note?.text ?? null },
    left: [...left.filter(({ entryId }) => entryId !== next?.entryId), ...off, ...noRoom, ...broken],
    basis: finished.map(({ key, ids, named, clauses }) => ({ key, ids, named, live: [...new Set(clauses.map(({ from }) => from).filter(Boolean))] })),
  };
};

// For a display that still draws the text of the old brief. It cuts each text after two or three rows, so every line of the
// card is a text of its own.
const toLegacyBrief = ({ lines, note }) => {
  const sentence = (text) => (/[.?!]$/.test(text) ? text : `${text}.`);
  const [householdView = '', ...bullets] = [
    ...lines.map(({ when, main, detail }) => [[when.day, when.time, main].filter(Boolean).join(' '), ...detail].map(sentence).join(' ')),
    ...(note ? [sentence(note)] : []),
  ];
  return { headline: '', householdView, bullets, items: [], source: 'deterministic' };
};

module.exports = { MAX_LINES, composeCard, toLegacyBrief };
