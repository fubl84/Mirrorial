const test = require('node:test');
const assert = require('node:assert/strict');

const { parseIcsEvents } = require('../src/calendar/icsParser');
const { cpuTimeOf } = require('./helpers/cpuTime');

const lines = (...rows) => rows.join('\r\n');
const parse = (text, extra = {}) => parseIcsEvents({
  sourceId: 'src',
  calendarId: 'cal',
  calendarSummary: 'Family',
  text,
  timeMin: '2026-04-09T00:00:00Z',
  timeMax: '2026-04-30T00:00:00Z',
  ...extra,
});

test('alarms inside an event no longer overwrite its description', () => {
  const [event] = parse(lines(
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:a1',
    'DTSTART:20260410T100000Z',
    'DTEND:20260410T110000Z',
    'SUMMARY:Zahnarzt',
    'DESCRIPTION:Bring the insurance card',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Reminder',
    'TRIGGER:-PT15M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ));
  assert.equal(event.description, 'Bring the insurance card');
});

test('an event without its own description is not given the alarm text', () => {
  const [event] = parse(lines(
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:a2',
    'DTSTART:20260410T100000Z',
    'DTEND:20260410T110000Z',
    'SUMMARY:Dinner',
    'BEGIN:VALARM',
    'DESCRIPTION:Reminder',
    'END:VALARM',
    'END:VEVENT',
  ));
  assert.equal(event.description, '');
});

test('a title that nobody could read to its end is cut', () => {
  const titleOf = (summary) => parse(lines('BEGIN:VEVENT', 'UID:t', 'DTSTART:20260410T100000Z', 'DTEND:20260410T110000Z', `SUMMARY:${summary}`, 'END:VEVENT'))[0].title;
  assert.equal(titleOf('Lena '.repeat(8000)), `${'Lena '.repeat(40).trim()}…`);
  assert.equal(titleOf('x'.repeat(200)), 'x'.repeat(200));
  assert.equal(titleOf(`${'x'.repeat(199)}🎂🎂`), `${'x'.repeat(199)}…`, 'never half a character');
  assert.equal(titleOf(''), '(No title)');
});

test('events the owner declined are flagged, others are not, and nothing is guessed without addresses', () => {
  const text = lines(
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:d1',
    'DTSTART:20260410T100000Z',
    'DTEND:20260410T110000Z',
    'SUMMARY:Team lunch',
    'ATTENDEE;CN="Doe; Jane";PARTSTAT=DECLINED:mailto:Jane@Example.com',
    'ATTENDEE;PARTSTAT=ACCEPTED:mailto:bob@example.com',
    'END:VEVENT',
  );
  assert.equal(parse(text, { ownerEmails: ['jane@example.com'] })[0].declined, true);
  assert.equal(parse(text, { ownerEmails: ['bob@example.com'] })[0].declined, false);
  assert.equal(parse(text)[0].declined, false);
  assert.deepEqual(parse(text)[0].attendees, ['jane@example.com', 'bob@example.com']);
});

test('quoted parameters with colons do not break date parsing', () => {
  const [event] = parse(lines(
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:q1',
    'DTSTART:20260410T100000Z',
    'DTEND:20260410T110000Z',
    'SUMMARY:Call',
    'ORGANIZER;CN="Boss: The Great":mailto:boss@example.com',
    'END:VEVENT',
  ));
  assert.equal(event.title, 'Call');
  assert.equal(event.start, '2026-04-10T10:00:00Z');
});

const series = (dtstart, rrule, extra = []) => lines(
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'UID:series',
  `DTSTART:${dtstart}`,
  `RRULE:${rrule}`,
  'SUMMARY:Klavier Mia',
  ...extra,
  'END:VEVENT',
  'END:VCALENDAR',
);

test('a weekly series that began in 2019 is still there, one that ended is not', () => {
  // 3 September 2019 is a Tuesday.
  assert.deepEqual(parse(series('20190903T140000Z', 'FREQ=WEEKLY')).map((event) => event.start), [
    '2026-04-14T14:00:00Z', '2026-04-21T14:00:00Z', '2026-04-28T14:00:00Z',
  ]);
  assert.deepEqual(parse(series('20190903T140000Z', 'FREQ=WEEKLY;UNTIL=20240625T140000Z')), []);
});

test('a two-weekly series from 2019 stays in its own weeks', () => {
  // Every second Tuesday from 3 September 2019: 14 April 2026 is 345 weeks later, so it is a week off.
  assert.deepEqual(parse(series('20190903T140000Z', 'FREQ=WEEKLY;INTERVAL=2')).map((event) => event.start), [
    '2026-04-21T14:00:00Z',
  ]);
});

test('an old series falls on its own days only, however its rule is written', () => {
  const days = (dtstart, rrule) => parse(series(dtstart, rrule), { timeMax: '2026-05-31T00:00:00Z' }).map((event) => event.start.slice(5, 10));
  assert.deepEqual(days('20190902T080000Z', 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR').slice(0, 5), ['04-09', '04-10', '04-13', '04-14', '04-15']);
  assert.deepEqual(days('20190930T080000Z', 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1'), ['04-30', '05-29'], 'last workday of the month');
  assert.deepEqual(days('20190512T080000Z', 'FREQ=YEARLY;BYMONTH=5;BYDAY=2SU'), ['05-10'], 'second Sunday in May');
  assert.deepEqual(days('20190512T080000Z', 'FREQ=YEARLY;BYMONTH=5;BYDAY=SU;BYSETPOS=2'), ['05-10'], 'the same, as Outlook writes it');
  assert.deepEqual(days('20190512T080000Z', 'FREQ=YEARLY;INTERVAL=2;BYMONTH=5;BYDAY=2SU'), [], 'odd years only');
});

test('a series keeps to the months and weekdays its rule is limited to', () => {
  const days = (dtstart, rrule, timeMin, timeMax) => parse(series(dtstart, rrule), { timeMin, timeMax }).map((event) => event.start.slice(5, 10));
  const spring = ['2026-02-20T00:00:00Z', '2026-04-20T00:00:00Z'];
  // 1 October 2019 is a Tuesday: swimming on Tuesdays, October to March only.
  assert.deepEqual(days('20191001T140000Z', 'FREQ=WEEKLY;BYMONTH=1,2,3,10,11,12', ...spring), ['02-24', '03-03', '03-10', '03-17', '03-24', '03-31']);
  assert.deepEqual(days('20190115T140000Z', 'FREQ=MONTHLY;BYMONTH=1,3,5;BYMONTHDAY=15', ...spring), ['03-15']);
  assert.deepEqual(days('20190310T140000Z', 'FREQ=YEARLY;BYMONTH=3,9;BYDAY=2SU', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'), ['03-08', '09-13']);
  assert.deepEqual(days('20190415T140000Z', 'FREQ=YEARLY;BYMONTH=4,10', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'), ['04-15', '10-15']);
  assert.deepEqual(days('20190415T140000Z', 'FREQ=YEARLY;INTERVAL=2;BYMONTH=4,10', '2026-01-01T00:00:00Z', '2026-12-31T00:00:00Z'), []);
  // Every second day, but never on a weekend; 6 April 2026 is a Monday.
  assert.deepEqual(days('20260406T140000Z', 'FREQ=DAILY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR', '2026-04-06T00:00:00Z', '2026-04-21T00:00:00Z'),
    ['04-06', '04-08', '04-10', '04-14', '04-16', '04-20']);
  assert.deepEqual(days('20260406T140000Z', 'FREQ=DAILY;INTERVAL=2;BYDAY=MO,TU,WE,TH,FR;COUNT=4', '2026-04-09T00:00:00Z', '2026-04-21T00:00:00Z'),
    ['04-10', '04-14'], 'COUNT counts the days that take place');
});

test('how long ago a series began does not matter', () => {
  // 5 January 1960 is a Tuesday.
  assert.deepEqual(parse(series('19600105T140000Z', 'FREQ=WEEKLY')).map((event) => event.start), [
    '2026-04-14T14:00:00Z', '2026-04-21T14:00:00Z', '2026-04-28T14:00:00Z',
  ]);
  assert.deepEqual(parse(series('19040415T140000Z', 'FREQ=MONTHLY')).map((event) => event.start), ['2026-04-15T14:00:00Z']);
});

test('a multi-day series shows the occurrence that is already running', () => {
  // Every second Monday to Friday; 6 April 2026 is one of these Mondays, the window begins on the 9th.
  const trips = parse(lines(
    'BEGIN:VEVENT',
    'UID:trip',
    'DTSTART;VALUE=DATE:20260112',
    'DTEND;VALUE=DATE:20260117',
    'RRULE:FREQ=WEEKLY;INTERVAL=2',
    'SUMMARY:Dienstreise Jonas',
    'END:VEVENT',
  ));
  assert.deepEqual(trips.map((event) => [event.start, event.end]), [['2026-04-06', '2026-04-11'], ['2026-04-20', '2026-04-25']]);
});

test('an absurd interval neither hangs the sync nor takes the other entries along', { timeout: 5000 }, () => {
  ['DTSTART;TZID=Europe/Berlin:20190415T160000', 'DTSTART:20190415T140000Z', 'DTSTART;VALUE=DATE:20190415'].forEach((dtstart) => {
    ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].forEach((freq) => {
      const titles = parse(lines(
        'BEGIN:VEVENT', 'UID:odd', dtstart, `RRULE:FREQ=${freq};INTERVAL=999999999`, 'SUMMARY:Unsinn', 'END:VEVENT',
        'BEGIN:VEVENT', 'UID:single', 'DTSTART:20260424T090000Z', 'SUMMARY:Zahnarzt', 'END:VEVENT',
      )).map((event) => event.title);
      assert.deepEqual(titles, ['Zahnarzt'], `${freq} ${dtstart}`);
    });
  });
});

test('every occurrence of a series says after how many days it repeats', () => {
  const everyDays = (rrule) => Array.from(new Set(parse(series('20260407T140000Z', rrule), { timeMax: '2028-05-01T00:00:00Z' })
    .map((event) => event.everyDays)));
  assert.deepEqual(everyDays('FREQ=DAILY'), [1]);
  assert.deepEqual(everyDays('FREQ=DAILY;INTERVAL=3'), [3]);
  assert.deepEqual(everyDays('FREQ=WEEKLY;BYDAY=TU,TH'), [7]);
  assert.deepEqual(everyDays('FREQ=WEEKLY;INTERVAL=2'), [14]);
  assert.deepEqual(everyDays('FREQ=MONTHLY'), [30]);
  assert.deepEqual(everyDays('FREQ=YEARLY'), [365]);
});

test('an occurrence that was moved still belongs to its series, a single event has no rhythm', () => {
  const events = parse(lines(
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:series',
    'RECURRENCE-ID:20260421T140000Z',
    'DTSTART:20260422T160000Z',
    'SUMMARY:Klavier Mia (verschoben)',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:series',
    'DTSTART:20260414T140000Z',
    'RRULE:FREQ=WEEKLY;COUNT=2',
    'SUMMARY:Klavier Mia',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:single',
    'DTSTART:20260424T090000Z',
    'SUMMARY:Zahnarzt',
    'END:VEVENT',
    'END:VCALENDAR',
  ));
  assert.deepEqual(events.map((event) => [event.title, event.everyDays]), [
    ['Klavier Mia', 7],
    ['Klavier Mia (verschoben)', 7],
    ['Zahnarzt', null],
  ]);
});

test('hundreds of old open-ended series take no longer to read than new ones', () => {
  const costOf = (firstDay) => {
    const text = lines('BEGIN:VCALENDAR', ...Array.from({ length: 300 }, (_, index) => lines(
      'BEGIN:VEVENT',
      `UID:series-${index}`,
      `DTSTART;TZID=Europe/Berlin:${firstDay}T160000`,
      'RRULE:FREQ=WEEKLY',
      'SUMMARY:Klavier Mia',
      'END:VEVENT',
    )), 'END:VCALENDAR');
    return cpuTimeOf(() => assert.equal(parse(text).length, 900, 'three Tuesdays in the window for each'));
  };
  const [old, recent] = [costOf('20120103'), costOf('20260331')];
  assert.ok(old < 5 * recent, `${old} ms, and ${recent} ms for new ones`);
});

test('parseIcsEvents expands weekly RRULE events inside the sync window', () => {
  const events = parseIcsEvents({
    sourceId: 'ics_work',
    calendarId: 'ics_work:https://example.com/work.ics',
    calendarSummary: 'Work',
    text: [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:teaching-1@example.com',
      'DTSTART:20260401T100000',
      'DTEND:20260401T113000',
      'RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20260430T215959Z',
      'SUMMARY:Teaching Seminar',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'),
    timeMin: '2026-04-14T00:00:00.000Z',
    timeMax: '2026-04-22T23:59:59.000Z',
  });

  assert.deepEqual(events.map((event) => event.start), [
    '2026-04-15T10:00:00',
    '2026-04-22T10:00:00',
  ]);
  assert.equal(events.every((event) => event.isRecurring), true);
});

test('parseIcsEvents applies EXDATE and recurrence overrides', () => {
  const events = parseIcsEvents({
    sourceId: 'ics_family',
    calendarId: 'ics_family:https://example.com/family.ics',
    calendarSummary: 'Family',
    text: [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:family-1@example.com',
      'DTSTART:20260401T170000',
      'DTEND:20260401T180000',
      'RRULE:FREQ=WEEKLY;BYDAY=WE;COUNT=4',
      'EXDATE:20260415T170000',
      'SUMMARY:Family recurring',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:family-1@example.com',
      'RECURRENCE-ID:20260422T170000',
      'DTSTART:20260422T190000',
      'DTEND:20260422T200000',
      'SUMMARY:Family moved',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'),
    timeMin: '2026-04-14T00:00:00.000Z',
    timeMax: '2026-04-24T23:59:59.000Z',
  });

  assert.deepEqual(events.map((event) => `${event.title}:${event.start}`), [
    'Family moved:2026-04-22T19:00:00',
  ]);
});

test('parseIcsEvents does not resurrect old COUNT-based weekly series', () => {
  const events = parseIcsEvents({
    sourceId: 'ics_family',
    calendarId: 'ics_family:https://example.com/family.ics',
    calendarSummary: 'Family',
    text: [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:old-cleaner@example.com',
      'DTSTART:20230106T130000',
      'DTEND:20230106T150000',
      'RRULE:FREQ=WEEKLY;BYDAY=FR;COUNT=10',
      'SUMMARY:Reinigung',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'),
    timeMin: '2026-04-14T00:00:00.000Z',
    timeMax: '2026-04-22T23:59:59.000Z',
  });

  assert.equal(events.length, 0);
});

test('parseIcsEvents keeps an open-ended series that began long ago', () => {
  const events = parseIcsEvents({
    sourceId: 'ics_family',
    calendarId: 'ics_family:https://example.com/family.ics',
    calendarSummary: 'Family',
    text: [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:old-physio@example.com',
      'DTSTART:20220107T130000',
      'DTEND:20220107T140000',
      'RRULE:FREQ=WEEKLY;BYDAY=FR',
      'SUMMARY:Physiotherapie',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'),
    timeMin: '2026-04-14T00:00:00.000Z',
    timeMax: '2026-04-22T23:59:59.000Z',
  });

  assert.deepEqual(events.map((event) => event.start), ['2026-04-17T13:00:00']);
});

test('parseIcsEvents keeps recent indefinite recurring events', () => {
  const events = parseIcsEvents({
    sourceId: 'ics_work',
    calendarId: 'ics_work:https://example.com/work.ics',
    calendarSummary: 'Work',
    text: [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:current-teaching@example.com',
      'DTSTART:20260403T130000',
      'DTEND:20260403T143000',
      'RRULE:FREQ=WEEKLY;BYDAY=FR',
      'SUMMARY:Teaching',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'),
    timeMin: '2026-04-14T00:00:00.000Z',
    timeMax: '2026-04-22T23:59:59.000Z',
  });

  assert.deepEqual(events.map((event) => event.start), ['2026-04-17T13:00:00']);
});
