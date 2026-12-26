// Where the words of a line come from, for "Why is this here?" in the admin.
//   { what: 'person' | 'start' | 'tentative' | 'place' | 'journey' | 'bring' | 'remind' | 'other', value, evidence, calendar? }
//   { what: 'live', value: kind of lookup, evidence: 'provider', source, status, approximate, observedAt }
//   { what: 'unasked', value: kind of lookup, evidence: 'calendar', calendar, calendarId }   nobody is asked about it, because its
//                                                                       calendar of work stays in the house

const { isDeepStrictEqual } = require('node:util');
const { formatLocalTime } = require('../time/zone');
const { BINS_BY_HAND } = require('./who');

const known = (what, value, evidence, more) => (value ? [{ what, value, evidence, ...more }] : []);

const ofEntry = (entry, { calendarNameOf, calendarIdOf, timeZone }) => [
  ...entry.about.flatMap(({ name, evidence }) => known('person', name, evidence)),
  ...known('start', entry.allDay ? entry.day : formatLocalTime(entry.start, timeZone), calendarIdOf(entry.id) === BINS_BY_HAND ? 'user' : 'calendar', { calendar: calendarNameOf(entry.id) }),
  ...known('tentative', entry.tentative && 'not fixed yet', entry.tentative),
  ...known('place', entry.place.value, entry.place.evidence),
  ...known('journey', entry.journey?.number || entry.journey?.to, entry.journey?.evidence),
  ...['user', 'notes'].flatMap((evidence) => known('bring', entry.bring.filter((thing) => thing.evidence === evidence).map(({ name }) => name).join(', '), evidence)),
  ...known('remind', entry.remind, 'user'),
];

// What somebody misses in the line: the delay of the train, or when to leave.
const ofUnasked = (entry, { isUnasked, calendarNameOf, calendarIdOf }) => {
  const what = (entry.journey?.number && entry.journey.mode) || (entry.place.value && !entry.journey && 'route');
  return known('unasked', isUnasked(entry.id) && what, 'calendar', { calendar: calendarNameOf(entry.id), calendarId: calendarIdOf(entry.id) });
};

const ofLive = ({ key, source, status, approximate, observedAt }) => ({
  what: 'live', value: key.split(':')[0], evidence: 'provider', source, status, approximate, observedAt: new Date(observedAt).toISOString(),
});

//   basis    one of composeCard()
//   context  { entries, live, calendarNameOf, calendarIdOf: (entry id) -> name or id, isUnasked: (entry id) -> boolean, timeZone }
const evidenceOf = ({ ids, named, live: keys }, { entries, live, ...context }) => {
  const byId = (id) => entries.filter((entry) => entry.id === id);
  const all = [
    ...ids.flatMap(byId).flatMap((entry) => [...ofEntry(entry, context), ...ofUnasked(entry, context)]),
    ...named.flatMap(byId).flatMap((entry) => known('other', entry.title, 'calendar', { calendar: context.calendarNameOf(entry.id) })),
    ...keys.map((key) => ofLive(live[key])),
  ];
  // Three bins of one calendar are three times the same.
  return all.filter((each, index) => index === all.findIndex((other) => isDeepStrictEqual(other, each)));
};

module.exports = { evidenceOf };
