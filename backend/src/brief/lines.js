// Why an entry gets a line on the mirror. One line is one entry and one reason. Every entry that gets none is told why.

const { addDaysToKey, dayKeyDiff } = require('../time/zone');
const { binNameOf } = require('./bins');
const { mayTakeTime, wallTime, withoutCodes } = require('./entries');
const { lookupKeyOf, minutesLate } = require('./journeyState');
const { cityName } = require('./journeys');
const { bufferOf, chosenMode, goalOf, leaveTime, previousOf } = require('./routes');
const { isHomeward } = require('./spans');
const { fold, words } = require('./text');
const { joinThings } = require('./things');
const { wetBlock } = require('./weather');
const { namesOf: namesOfMember } = require('./who');
const { ON_THE_ROAD, WARNINGS, capital, dayWord } = require('./words');

const MIN = 60000;
const HOUR = 60 * MIN;

const SOON = 90 * MIN;
const LONG_BLOCK = 4 * HOUR; // a working day or a school day: something else inside it is no clash
const WARNING_AHEAD = 12 * HOUR;
const ARRIVED = 10 * MIN;
const COUNTDOWN_VALID = 2 * MIN;
const DELAY_THAT_COUNTS = { train: 3, flight: 15 }; // minutes
const PLATFORM_FROM = 60 * MIN;
const ON_TIME = { until: 2 * HOUR, seenWithin: 30 * MIN };
const MUCH_LATER_THAN_LAST_WEEK = 30 * MIN;
const BUSY_DAY = 3; // single entries of one person on one day
// Characters that fit on a card as wide as the mirror: of a title in one row, of a detail in its two rows.
const ONE_ROW = 45;
const TWO_ROWS = 105;
// A weekday of the next week would be read as this week's.
const NEXT_WITHIN = 6; // days
const NAMES_AN_END = /\b(?:bis|until|till?)\b|\d\.?\s*[-–]\s*\d/i;
const IS_CLOSED = /[.!?…:;,–-]$/; // "Kommt Oma?"

// ---- small things ----

const isToday = (entry, { today }) => entry.day === today;
const isTomorrow = (entry, { tomorrow }) => entry.day === tomorrow;
const hourOf = (ms, { clock }) => Number(clock(ms).slice(0, 2));
const isFor = (entry, id) => entry.busy.some((person) => person.id === id);
const overlap = (a, b) => Math.min(a.end, b.end) - Math.max(a.start, b.start);
const isKnownAdult = (person) => !person.child;

// A clause: `until` is set when it is only true for a while, because it holds a live value or a countdown. `from` is the
// lookup whose answer it rests on. `isOwn`: a sentence of the family.
const plain = (text) => ({ text, until: null });
const fromLive = (text, value) => ({ text, until: value.status === 'live' ? value.validUntil : null, from: value.key });

const namesOf = (people, { say }) => say.list(people.map((person) => person.name));

const headline = (entry, ctx) => {
  const { label, about, nameInLabel } = entry;
  if (!about.length || nameInLabel) return label;
  // A keyword of a child says what the entry is about, not who goes.
  const isTopic = about.every((person) => person.child && person.evidence === 'profile');
  return isTopic ? `${label} (${namesOf(about, ctx)})` : `${namesOf(about, ctx)}: ${label}`;
};

// A plan that is not fixed says so behind its title.
const markPlan = (text, { tentative, cancelled }, { say }) => (tentative && !cancelled ? say.notFixed(text) : text);

const isTravel = (entry) => Boolean(entry.journey) && entry.journey.evidence !== 'user';
const comesHome = (entry, { homeCities }) => isTravel(entry) && isHomeward(entry.journey, homeCities);

const homewardText = (entry, what, { say, locale, isCancelled }) => {
  const { from } = entry.journey;
  const text = say.from(what, from && cityName(from, locale));
  return isCancelled(entry) ? text : say.arrives(text);
};

const journeyText = (entry, ctx) => {
  const { say, locale } = ctx;
  const { number, to } = entry.journey;
  const what = number || say.flight;
  const text = comesHome(entry, ctx) ? homewardText(entry, what, ctx) : say.journey(what, to && cityName(to, locale));
  return entry.about.length ? `${namesOf(entry.about, ctx)}: ${text}` : text;
};

const workDayOf = (entry, { workDays }) => workDays.find((day) => day.ids.includes(entry.id));

