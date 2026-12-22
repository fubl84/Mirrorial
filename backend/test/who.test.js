const test = require('node:test');
const assert = require('node:assert/strict');

const { calendarOf } = require('../src/brief/who');
const { answer, words } = require('./briefCorpus/attacks');
const { at, createCalendar, look } = require('./briefCorpus/helper');
const { households } = require('./briefCorpus/scenarios');
const { cpuTimeOf } = require('./helpers/cpuTime');

const DAY = '2026-03-16';
const NAMES = { jonas: 'Jonas', jonas_work: 'Jonas Arbeit', lena: 'Lena', family: 'Familie', both: 'Eltern' };
const { timed } = createCalendar(NAMES);
const household = households.assigned;
const withMember = (id, change) => ({ ...household, members: household.members.map((member) => (member.id === id ? { ...member, ...change } : member)) });

const readAt = (events, options = {}) => look({ events, household, now: at(DAY, '07:00'), ...options });
const people = (title, calendarId = 'family', { event = {}, ...options } = {}) => {
  const [{ about, busy }] = readAt([timed(DAY, '18:00', '19:00', title, calendarId, event)], options).entries;
  const ids = (list) => list.map(({ id }) => id).join();
  return { about: ids(about), busy: ids(busy) };
};
const line = (title, calendarId = 'family', options = {}) => readAt([timed(DAY, '18:00', '19:00', title, calendarId, options.event)], options).text[0];

test('a name counts as a whole word, also with a genitive s', () => {
  assert.equal(people('Abendessen').about, '');
  assert.equal(people('Benotung besprechen').about, '');
  assert.equal(people('Zahnarzt Ben').about, 'm4');
  assert.equal(people('Lenas Geburtstag').about, 'm2');
  assert.equal(people("Lena's birthday").about, 'm2');
});

test('nobody is named without evidence', () => {
  assert.deepEqual(people('Yoga'), { about: '', busy: '' });
  assert.equal(line('Yoga'), '18:00 Yoga');
});

test('a calendar with one owner says whose entry it is, one with two owners does not', () => {
  assert.deepEqual(people('Yoga', 'lena'), { about: 'm2', busy: 'm2' });
  const shared = { ...household, members: household.members.map((member) => (['m1', 'm2'].includes(member.id) ? { ...member, calendarIds: ['both'] } : member)) };
  assert.deepEqual(people('Yoga', 'both', { household: shared }), { about: '', busy: '' });
});

test('a name in the title is stronger than the owner, and takes the owner no time when it is another adult', () => {
  assert.deepEqual(people('Lena Yoga', 'jonas'), { about: 'm2', busy: 'm2' });
  assert.deepEqual(people('Zahnarzt Mia', 'jonas'), { about: 'm3', busy: 'm3,m1' });
});

test('an invitation names the members by their address', () => {
  assert.deepEqual(people('Elternabend', 'family', { event: { attendees: ['LENA@example.org', 'school@example.org'] } }), { about: 'm2', busy: 'm2' });
});

test('something for a person is not an appointment of that person', () => {
  assert.equal(line('Geschenk für Lena kaufen', 'jonas'), '18:00 Jonas: Geschenk für Lena kaufen');
});

test('a first name in front of another surname is a stranger', () => {
  assert.equal(line('Treffen Lena Vogt'), '18:00 Treffen Lena Vogt');
  assert.equal(line('Konzert Lena und Jonas'), '18:00 Jonas und Lena: Konzert');
  const withSurname = withMember('m2', { name: 'Lena Bergmann' });
  assert.equal(line('Zahnarzt Lena Bergmann', 'family', { household: withSurname }), '18:00 Lena: Zahnarzt');
});

test('a form of address in front of a name means somebody else', () => {
  ['Termin Frau Jonas', 'Telefonat Dr. Ben', 'Besuch bei Tante Mia', 'Laternenumzug St. Jonas', 'Dinner with Mrs Jonas', 'Aunt Mia visits'].forEach((title) => {
    assert.deepEqual(people(title), { about: '', busy: '' }, title);
    assert.equal(line(title), `18:00 ${title}`);
  });
  assert.equal(people('Familie: Lena zum Zahnarzt').about, 'm2', 'a colon ends the form of address');
  assert.equal(people('Kaffee mit Oma Lena', 'family', { household: withMember('m2', { nickname: 'Oma Lena' }) }).about, 'm2', 'the family calls her that');
});

test('a name that is part of a longer name is somebody or something else', () => {
  ['Zahnarzt Anna-Lena', 'Jonas-Kirche Basar', 'Treffpunkt Ben-Gurion-Platz'].forEach((title) => assert.equal(line(title), `18:00 ${title}`));
  assert.equal(line('Zahnarzt Mia-Ben'), '18:00 Mia und Ben: Zahnarzt');
});

