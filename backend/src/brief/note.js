// The dim note under the lines: at most one, for what is good to know and asks nothing of anybody.

const { dayKeyDiff } = require('../time/zone');
const { readBirthday } = require('./birthdayTitle');
const { cityName } = require('./journeys');
const { comesHome, headline, journeyText, markPlan } = require('./lines');
const { capital, dayWord } = require('./words');

const HOUR = 3600000;
const CALENDAR_IS_STALE = 6 * HOUR;
// A weekday of the next week would be read as this week's.
const NEXT_WITHIN = 6; // days

const staleCalendar = ({ calendarReadAt, now, say, clock, dayOf, today, locale }) => {
  if (calendarReadAt === null || now - calendarReadAt <= CALENDAR_IS_STALE) return [];
  if (calendarReadAt === 0) return [say.calendarNeverRead];
  const day = dayOf(calendarReadAt);
  return [say.calendarRead(`${day === today ? '' : `${dayWord(day, today, locale)} `}${clock(calendarReadAt)}`)];
};

const cutWarning = ({ cut }) => cut.filter((line) => line.reason === 'warning')
  .map(({ when, main }) => (when.day && when.time ? `${when.day}: ${main}` : main));

// Today, and from 17:00 on tomorrow.
const nearDays = ({ today, tomorrow, evening, say }) => [{ day: today, word: say.today }, ...(evening ? [{ day: tomorrow, word: say.tomorrow }] : [])];

// In a birthday calendar the title may be only the name. It also holds wedding anniversaries and, from Google, "Happy
// birthday!".
const NO_NAME = /tag\b|birthday|\bgeb\b|anniversary|wedding|jubil|feier|party|happy|alles gute|\b(?:wird|turns)\b/i;

const birthdayText = (title, word, say) => {
  const { name } = readBirthday(title) || { name: NO_NAME.test(title) ? null : title };
  return name ? say.birthday(name, word) : `${capital(word)}: ${title}`;
};

const birthdays = (ctx) => {
  const { entries, members, say } = ctx;
  return nearDays(ctx).flatMap(({ day, word }) => [
    ...entries.filter((entry) => entry.kind.value === 'birthdays' && entry.day === day && !entry.hide).map(({ title }) => birthdayText(title, word, say)),
    ...members.filter((member) => !member.isPrivate && member.birthdate?.slice(5) === day.slice(5)).map((member) => say.birthday(member.shortName, word)),
  ]);
};

const away = ({ away: trips, lines, now, say, clock, dayOf, today, timeZone, locale, clockIn }) => trips
  .filter((trip) => trip.arrived <= now && now < trip.back && !lines.some((line) => trip.ids.includes(line.entryId)))
  .map((trip) => {
    const back = dayWord(dayOf(trip.home ?? trip.last), today, locale);
    const localTime = trip.zone && trip.zone !== timeZone ? clockIn(now, trip.zone) : '';
    return say.away({
      name: trip.person.name,
      place: cityName(trip.place, locale),
      back: trip.home === null ? back : `${back} ${clock(trip.home)}`,
      localTime: localTime === clock(now) ? '' : localTime,
    });
  });

const holidays = (ctx) => {
  const fromCalendar = ctx.entries.filter((entry) => ['holidays', 'school_holidays'].includes(entry.kind.value) && !entry.hide)
    .map(({ day, title }) => ({ from: day, name: title }));
  const known = [...fromCalendar, ...(ctx.live['holidays:home']?.value.holidays || [])];
  return nearDays(ctx).flatMap(({ day, word }) => known.filter(({ from }) => from === day).map(({ name }) => `${capital(word)}: ${name}`));
};

// The next single entry, on a day that has no lines yet.
const nextEntry = (ctx) => {
  const { entries, lines, away: trips, today, evening, clock, dayOf, locale } = ctx;
  if (lines.length) return [];
  const isAway = (entry) => trips.some((trip) => entry.about.some(({ id }) => id === trip.person.id) && entry.start < trip.last && entry.end > trip.start);
  const isWork = (entry) => entry.work && !entry.allDay && !entry.journey;
  const counts = (entry) => entry.label && !entry.often && !entry.cancelled && !entry.hide && !entry.nobody && !['info', 'ignore'].includes(entry.role)
    && entry.kind.value !== 'bins' && !isWork(entry) && (entry.journey || !isAway(entry));
  return entries.filter(counts).flatMap((entry) => {
    const start = comesHome(entry, ctx) ? entry.end : entry.start;
    const day = dayOf(start);
    const ahead = dayKeyDiff(today, day);
    if (ahead < (evening ? 2 : 1) || ahead > NEXT_WITHIN) return [];
    const isTravel = entry.journey && entry.journey.evidence !== 'user';
    const time = entry.allDay ? '' : ` ${clock(start)}`;
    const text = markPlan(isTravel ? journeyText(entry, ctx) : headline(entry, ctx), entry, ctx);
    return [`${capital(dayWord(day, today, locale))}${time} · ${text}`];
  });
};

// The third one is the switch in services.context.signals.
const KINDS = [['stale', staleCalendar], ['warning', cutWarning], ['birthday', birthdays, 'birthdays'], ['away', away, 'travel'], ['holiday', holidays], ['next', nextEntry, 'nextEvent']];

//   lines  what is shown, cut: the lines that found no room, isOff: see composeCard()
const chooseNote = (context, { lines, cut, isOff }) => {
  for (const [kind, read] of KINDS.filter(([, , signal]) => !isOff(signal))) {
    const [text] = read({ ...context, lines, cut });
    if (text) return { kind, text };
  }
  return null;
};

module.exports = { chooseNote };