// How an entry is called in the line of another one. The titles of a working day are nobody's business at home.
const mention = (entry, ctx, { inSameDay = false } = {}) => {
  const day = inSameDay ? null : workDayOf(entry, ctx);
  if (day) return { what: ctx.say.work, start: day.start, end: day.end };
  const { number, to } = entry.journey || {};
  return { what: isTravel(entry) ? number || ctx.say.journey(ctx.say.flight, cityName(to, ctx.locale)) : entry.label || ctx.say.appointment, start: entry.start, end: entry.end };
};

// "Bis 17:00" would mean today. What lasts longer than a day names the day.
const clockOver = ({ start, end }, ms, { clock, dayOf, today, locale }) => (
  end - start >= 24 * HOUR ? `${dayWord(dayOf(ms), today, locale)} ${clock(ms)}` : clock(ms));

const awayDuring = (person, entry, { away }) => away.find((trip) => trip.person.id === person.id && entry.start < trip.last && entry.end > trip.start);

// Early things have to be known the evening before.
const rankOf = (entry, actAt, ctx, { tomorrow = 4 } = {}) => {
  if (actAt - ctx.now <= SOON) return 1;
  if (isToday(entry, ctx)) return 3;
  return actAt < wallTime(ctx.tomorrow, '08:00', ctx.timeZone) ? 2 : tomorrow;
};

const lineFor = (entry, reason, ctx, { main = headline(entry, ctx), detail = [], ...fields }) => ({
  key: `${reason}:${entry.id}`,
  reason,
  entryId: entry.id,
  title: entry.title,
  when: { day: isTomorrow(entry, ctx) ? capital(ctx.say.tomorrow) : '', time: ctx.clock(entry.start) },
  main: markPlan(main, entry, ctx),
  detail: detail.filter(Boolean),
  actAt: entry.start,
  until: entry.start,
  ids: [entry.id], // the entries it is about
  named: [], // the others it names
  end: null, // when it lasts long: the text of its end
  ...fields,
});

// Until when it lasts, where that matters at home: over more than one day, or because somebody has to be there for a craftsman.
const endOf = (entry, ctx) => {
  if (entry.allDay) return entry.days > 1 && dayWord(addDaysToKey(entry.day, entry.days - 1), ctx.today, ctx.locale);
  const isVisit = !entry.busy.length && !entry.place.value && entry.end - entry.start >= 2 * HOUR && hourOf(entry.start, ctx) < 12;
  return isVisit && clockOver(entry, entry.end, ctx);
};

// "Urlaub bis Freitag". A title that would get too long, that names an end itself or that is closed leaves it to the second row.
// -> fields of the line
const withEnd = (entry, detail, ctx) => {
  const end = endOf(entry, ctx);
  if (!end) return { detail };
  const until = ctx.say.until(end);
  const main = headline({ ...entry, label: `${entry.label} ${until}` }, ctx);
  if (!NAMES_AN_END.test(entry.label) && !IS_CLOSED.test(entry.label) && markPlan(main, entry, ctx).length <= ONE_ROW) return { main, detail, end };
  const isSaid = fold(entry.label).endsWith(` ${fold(until)}`);
  return { detail: isSaid ? detail : [...detail, plain(capital(until))], end };
};

// ---- clauses ----

const bringClause = (things, { say }) => things.length > 0 && plain(say.bring(things.map(({ name }) => name)));

const remindClause = ({ remind }) => remind && { ...plain(remind), isOwn: true };
// The family asks for something: things to take, or a sentence of its own.
const isAsked = ({ bring, remind }) => bring.length > 0 || remind !== '';

const ROAD = new Set(ON_THE_ROAD);
const hourAfter = (ms, ctx) => (ctx.clock(ms).endsWith(':00') ? hourOf(ms, ctx) : hourOf(ms, ctx) + 1) || 24;

const warningsOf = ({ live }) => live['alerts:home']?.value.warnings || [];
const isSevere = ({ severity }) => severity === 'severe' || severity === 'extreme';

// A weak warning counts when it covers the way there.
const roadClause = (from, to, ctx) => {
  const warning = warningsOf(ctx).find((each) => !isSevere(each) && ROAD.has(each.code) && each.onset < to && each.expires > from);
  if (!warning) return null;
  const name = WARNINGS[warning.code][ctx.locale];
  const endsThatDay = ctx.dayOf(warning.expires - 1) === ctx.dayOf(to);
  return fromLive(endsThatDay ? ctx.say.untilHour(name, hourAfter(warning.expires, ctx)) : name, ctx.live['alerts:home']);
};

