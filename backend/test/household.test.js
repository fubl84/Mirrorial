const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeHousehold } = require('../src/config/household');
const { normalizeEventHintRules } = require('../src/settings/version1');

test('a household from before stays as it was', () => {
  const old = {
    home: { label: 'Zuhause', address: 'Hamburg', location: { name: 'Hamburg', latitude: 53.57, longitude: 9.95, timezone: 'Europe/Berlin' } },
    members: [{ id: 'm1', name: 'Lena', nickname: 'Leni', birthdate: '1986-04-02', calendarIds: ['lena'], tags: ['Physio'], shareInBrief: true, allowAgeReveal: false, commute: { mode: 'bike' }, places: { work: { label: 'Büro', address: 'Hafen 1', location: null } } }],
    savedPlaces: [{ id: 'p1', name: 'Musikschule', address: 'Mittelweg 42, Hamburg', category: 'kids', indoor: true, tags: ['Flöte'], location: null }],
  };
  const { home, members: [lena], savedPlaces } = normalizeHousehold(old);
  assert.deepEqual(home, old.home);
  assert.deepEqual({ ...lena, places: { work: lena.places.work } }, { ...old.members[0], emails: [] });
  assert.deepEqual(savedPlaces, old.savedPlaces);
});

test('the addresses of a member, the marks of the calendars and the usual way to travel are kept', () => {
  const household = normalizeHousehold({
    members: [{ name: 'Lena', emails: [' Lena@Example.org ', 'lena@example.org', 'no address'] }],
    calendarRoles: { jonas_work: { role: 'person', work: true }, days: { role: 'info', info: 'school_holidays' } },
    travelMode: 'bike',
  });
  assert.deepEqual(household.members[0].emails, ['lena@example.org']);
  assert.deepEqual(household.calendarRoles, {
    jonas_work: { role: 'person', info: null, work: true },
    days: { role: 'info', info: 'school_holidays', work: false },
  });
  assert.equal(household.travelMode, 'bike');
  assert.deepEqual(normalizeHousehold(household), household, 'reading it again changes nothing');
});

test('a mark that nobody can read is no mark', () => {
  const { calendarRoles, travelMode } = normalizeHousehold({
    calendarRoles: { a: { role: 'boss' }, b: null, c: 'person', d: { role: 'info', info: 'gossip' }, e: { role: 'shared', info: 'bins', work: 'yes' } },
    travelMode: 'rocket',
  });
  assert.deepEqual(calendarRoles, { d: { role: 'info', info: 'other', work: false }, e: { role: 'shared', info: null, work: false } });
  assert.equal(travelMode, '');
  ['auto', undefined, null].forEach((mode) => assert.equal(normalizeHousehold({ travelMode: mode }).travelMode, ''));
});

test('a broken household still loads, with everything in it that can be read', () => {
  const empty = normalizeHousehold({});
  [undefined, null, 'text', 7, [], { home: null, members: null, savedPlaces: {}, calendarRoles: [] }].forEach((broken) => {
    assert.deepEqual(normalizeHousehold(broken), empty);
  });
  const { members, savedPlaces } = normalizeHousehold({
    members: [null, 'Jonas', { name: 'Lena', tags: 'Physio', calendarIds: [null, 7, 'lena'], commute: null, places: 'home' }],
    savedPlaces: [null, { name: 'Musikschule', tags: [null, 'Flöte'] }],
  });
  assert.deepEqual(members.map(({ name, tags, calendarIds }) => ({ name, tags, calendarIds })), [{ name: 'Lena', tags: [], calendarIds: ['lena'] }]);
  assert.deepEqual(savedPlaces.map(({ name, tags }) => ({ name, tags })), [{ name: 'Musikschule', tags: ['Flöte'] }]);
});

// ---- the answers of the family, stored among the old event rules ----

const ANSWER = {
  id: 'r1', origin: 'answer', createdAt: '2026-03-16T18:00:00.000Z', enabled: true, match: { scope: 'series', uid: 'physio', title: 'Physio' }, people: ['m2'],
};

test('every part of an answer is stored', () => {
  const answers = [
    ANSWER,
    { ...ANSWER, id: 'r2', match: { scope: 'entry', id: 'e1', title: 'Reise', start: '2026-03-17' }, journey: { to: 'New York', zone: 'America/New_York' }, note: 'mit Karl', oldText: 'Warne bei Regen.\nTaxi, in bad weather' },
    { ...ANSWER, id: 'r3', people: undefined, match: { scope: 'words', words: ['Flöte'] }, placeId: 'p1', bring: 'Noten', remind: 'Denk dran: Taxi vorbestellen!', early: 10, mode: 'bike', outdoor: true, routine: false, pin: true },
    { ...ANSWER, id: 'r4', people: undefined, nobody: true, hide: true, skip: true, journey: false, place: 'Mittelweg 42, Hamburg', enabled: false },
  ].map((rule) => JSON.parse(JSON.stringify(rule)));
  assert.deepEqual(normalizeEventHintRules(answers), answers);
});

test('what an answer cannot say is left out, and an answer without anything to match is dropped', () => {
  const [rule] = normalizeEventHintRules([{ ...ANSWER, people: ['m2', 7, null], early: 'soon', mode: 'auto', hide: 'yes', journey: 'Berlin', bring: '  ', keywords: ['x'], evil: true }]);
  assert.deepEqual(rule, ANSWER);
  const unusable = [{ scope: 'words', words: [] }, { scope: 'words', words: 'Physio' }, { scope: 'series' }, { scope: 'entry', title: 'x' }, { scope: 'all' }, 'words'];
  assert.deepEqual(normalizeEventHintRules(unusable.map((match) => ({ ...ANSWER, match }))), []);
});