test('who is missing or replaced is not there', () => {
  const yoga = timed(DAY, '18:00', '19:00', 'Yoga', 'lena', { isRecurring: true, everyDays: 7 });
  ['Kino ohne Lena', 'Dinner without Lena', 'Elternabend Jonas statt Lena'].forEach((title) => (
    assert.doesNotMatch(readAt([timed(DAY, '18:00', '19:00', title, 'family'), yoga]).text.join(), /Überschneidet/, title)));
});

test('in a work calendar only the full name is a member', () => {
  const withSurname = withMember('m2', { name: 'Lena Bergmann' });
  assert.equal(people('Gespräch Lena', 'jonas_work', { household: withSurname }).about, 'm1');
  assert.equal(people('Gespräch Lena Bergmann', 'jonas_work', { household: withSurname }).about, 'm2');
});

test('the reader model can take a first name away, but never a full name', () => {
  const withSurname = withMember('m2', { name: 'Lena Bergmann' });
  const readings = (event) => new Map([[event.id, { namesake: true }]]);
  const about = (title) => {
    const event = timed(DAY, '18:00', '19:00', title, 'family');
    return readAt([event], { household: withSurname, readings: readings(event) }).entries[0].about.map(({ id }) => id);
  };
  assert.deepEqual(about('Lena kommt vorbei'), []);
  assert.deepEqual(about('Lena Bergmann kommt vorbei'), ['m2']);
});

test('a reading of a work calendar is not used', () => {
  const event = timed(DAY, '18:00', '19:00', 'Vortrag', 'jonas_work');
  const readings = new Map([[event.id, { bring: ['Laptop'], meet: '17:30', namesake: false }]]);
  assert.deepEqual(readAt([event], { readings }).text, ['18:00 Jonas: Vortrag']);
});

test('the name moves in front of the title only when nothing is lost', () => {
  assert.equal(line('Zahnarzt Mia'), '18:00 Mia: Zahnarzt');
  assert.equal(line('Mia: Zahnarzt'), '18:00 Mia: Zahnarzt');
  assert.equal(line('Mia und Ben Schwimmen'), '18:00 Mia und Ben: Schwimmen');
  assert.equal(line('Abendessen mit Lena'), '18:00 Abendessen mit Lena');
  assert.equal(line('Mia nicht beim Training'), '18:00 Mia nicht beim Training');
  assert.equal(line('Kinderarzt Ben U8'), '18:00 Kinderarzt Ben U8');
  assert.equal(line('Ben abholen'), '18:00 Ben abholen');
});

test('the mirror uses the nickname', () => {
  assert.equal(line('Yoga', 'lena', { household: withMember('m2', { nickname: 'Leni' }) }), '18:00 Leni: Yoga');
});

test('several nicknames are separated by commas: each names the person in a title, and the mirror uses the first', () => {
  const several = withMember('m1', { nickname: 'Jonas, Joni,Onkel Jo ,' });
  ['Zahnarzt Joni', 'Jonis Zahnarzt', 'Zahnarzt Onkel Jo', 'Zahnarzt Jonas'].forEach((title) => (
    assert.deepEqual(people(title, 'family', { household: several }), { about: 'm1', busy: 'm1' }, title)));
  assert.equal(line('Zahnarzt Joni', 'family', { household: several }), '18:00 Jonas: Zahnarzt');
  assert.equal(line('Joni: Zahnarzt', 'family', { household: several }), '18:00 Jonas: Zahnarzt');
  assert.equal(line('Zahnarzt Jonathan', 'family', { household: several }), '18:00 Zahnarzt Jonathan');
  assert.equal(line('Yoga', 'jonas', { household: withMember('m1', { nickname: 'Joni, Jo' }) }), '18:00 Joni: Yoga');
  assert.equal(line('Yoga', 'jonas', { household: withMember('m1', { nickname: ' , ' }) }), '18:00 Jonas: Yoga', 'commas alone are no nickname');
});

test('a member is a child until 14, or when a keyword says so', () => {
  const isChild = (change) => readAt([timed(DAY, '18:00', '19:00', 'Kino Ben', 'family')], { household: withMember('m4', change) }).entries[0].about[0].child;
  assert.equal(isChild({ birthdate: '2012-03-17' }), true);
  assert.equal(isChild({ birthdate: '2012-03-16' }), false);
  assert.equal(isChild({ birthdate: '' }), false);
  assert.equal(isChild({ birthdate: '', tags: ['Kind'] }), true);
});

test('a member who does not want to be in the brief is not in it', () => {
  const quiet = withMember('m2', { shareInBrief: false });
  assert.deepEqual(readAt([timed(DAY, '18:00', '19:00', 'Yoga', 'lena')], { household: quiet }).text, []);
  assert.deepEqual(readAt([timed(DAY, '18:00', '19:00', 'Zahnarzt Lena', 'family')], { household: quiet }).text, []);
  assert.deepEqual(readAt([timed(DAY, '18:00', '19:00', 'Kino Mia', 'lena')], { household: quiet }).text, [], 'her calendar stays private');
  ['Geschenk für Lena', 'Kino ohne Lena', 'Auto von Lena holen'].forEach((title) => (
    assert.deepEqual(readAt([timed(DAY, '18:00', '19:00', title, 'jonas')], { household: quiet, answers: [answer(words('Auto'), { people: ['m1'] })] }).text, [], title)));
});