//   from, to   when somebody is outside
//   bothEnds   say when it starts and when it ends
const rainClause = (entry, { from, to, bothEnds = false }, ctx) => {
  const { live, say, now, timeZone } = ctx;
  const block = wetBlock(live['hours:home']?.value.hours || [], from, to);
  if (!block) return null;
  const what = say[block.kind];
  const alreadyWet = block.start <= now || (bothEnds ? block.start < from : block.start <= wallTime(entry.day, '00:00', timeZone));
  const endsThatDay = block.end <= wallTime(addDaysToKey(entry.day, 1), '00:00', timeZone);
  const [start, end] = [hourOf(block.start, ctx), hourOf(block.end, ctx) || 24];
  const text = (alreadyWet && (endsThatDay ? say.untilHour(what, end) : what))
    || (bothEnds && endsThatDay ? say.betweenHours(what, start, end) : say.fromHour(what, start));
  return fromLive(text, live['hours:home']);
};

// When to leave for an entry with a known way. Nothing when somebody would have to leave in the middle of something, or
// when it is not fixed that anybody goes.
const readWay = (entry, ctx) => {
  if (entry.tentative) return null;
  const { entries, household, live, say, now, clock, timed } = ctx;
  const route = live[`route:${entry.id}`];
  const leave = leaveTime({ goal: goalOf(entry), route, bufferMinutes: bufferOf(entry), now });
  if (!leave) return null;
  const previous = previousOf(entry, entries);
  const at = Math.max(leave.at, previous?.end ?? leave.at);
  const minutesLeft = leave.minutesLeft + Math.round((at - leave.at) / MIN);
  const isBusyThen = timed.some((other) => other !== entry && other.start < at && other.end > at && other.busy.some((person) => isFor(entry, person.id)));
  if (isBusyThen) return null;

  const text = minutesLeft <= 0 ? say.leaveNow : say.leave(clock(at), {
    exact: leave.exact,
    mode: chosenMode(entry, household) ? '' : say.byMode[route.value.mode],
    minutes: minutesLeft < 60 ? minutesLeft : null,
  });
  const counted = minutesLeft < 60 ? now + COUNTDOWN_VALID : Infinity;
  const valid = Math.min(fromLive(text, route).until ?? Infinity, counted);
  const { line, lineAt } = route.value;
  return {
    at,
    minutes: route.value.minutes,
    clauses: [
      { text, until: Number.isFinite(valid) ? valid : null, from: route.key },
      leave.exact && line && lineAt > now && fromLive(say.connection(line, clock(lineAt)), route),
    ].filter(Boolean),
  };
};

// ---- reasons: entry -> { line } | { why } | null, null = this reason has nothing to say ----

const EVENING_BEFORE = 'speaks from 17:00 the evening before';

const hidden = (entry) => {
  if (entry.role === 'ignore') return { why: 'its calendar is left out' };
  if (entry.hide) return { why: 'hidden by your rule' };
  return entry.nobody && !entry.cancelled && !entry.moved && !entry.pin && !entry.remind ? { why: 'takes nobody\'s time' } : null;
};

const untitled = (entry) => (entry.label ? null : { why: 'has no title' });

const forTheNote = (entry) => (['birthdays', 'holidays', 'school_holidays'].includes(entry.kind.value) ? { why: 'can only be the note' } : null);

// What somebody does while away is no news at home. The way back is.
const away = (entry, ctx) => {
  if (entry.journey || !entry.about.length || !entry.about.every((person) => awayDuring(person, entry, ctx))) return null;
  return { why: `${namesOf(entry.about, ctx)}: away` };
};

const bins = (entry, ctx) => {
  if (entry.kind.value !== 'bins' || entry.cancelled) return null;
  const { say, now, today, tomorrow, timeZone } = ctx;
  const bin = binNameOf(entry);
  const main = say.putOut(bin);
  if (isTomorrow(entry, ctx)) {
    return { line: lineFor(entry, 'bins', ctx, { rank: 2, when: say.tonight, main, bin, detail: [remindClause(entry)], actAt: wallTime(today, '22:00', timeZone), until: wallTime(tomorrow, '00:00', timeZone) }) };
  }
  const collected = wallTime(entry.day, '08:00', timeZone);
  return isToday(entry, ctx) && now < collected
    ? { line: lineFor(entry, 'bins', ctx, { rank: 1, when: say.now, main, bin, detail: [remindClause(entry)], actAt: now, until: collected }) }
    : { why: 'the collection is over' };
};

