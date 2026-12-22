// What the mirror shows at one moment. The same input gives the same card.

const { addDaysToKey, formatLocalTime, getLocalDateKey } = require('../time/zone');
const { takesTime } = require('./entries');
const { journeyStates } = require('./journeyState');
const { buildLines } = require('./lines');
const { chooseNote } = require('./note');
const { awaySpans, homeCitiesOf, workDays } = require('./spans');
const { membersOf } = require('./who');
const { WORDS } = require('./words');

const MAX_LINES = 3; // a family sees the whole card in one look
const MAX_CLAUSES = 3;
const MAX_CLAUSES_NOBODY_FREE = 4;
const EVENING_FROM = '17:00';
const BROKEN = /undefined|NaN|\bnull\b|[{}]/;

const contextOf = ({ entries, household, live: answers = {}, cancelledIds: cancelled = [], lateBy = {}, lastWeek = {}, calendarReadAt = null, now, timeZone, locale }) => {
  const clockIn = (ms, zone) => formatLocalTime(ms, zone);
  const clock = (ms) => clockIn(ms, timeZone);
  const dayOf = (ms) => getLocalDateKey(ms, timeZone);
  const today = dayOf(now);
  const tomorrow = addDaysToKey(today, 1);
  const members = membersOf(household, now, timeZone);
  const homeCities = homeCitiesOf(household.home);
  // A value that is too old is the same as no value.
  const live = Object.fromEntries(Object.entries(answers).filter(([, value]) => value.status !== 'unknown' && value.validUntil > now));
  const cancelledIds = new Set(cancelled);
  return {
    entries,
    household,
    lastWeek,
    calendarReadAt,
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
    cancelledIds,
    away: awaySpans(entries, { members, homeCities, ...journeyStates({ live, cancelledIds, lateBy }) }),
    workDays: workDays(entries, [today, tomorrow]),
  };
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
const switchOf = ({ reason, entryId, detail }, { entries }) => {
  if (['journey', 'arrival'].includes(reason)) return 'travel';
  if (reason === 'bins' || entries.find(({ id }) => id === entryId)?.kind.value === 'pickup') return 'household';
  return ['single', 'all_day'].includes(reason) && !detail.length ? 'highlights' : null;
};

const leftOut = ({ entryId, title, actAt }, why) => ({ entryId, title, why, actAt });

//   entries         from readEntries()
//   live            { [key]: LiveValue }
//   cancelledIds    ids of the entries that a live source has called cancelled at any time
//   lateBy          { [entry id]: minutes }, the last known delay of a journey
//   lastWeek        { 'memberId|YYYY-MM-DD': end of the working day }
//   calendarReadAt  when the calendars were read for the last time, null = not known
//   isOff           whether the user has switched something off: (name in services.context.signals) -> boolean
// -> { card: { lines, note }, left: [{ entryId, title, why, actAt }], basis: [{ key, ids, named, live }] }
//   left   what is not drawn. actAt is there for what would have been a line: a working day and a warning have no entry
//   basis  what each line rests on: the entries it is about, the others it names, the lookups whose answers it uses
const composeCard = ({ maxLines = MAX_LINES, isOff = () => false, ...input }) => {
  const context = contextOf(input);
  const { lines, left } = buildLines(context);
  const isLineOff = (line) => isOff(switchOf(line, context));
  const ranked = lines.filter((line) => !isLineOff(line)).sort((a, b) => a.rank - b.rank || a.actAt - b.actAt);
  const shown = ranked.slice(0, maxLines).sort((a, b) => a.actAt - b.actAt);
  const cut = ranked.slice(maxLines);
  const note = chooseNote(context, { lines: shown, cut, isOff });

  const broken = [];
  const finished = shown.map((line) => {
    const isWhole = ({ text }) => !BROKEN.test(text);
    line.detail.filter((clause) => !isWhole(clause)).forEach(({ text }) => broken.push(leftOut(line, `a broken text was left out: ${text}`)));
    return { ...line, clauses: line.detail.filter(isWhole).slice(0, line.reason === 'nobody_free' ? MAX_CLAUSES_NOBODY_FREE : MAX_CLAUSES) };
  });
  const noRoom = cut.map((line) => leftOut(line, `no room: ${line.reason}, rank ${line.rank}`));
  const off = lines.filter(isLineOff).map((line) => leftOut(line, 'switched off in the settings'));
  return {
    card: { lines: finished.map(drawn), note: note?.text ?? null },
    left: [...left, ...off, ...noRoom, ...broken],
    basis: finished.map(({ key, ids, named, clauses }) => ({ key, ids, named, live: [...new Set(clauses.map(({ from }) => from).filter(Boolean))] })),
  };
};

// For a display that still draws the text of the old brief.
const toLegacyBrief = ({ lines, note }) => {
  const sentences = [
    ...lines.flatMap(({ when, main, detail }) => [[when.day, when.time, main].filter(Boolean).join(' '), ...detail.slice(0, 1)]),
    ...(note ? [note] : []),
  ];
  return {
    headline: '', householdView: sentences.map((text) => (/[.?!]$/.test(text) ? text : `${text}.`)).join(' '), bullets: [], items: [], source: 'deterministic',
  };
};

module.exports = { MAX_LINES, composeCard, toLegacyBrief };