test('nobody is said to be busy when the time of one adult is unknown', () => {
  const events = [
    timed(DAY, '16:00', '16:15', 'Ben abholen', 'family', { isRecurring: true, everyDays: 7 }),
    timed(DAY, '15:00', '18:00', 'Workshop', 'jonas'),
    timed(DAY, '15:00', '18:00', 'Teamtag', 'lena'),
  ];
  assert.match(readAt(events).text.join('\n'), /Wer übernimmt\? Jonas: Workshop bis 18:00 · Lena: Teamtag bis 18:00/);
  assert.doesNotMatch(readAt(events, { household: withMember('m2', { shareInBrief: false }) }).text.join('\n'), /Wer übernimmt|Lena/);
});

test('a pick-up that names the child by any of its nicknames asks who takes over', () => {
  const [workshop, teamDay] = [timed(DAY, '15:00', '18:00', 'Workshop', 'jonas'), timed(DAY, '15:00', '18:00', 'Teamtag', 'lena')];
  ['Ben abholen', 'Benni abholen', 'Bennibär von der Kita abholen'].forEach((title) => {
    const events = [timed(DAY, '16:00', '16:15', title, 'family'), workshop, teamDay];
    assert.match(readAt(events, { household: withMember('m4', { nickname: 'Benni, Bennibär' }) }).text.join(), /Wer übernimmt\?/, title);
  });
});

test('the same appointment written down twice does not clash with itself', () => {
  const twice = (own, shared) => readAt([timed(DAY, '18:00', '19:00', 'Zahnarzt', 'lena', own), timed(DAY, '18:00', shared.to || '19:00', shared.title, 'family', shared)]).text;
  assert.deepEqual(twice({ location: 'Praxis Sommer' }, { title: 'Zahnarzt Lena', location: 'Praxis Sommer, Hamburg' }), ['18:00 Lena: Zahnarzt']);
  assert.doesNotMatch(twice({}, { title: 'Zahnarzt Lena', to: '19:30' }).join(), /Überschneidet/);
  assert.match(twice({}, { title: 'Lena Elternabend' }).join(), /Überschneidet/);
});

test('titles full of names do not hold up the brief', () => {
  const costOf = (word) => {
    const events = Array.from({ length: 60 }, (_, index) => timed(DAY, '18:00', '19:00', `${word.repeat(10)}${index}`, 'family'));
    return cpuTimeOf(() => readAt(events));
  };
  const [names, others] = [costOf('Lena Mia Jonas Ben '), costOf('Kino Chor Garten Tee ')];
  assert.ok(names < 10 * others, `${names} ms, and ${others} ms for other words`);
});

test('a calendar has the role the user saved, else the one its owner or its id gives it', () => {
  const role = (id, name, roles = {}) => {
    const { role: value, info, work } = calendarOf(id, { ...household, calendarRoles: roles }, name);
    return { role: value, info, work };
  };
  assert.deepEqual(role('jonas', 'Jonas'), { role: 'person', info: null, work: false });
  assert.deepEqual(role('new', 'Verein'), { role: 'shared', info: null, work: false });
  assert.deepEqual(role('de.german#holiday@group.v.calendar.google.com', 'Feiertage'), { role: 'info', info: 'holidays', work: false });
  assert.deepEqual(role('addressbook#contacts@group.v.calendar.google.com', 'Geburtstage'), { role: 'info', info: 'birthdays', work: false });
  assert.deepEqual(role('jonas', 'Jonas', { jonas: { role: 'info', info: 'bins' } }), { role: 'info', info: 'bins', work: false });
});

test('a calendar whose name says work is a work calendar until the user says otherwise', () => {
  const isWork = (name, roles) => calendarOf('jonas', { ...household, calendarRoles: roles }, name).work;
  ['Büro', 'Buero', 'Jonas Arbeit', 'Arbeitskalender', 'Arbeits-Kalender', 'Dienstplan', 'Dienste Lena', 'Bürotermine', 'Praxiskalender', 'Schichtplan', 'Workcalendar', 'Jobs', 'My shifts']
    .forEach((name) => assert.equal(isWork(name), true, name));
  ['Dienstag', 'Dienstagsgruppe', 'Dienstags Turnen', 'Jobst', 'Familie Burow', 'Workshop Urlaub', 'Workout', 'Bürokratie', 'Arbeiterwohlfahrt', 'Klassenarbeiten', 'Gottesdienst', 'Familie', '']
    .forEach((name) => assert.equal(isWork(name), false, name));
  assert.equal(isWork('Jonas Arbeit', { jonas: { role: 'person', work: false } }), false);
});