const allDay = (entry, ctx) => {
  if (!entry.allDay) return null;
  const { say, now, tomorrow, timeZone } = ctx;
  if (entry.often && !isAsked(entry) && !entry.pin) return { why: 'part of the weekly routine' };
  const morning = wallTime(entry.day, '08:00', timeZone);
  const end = wallTime(entry.day, '20:00', timeZone);
  if (now >= end) return { why: 'the day is over' };
  const outside = { from: Math.max(now, morning), to: wallTime(entry.day, '17:00', timeZone), bothEnds: true };
  return {
    line: lineFor(entry, 'all_day', ctx, {
      rank: (isToday(entry, ctx) && 3) || (isAsked(entry) ? 2 : 4),
      when: { day: capital(entry.day === tomorrow ? say.tomorrow : say.today), time: '' },
      ...(!entry.cancelled && withEnd(entry, [
        remindClause(entry),
        bringClause(entry.bring, ctx),
        entry.about.some((person) => person.child) && rainClause(entry, outside, ctx),
      ], ctx)),
      actAt: morning,
      until: end,
    }),
  };
};

// What the live source says about a train or a flight, at the time that counts: leaving, or coming home.
const readState = (entry, isArrival, ctx) => {
  const { say, now, clock } = ctx;
  const { mode } = entry.journey;
  const seen = ctx.live[lookupKeyOf(entry)];
  if (ctx.isCancelled(entry)) {
    const isNews = !entry.cancelled && seen?.value.cancelled;
    return { delay: 0, isCancelled: true, clauses: [isNews ? fromLive(say.journeyCancelled, seen) : plain(say.journeyCancelled)] };
  }
  if (!seen) return { delay: 0, clauses: [] };

  const planned = isArrival ? entry.end : entry.start;
  const { arriveDelayMinutes, platform, platformChanged } = seen.value;
  const minutes = minutesLate(seen, isArrival);
  const isLive = minutes !== null;
  // A train that left late may still make up for it.
  const isAbout = seen.approximate || (isArrival && arriveDelayMinutes === undefined);
  const isSure = !isAbout && now - seen.observedAt <= ON_TIME.seenWithin && planned - now <= ON_TIME.until;
  const punctuality = (isLive && minutes >= DELAY_THAT_COUNTS[mode] && say.delayed(clock(planned + minutes * MIN), clock(planned), isAbout))
    || (isLive && isSure && Math.abs(minutes) < DELAY_THAT_COUNTS[mode] && say.onTime);
  const showsPlatform = mode === 'train' && !isArrival && platform && planned - now <= PLATFORM_FROM;
  const platformText = showsPlatform && ((seen.status !== 'live' && say.platformPlanned(platform))
    || (platformChanged ? say.platformChanged(platform) : say.platform(platform)));
  return {
    delay: isLive ? Math.max(0, minutes) * MIN : 0,
    clauses: [punctuality, platformText].filter(Boolean).map((text) => fromLive(text, seen)),
  };
};

const journey = (entry, ctx) => {
  if (!isTravel(entry)) return null;
  const { say, now, clock } = ctx;
  const isArrival = comesHome(entry, ctx);
  const state = readState(entry, isArrival, ctx);
  const main = journeyText(entry, ctx);
  if (isArrival) {
    const arrival = entry.end + state.delay;
    if (now > arrival + ARRIVED) return { why: 'has arrived' };
    const at = { ...entry, day: ctx.dayOf(entry.end) };
    return {
      line: lineFor(at, 'arrival', ctx, {
        rank: state.isCancelled ? 1 : rankOf(at, arrival, ctx, { tomorrow: 2 }),
        when: { day: isTomorrow(at, ctx) ? capital(say.tomorrow) : '', time: clock(entry.end) },
        main,
        detail: [...state.clauses, !state.isCancelled && remindClause(entry)],
        actAt: arrival,
        until: arrival + ARRIVED,
      }),
    };
  }
  const departure = entry.start + state.delay;
  if (now >= departure) return { why: 'has left' };
  const way = state.isCancelled || entry.start <= now ? null : readWay(entry, ctx);
  const actAt = way?.at ?? entry.start;
  const [leave, connection] = way?.clauses || [];
  return {
    line: lineFor(entry, 'journey', ctx, {
      rank: state.isCancelled ? 1 : rankOf(entry, actAt, ctx, { tomorrow: 2 }),
      main,
      detail: [
        leave,
        !state.isCancelled && remindClause(entry),
        connection,
        ...state.clauses,
        bringClause(entry.bring, ctx),
        way && roadClause(way.at, entry.start, ctx),
      ],
      actAt,
      until: departure,
    }),
  };
};

