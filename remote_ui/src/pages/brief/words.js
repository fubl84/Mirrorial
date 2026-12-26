// What the brief knows and does, as sentences in the language of the page.

const DAY = 24 * 3600000;

// An entry of the whole day has a date like "2026-03-17", without a time.
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const dateOf = (value) => new Date(isDate(value) ? `${value}T00:00` : value);
const midnightOf = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const daysBetween = (from, to) => Math.round((midnightOf(to) - midnightOf(from)) / DAY);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const seriesOf = ({ id, recurringEventId }) => recurringEventId || id;
// Whether it is always on the same day of the week. A calendar of Google does not say how often something repeats.
const isWeekly = (event, events) => {
  if (!event.isRecurring) return false;
  const start = dateOf(event.start);
  const others = events.filter((other) => seriesOf(other) === seriesOf(event)).map((other) => dateOf(other.start));
  return others.every((other) => other.getDay() === start.getDay()) && (event.everyDays === 7 || others.some((other) => Math.abs(daysBetween(start, other)) === 7));
};

// The keyword of a child in "Elternabend 3b" says what it is about. The child does not go there.
const isForParents = (title) => /(^|\P{L})(eltern|parent)/iu.test(title);

const REASONS_WITH = [
  [/^(.+): away$/, 'away', (names) => [names, !/ (?:und|and) /.test(names)]],
  [/^named in the line about "(.+)"$/, 'named', (title) => [title]],
  [/^no room/, 'noRoom'],
  [/^a broken text was left out/, 'broken'],
];

//   texts   from useTexts()
//   family  { members, savedPlaces }, as the mirror has it
export const makeWords = ({ brief: t, connections, format }, { members, savedPlaces }) => {
  const weekday = new Intl.DateTimeFormat(format.locale, { weekday: 'long' });
  const nameOf = (id) => members.find((member) => member.id === id)?.name || t.rules.gone;
  const namesOf = (ids) => format.list(ids.map(nameOf));

  // Today, tomorrow, Wednesday, 19 March
  const dayOf = (value) => {
    const date = dateOf(value);
    const days = daysBetween(new Date(), date);
    if (Math.abs(days) <= 1) return { text: format.inDays(days), isBare: true };
    return { text: days > 1 && days < 7 ? weekday.format(date) : format.dayOfYear(date) };
  };
  const onDay = (value) => {
    const { text, isBare } = dayOf(value);
    return isBare ? text : t.on(text);
  };
  // Tomorrow, 07:00
  const moment = (value) => `${capital(dayOf(value).text)}, ${isDate(value) ? t.sheet.allDay : format.clock(value)}`;
  const span = ({ start, end, isAllDay }) => (isAllDay || !end ? moment(start) : `${moment(start)} - ${format.clock(end)}`);

  const effects = (rule) => {
    const { effects: does } = t;
    const place = savedPlaces.find(({ id }) => id === rule.placeId)?.name || rule.place;
    return [
      rule.hide && does.hide,
      rule.nobody && does.nobody,
      rule.people?.length > 0 && does.people(namesOf(rule.people)),
      rule.tentative && does.tentative,
      rule.journey === false && does.noJourney,
      rule.journey && does.journey(rule.journey.to),
      rule.routine === true && does.routine,
      rule.routine === false && does.noRoutine,
      rule.pin && does.pin,
      place && does.place(place),
      rule.bring && does.bring(rule.bring),
      rule.remind && does.remind(rule.remind),
      rule.early !== undefined && does.early(rule.early),
      rule.mode && does.mode[rule.mode],
      rule.outdoor && does.outdoor,
      rule.skip && does.skip,
    ].filter(Boolean).join(' ');
  };

  const evidence = ({ what, value, evidence: by, calendar, source, status, approximate, observedAt }) => {
    const { evidence: says } = t;
    if (what === 'start') {
      const time = isDate(value) ? capital(dayOf(value).text) : value;
      return by === 'user' ? says.byHand(time) : says.start(time, calendar);
    }
    if (what === 'other') return says.other(value, calendar);
    if (what === 'remind') return says.remind(value);
    if (what === 'unasked') return (says.unasked[value] ?? says.unasked.route)(calendar);
    if (what === 'live') {
      const name = says.sources[source] ?? connections.names[source] ?? source;
      return [says.live(says.kinds[value] ?? value, name, format.clock(observedAt), status === 'live'), approximate && says.roughly].filter(Boolean).join(' ');
    }
    if (what === 'tentative') return says.tentative[by] ?? says.tentative.calendar;
    return (says[what][by] ?? says[what].notes)(value);
  };

  const reason = (why) => {
    if (t.reasons[why]) return t.reasons[why];
    const [pattern, name, valuesOf] = REASONS_WITH.find(([each]) => each.test(why)) ?? [];
    if (!name) return capital(why);
    return valuesOf ? t.reasonsWith[name](...valuesOf(why.match(pattern)[1])) : t.reasonsWith[name];
  };

  return {
    onDay,
    moment,
    span,
    effects,
    evidence,
    reason,
    titleOf: ({ words, title }) => t.quoted(words ?? [title]),
    nextOf: ({ match, enabled, hide }, next) => {
      if (!enabled) return t.rules.isOff;
      if (hide) return '';
      if (match.scope === 'entry') return t.rules.only(onDay(match.start));
      return next ? t.rules.next(onDay(next.start)) : '';
    },
    // "Who takes Mia to "Schwimmen" on Wednesdays?"
    //   -> { text, child: id of the one child that is meant }
    question: ({ kind, about, label }, event, events) => {
      const when = isWeekly(event, events) ? t.every(weekday.format(dateOf(event.start))) : onDay(event.start);
      if (kind === 'trip') return { text: t.questions.trip(label, when) };
      if (!about.length) return { text: t.questions.forWhom(label, when) };
      if (isForParents(label)) return { text: t.questions.goes(label, when) };
      return { text: t.questions.takes(namesOf(about), label, when), child: about.length === 1 ? about[0] : undefined, isTaking: true };
    },
    repeats: (event, events) => (event.isRecurring ? t.sheet[isWeekly(event, events) ? 'weekly' : 'repeats'] : ''),
  };
};
