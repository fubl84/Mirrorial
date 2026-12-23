// Where the words of a line come from, for "Why is this here?" in the admin.
//   { what: 'person' | 'start' | 'tentative' | 'place' | 'journey' | 'bring' | 'remind' | 'other', value, evidence, calendar? }
//   { what: 'live', value: kind of lookup, evidence: 'provider', source, status, approximate, observedAt }

const { formatLocalTime } = require('../time/zone');

const known = (what, value, evidence, more) => (value ? [{ what, value, evidence, ...more }] : []);

const ofEntry = (entry, { calendarNameOf, timeZone }) => [
  ...entry.about.flatMap(({ name, evidence }) => known('person', name, evidence)),
  ...known('start', entry.allDay ? entry.day : formatLocalTime(entry.start, timeZone), 'calendar', { calendar: calendarNameOf(entry.id) }),
  ...known('tentative', entry.tentative && 'not fixed yet', entry.tentative),
  ...known('place', entry.place.value, entry.place.evidence),
  ...known('journey', entry.journey?.number || entry.journey?.to, entry.journey?.evidence),
  ...['user', 'notes'].flatMap((evidence) => known('bring', entry.bring.filter((thing) => thing.evidence === evidence).map(({ name }) => name).join(', '), evidence)),
  ...known('remind', entry.remind, 'user'),
];

const ofLive = ({ key, source, status, approximate, observedAt }) => ({
  what: 'live', value: key.split(':')[0], evidence: 'provider', source, status, approximate, observedAt: new Date(observedAt).toISOString(),
});

//   basis    one of composeCard()
//   context  { entries, live, calendarNameOf: (entry id) -> name, timeZone }
const evidenceOf = ({ ids, named, live: keys }, { entries, live, ...context }) => {
  const byId = (id) => entries.filter((entry) => entry.id === id);
  return [
    ...ids.flatMap(byId).flatMap((entry) => ofEntry(entry, context)),
    ...named.flatMap(byId).flatMap((entry) => known('other', entry.title, 'calendar', { calendar: context.calendarNameOf(entry.id) })),
    ...keys.map((key) => ofLive(live[key])),
  ];
};

module.exports = { evidenceOf };