const started = (entry, { now }) => (entry.start <= now ? { why: 'has started' } : null);

// One working day, one line. Also a lesson that was cancelled or moved stays inside it.
const partOfWorkingDay = (entry, { workDays }) => {
  const isPart = entry.work && !entry.pin && workDays.some((day) => day.day === entry.day && isFor(entry, day.person.id));
  return isPart ? { why: 'part of the working day' } : null;
};

const cancelled = (entry, ctx) => {
  if (!entry.cancelled) return null;
  return partOfWorkingDay(entry, ctx) || { line: lineFor(entry, 'cancelled', ctx, { rank: Math.min(2, rankOf(entry, entry.start, ctx)) }) };
};

// A long block with something inside is how a day looks, unless both happen at different places.
const isFrame = (block, other) => {
  if (block.end - block.start < LONG_BLOCK) return false;
  const contains = block.start <= other.start && block.end >= other.end;
  const elsewhere = block.place.value && other.place.value && fold(block.place.value) !== fold(other.place.value);
  return block.often || (contains && !elsewhere);
};

// The own calendar and the one of the family may hold the same appointment with different ends.
const isSameAppointment = (a, b) => a.start === b.start && words(a.label).join(' ') === words(b.label).join(' ');

const clash = (entry, ctx) => {
  if (entry.kind.value === 'pickup' || entry.tentative) return null;
  const { say, timed } = ctx;
  // The single entry says it, not the weekly one. Without a title it cannot.
  const isSaidByOther = (other) => entry.often && (other.often || other.label);
  // Only the first one is told, and comparing titles takes long.
  const found = entry.busy
    .map((person) => ({
      person,
      other: timed.find((other) => other !== entry && isFor(other, person.id) && overlap(entry, other) >= 5 * MIN
        && !isSaidByOther(other) && !isFrame(entry, other) && !isFrame(other, entry) && !isSameAppointment(entry, other)),
    }))
    .find(({ other }) => other);
  if (!found) return null;
  const { person, other } = found;
  const sameDay = workDayOf(entry, ctx);
  const { what, ...span } = mention(other, ctx, { inSameDay: Boolean(sameDay) && sameDay === workDayOf(other, ctx) });
  const [from, to] = [span.start, span.end].map((ms) => clockOver(span, ms, ctx));
  const isAbout = entry.about.some(({ id }) => id === person.id);
  const main = isAbout && entry.nameInLabel ? entry.label : `${person.name}: ${isAbout ? entry.label : withoutCodes(entry.title)}`;
  return {
    line: lineFor(entry, 'clash', ctx, { rank: 0, main, detail: [plain(say.clash(what, from, to)), remindClause(entry)], named: [other.id] }),
  };
};

const notEnoughTime = (entry, ctx) => {
  const previous = entry.often || entry.tentative ? null : previousOf(entry, ctx.entries);
  const route = ctx.live[`route:${entry.id}`];
  const minutes = route?.value.minutes;
  if (!previous || !Number.isFinite(minutes)) return null;
  const gap = Math.floor((entry.start - previous.end) / MIN);
  if (minutes <= gap) return null;
  return {
    line: lineFor(entry, 'not_enough_time', ctx, {
      rank: 0, detail: [{ ...plain(ctx.say.tooTight(mention(previous, ctx).what, gap, minutes)), from: route.key }, remindClause(entry)], named: [previous.id],
    }),
  };
};

const PICKUP_WORDS = ['abholen', 'holen', 'hinbringen', 'pick', 'up', 'pickup', 'collect', 'von', 'vom', 'aus', 'der', 'from', 'the',
  'kita', 'kindergarten', 'hort', 'schule', 'school', 'nursery', 'daycare', 'kinder', 'kids', 'children'];
const CHILDREN_WORDS = ['kinder', 'kids', 'children'];

// Why an adult cannot do it, or null when nobody knows that.
const engagedWith = (member, entry, ctx) => {
  const { say, locale } = ctx;
  const trip = ctx.away.find(({ person, arrived, back }) => person.id === member.id && entry.start >= arrived && entry.start < back);
  if (trip) return { isUnusual: true, text: say.isIn(member.shortName, cityName(trip.place, locale)), named: [] };
  const span = { start: entry.start, end: Math.max(entry.end, entry.start + 15 * MIN) };
  const others = ctx.timed.filter((other) => other !== entry && isFor(other, member.id) && overlap(other, span) > 0)
    .sort((a, b) => Number(a.often) - Number(b.often) || b.end - a.end);
  if (!others.length) return null;
  const { what, ...busyFor } = mention(others[0], ctx);
  return { isUnusual: others.some((other) => !other.often), text: say.busyUntil(member.shortName, what, clockOver(busyFor, busyFor.end, ctx)), named: [others[0].id] };
};

const nobodyFree = (entry, ctx) => {
  const { say, adults } = ctx;
  if (entry.tentative || entry.busy.some(isKnownAdult)) return null;
  const isPickup = entry.kind.value === 'pickup';
  const isSmallChild = !isPickup && !entry.often && entry.about.length > 0 && entry.about.every((person) => person.small);
  if (!isPickup && !isSmallChild) return null;
  if (isPickup) {
    const names = entry.about.flatMap((person) => namesOfMember(ctx.members.find((member) => member.id === person.id))).flatMap(words);
    const title = words(entry.title);
    if (!title.every((word) => PICKUP_WORDS.includes(word) || names.includes(word))) return entry.often ? { why: 'somebody is named in the title' } : null;
    if (!entry.about.some((person) => person.child) && !title.some((word) => CHILDREN_WORDS.includes(word))) return null;
  }
  const engaged = adults.map((member) => engagedWith(member, entry, ctx));
  if (!engaged.length || !engaged.every(Boolean) || !engaged.some(({ isUnusual }) => isUnusual)) return null;
  // The display shows the question alone when it has no room for everybody. The sentence must not push them out.
  const question = [isPickup ? say.whoTakesOver : say.whoGoesAlong, ...engaged.map(({ text }) => text)];
  const hasRoom = [...question, entry.remind].join(' · ').length <= TWO_ROWS;
  return {
    line: lineFor(entry, 'nobody_free', ctx, {
      rank: 0,
      detail: [...question.map(plain), hasRoom && remindClause(entry)],
      named: engaged.flatMap(({ named }) => named),
    }),
  };
};

const movedClause = (entry, { say, clock, dayOf, today, locale }) => {
  const day = dayOf(entry.moved.from);
  const before = day === entry.day ? '' : `${dayWord(day, today, locale)} `;
  return plain(say.moved(clock(entry.start), `${before}${clock(entry.moved.from)}`));
};

// The things for a routine entry have to be packed before the person leaves for the first time that day.
const routine = (entry, ctx) => {
  if (!entry.often || entry.pin || entry.moved) return null;
  if (!isAsked(entry)) return { why: 'part of the weekly routine' };
  const first = Math.min(entry.start, ...ctx.timed
    .filter((other) => other.day === entry.day && entry.about.some((person) => isFor(other, person.id))).map((other) => other.start));
  const packs = entry.bring.length > 0 && first > ctx.now;
  if (!packs && !entry.remind) return { why: 'the things for it had to be packed before' };
  const actAt = packs ? first : entry.start;
  return {
    line: lineFor(entry, 'bring', ctx, {
      rank: actAt - ctx.now <= SOON ? 1 : 2, detail: [remindClause(entry), packs && bringClause(entry.bring, ctx)], actAt, until: actAt,
    }),
  };
};

const single = (entry, ctx) => {
  const { say, clock, timed } = ctx;
  const way = entry.place.value && !entry.often ? readWay(entry, ctx) : null;
  const [leave, connection] = way?.clauses || [];
  const goal = goalOf(entry);
  const outside = { from: way?.at ?? entry.start - 30 * MIN, to: entry.outdoor ? entry.end : entry.start };
  const detail = [
    entry.moved && movedClause(entry, ctx),
    goal !== entry.start && plain(say.meet(clock(goal))),
    leave,
    remindClause(entry),
    connection,
    bringClause(entry.bring, ctx),
    way && roadClause(way.at, entry.start, ctx),
    !entry.online && (entry.outdoor || entry.place.value) && rainClause(entry, outside, ctx),
  ];

  const isBusyDay = entry.busy.filter(isKnownAdult).some((person) => (
    timed.filter((other) => !other.often && other.day === entry.day && isFor(other, person.id)).length >= BUSY_DAY));
  const concernsChild = entry.about.some((person) => person.child);
  const isDaytime = hourOf(entry.start, ctx) < 17;
  const asksForSomething = way || isAsked(entry) || entry.moved || goal !== entry.start;
  if (isDaytime && !asksForSomething && !concernsChild && !entry.pin && (isBusyDay || entry.work)) {
    return { why: entry.work ? 'work appointment with nothing to do' : 'one of many appointments that day' };
  }
  const actAt = way?.at ?? goal;
  const reason = (entry.moved && 'moved') || (way ? 'leave' : 'single');
  const rank = rankOf(entry, actAt, ctx, { tomorrow: isAsked(entry) ? 2 : 4 });
  return {
    line: lineFor(entry, reason, ctx, {
      rank: entry.moved ? Math.min(rank, 2) : rank,
      ...withEnd(entry, detail, ctx),
      actAt,
    }),
  };
};

const REASONS = [hidden, untitled, forTheNote, away, bins, allDay, journey, started, cancelled, clash, notEnoughTime, partOfWorkingDay, nobodyFree, routine, single];
const REASONS_BUT_CLASH = REASONS.filter((reason) => reason !== clash);

const judge = (entry, ctx, reasons = REASONS) => {
  for (const reason of reasons) {
    const verdict = reason(entry, ctx);
    if (verdict) return verdict;
  }
  return null;
};

// ---- lines of more than one entry ----

// Three bins on one evening would leave no room for anything else. At one time there are only those of one day.
const binsInOneLine = (lines, { say }) => {
  const all = lines.filter(({ reason }) => reason === 'bins');
  if (all.length < 2) return lines;
  const once = (texts) => [...new Set(texts)];
  const [first] = all;
  const joined = {
    ...first,
    title: say.list(once(all.map(({ title }) => title))),
    main: say.putOut(say.list(once(all.map(({ bin }) => bin)).sort((a, b) => a.localeCompare(b)))),
    detail: once(all.flatMap(({ detail }) => detail).map(({ text }) => text)).map((remind) => remindClause({ remind })),
    ids: all.flatMap(({ ids }) => ids),
  };
  return lines.filter((line) => line === first || !all.includes(line)).map((line) => (line === first ? joined : line));
};

//   ownLines  the lines of single entries: what has one is not named again
const workingDayLines = (ctx, ownLines) => {
  const { say, now, clock, today, tomorrow, evening, entries, workDays, lastWeek, timeZone } = ctx;
  return workDays
    .filter((day) => (day.day === today ? day.start > now : day.day === tomorrow && evening) && !awayDuring(day.person, day, ctx))
    .map((day) => {
      const parts = entries.filter((entry) => day.ids.includes(entry.id));
      const withoutLine = parts.filter((entry) => !ownLines.some((line) => line.entryId === entry.id));
      const special = withoutLine.filter((entry) => entry.label && !entry.often).at(-1);
      const things = joinThings(...parts.map((entry) => entry.bring));
      const reminders = [...new Set(withoutLine.map((entry) => entry.remind))].filter(Boolean).map((remind) => remindClause({ remind }));
      const lastEnd = lastWeek[`${day.person.id}|${addDaysToKey(day.day, -7)}`];
      const usualEnd = wallTime(addDaysToKey(day.day, -7), clock(day.end), timeZone);
      const isUnusual = Boolean(lastEnd) && Math.abs(lastEnd - usualEnd) >= MUCH_LATER_THAN_LAST_WEEK;
      const isSoon = day.start - now <= SOON;
      return lineFor({ ...day, id: `${day.person.id}:${day.day}`, title: say.work, about: [day.person] }, 'working_day', ctx, {
        rank: ((things.length || reminders.length) && (isSoon ? 1 : 2)) || (isUnusual ? 3 : 4),
        main: `${day.person.name}: ${say.workDay(clockOver(day, day.end, ctx))}`,
        ids: day.ids,
        detail: [
          special && plain((day.day === today ? say.todayWith : say.with)(special.label)),
          ...reminders,
          bringClause(things, ctx),
          isUnusual && plain(say.lastWeekUntil(clock(lastEnd))),
        ],
      });
    });
};

const warningLines = (ctx) => {
  const { say, now, clock, dayOf, entries, today, tomorrow, locale } = ctx;
  const found = warningsOf(ctx)
    .filter((warning) => isSevere(warning) && WARNINGS[warning.code] && warning.expires > now && warning.onset - now < WARNING_AHEAD)
    .filter((warning) => entries.some((entry) => mayTakeTime(entry) && entry.start > now && entry.start < warning.expires && entry.end > warning.onset))
    .sort((a, b) => a.onset - b.onset);
  return found.filter((warning, index) => found.findIndex(({ code }) => code === warning.code) === index).map((warning) => {
    const name = WARNINGS[warning.code][locale];
    const day = dayOf(warning.onset);
    const hasBegun = warning.onset <= now;
    const isLong = warning.expires - warning.onset >= 24 * HOUR;
    return lineFor({ id: `${warning.code}`, title: name, start: warning.onset, day, about: [], label: name }, 'warning', ctx, {
      rank: warning.onset - now <= SOON ? 1 : 2,
      when: hasBegun ? say.now : { day: day === tomorrow ? capital(say.tomorrow) : '', time: clock(warning.onset) },
      main: isLong
        ? say.warningUntilDay(name, dayWord(dayOf(warning.expires), today, locale), hourAfter(warning.expires, ctx))
        : say.warning(name, hourOf(warning.onset, ctx), hourAfter(warning.expires, ctx)),
      detail: [fromLive(say.officialWarning, ctx.live['alerts:home'])],
      actAt: Math.max(now, warning.onset),
      until: warning.expires,
    });
  });
};

// ---- all lines ----

const speaksOn = (entry, ctx) => (comesHome(entry, ctx) ? ctx.dayOf(entry.end) : entry.day);

const buildLines = (ctx) => {
  const { entries, today, tomorrow, evening } = ctx;
  const lines = [];
  const left = [];
  const leave = ({ id, title }, why) => left.push({ entryId: id, title, why });
  // Two entries that clash are one line, the one that starts first.
  const claims = new Map();

  entries.forEach((entry) => {
    const day = speaksOn(entry, ctx);
    if (day < today || day > tomorrow) {
      leave(entry, day < today ? 'began on an earlier day' : EVENING_BEFORE);
      return;
    }
    const verdict = judge(entry, ctx);
    const claimedBy = verdict.line?.reason === 'clash' && claims.get(entry.id);
    // A sentence of the family is said on the day it is for, also when another line tells the clash.
    const { line, why } = claimedBy && entry.remind ? judge(entry, ctx, REASONS_BUT_CLASH) : verdict;
    if (why) leave(entry, why);
    else if (claimedBy && !entry.remind) leave(entry, `named in the line about "${claimedBy}"`);
    else if (day === tomorrow && !evening) leave(entry, EVENING_BEFORE);
    else {
      if (line.reason === 'clash') line.named.forEach((id) => claims.set(id, entry.title));
      lines.push(line);
    }
  });

  const named = new Set(lines.flatMap((line) => line.named));
  const isRepeated = (line) => line.reason === 'single' && named.has(line.entryId) && !line.end && !line.detail.length;
  lines.filter(isRepeated).forEach((line) => leave({ id: line.entryId, title: line.title }, 'named in another line'));

  return {
    lines: [...binsInOneLine(lines.filter((line) => !isRepeated(line)), ctx), ...workingDayLines(ctx, lines), ...warningLines(ctx)],
    left,
  };
};

// For a card that has nothing else to say: the next single entry, with what is known about it days before. -> line or null
const nextLine = (ctx) => {
  const { entries, today, evening, clock, dayOf, say, locale } = ctx;
  const isWork = (entry) => entry.work && !entry.allDay && !entry.journey;
  const isAway = (entry) => !entry.journey && entry.about.some((person) => awayDuring(person, entry, ctx));
  const counts = (entry) => entry.label && !entry.often && !entry.cancelled && !entry.hide && !entry.nobody && !['info', 'ignore'].includes(entry.role)
    && entry.kind.value !== 'bins' && !isWork(entry) && !isAway(entry);
  const aheadOf = (entry) => dayKeyDiff(today, speaksOn(entry, ctx));
  const next = entries.find((entry) => counts(entry) && aheadOf(entry) >= (evening ? 2 : 1) && aheadOf(entry) <= NEXT_WITHIN);
  if (!next) return null;

  const isArrival = comesHome(next, ctx);
  const at = isArrival ? next.end : next.start;
  const goal = goalOf(next);
  const bring = bringClause(next.bring, ctx);
  return lineFor(next, 'next', ctx, {
    rank: 4,
    when: { day: capital(dayWord(speaksOn(next, ctx), today, locale)), time: next.allDay ? '' : clock(at) },
    ...(isTravel(next)
      ? { main: journeyText(next, ctx), detail: [...(ctx.isCancelled(next) ? [plain(say.journeyCancelled)] : [remindClause(next), !isArrival && bring])] }
      : withEnd(next, [next.moved && movedClause(next, ctx), goal !== next.start && plain(say.meet(clock(goal))), remindClause(next), bring], ctx)),
    actAt: at,
    until: at,
  });
};

module.exports = { buildLines, nextLine };
