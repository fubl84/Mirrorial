const test = require('node:test');
const assert = require('node:assert/strict');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { refusal } = require('./helpers/server');

// Adding a calendar by link: POST /api/calendars tests it and stores everything that somebody said about it at once.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const LINK = 'https://club.example.org/geheim-turnen.ics';
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen Halle 2', 'END:VCALENDAR', ''].join('\r\n');
const add = (body) => mirror.ask('POST', '/api/calendars', body);
const withClub = () => { mirror.network.answer = (url) => (url === LINK ? ICS : null); };

test('a calendar with its name, colour and person is there after one request, and one undo takes it away', async () => {
  withClub();
  const before = await mirror.readSettings();
  const { status, json, text } = await add({ address: LINK, name: 'Turnen', color: '#ff8bbf', people: ['member_3'], role: 'person' });
  assert.equal(status, 200, text);
  const { id, name, newest, secrets, sections } = json;
  assert.match(id, /^calendar_[0-9a-f]{8}$/);
  assert.equal(name, 'Turnen Halle 2', 'the page can offer it');
  assert.deepEqual(secrets, { [`calendar.${id}`]: { host: 'club.example.org', user: '' } });
  assert.doesNotMatch(text, /geheim/);
  assert.deepEqual(sections.calendars.value.sources.at(-1), { id, type: 'ics', name: 'Turnen', enabled: true, ownerEmails: [] });
  assert.equal(sections.calendars.value.services.calendars.colors[id], '#ff8bbf');
  assert.deepEqual(sections.people.value.household.members[2].calendarIds, [...before.sections.people.value.household.members[2].calendarIds, id]);
  assert.deepEqual(sections.people.value.household.calendarRoles[id], { role: 'person', info: null, work: false });
  assert.equal(mirror.inFile('secrets').secrets[`calendar.${id}`].address, LINK);
  const present = await mirror.readSettings();
  assert.deepEqual([present.sections.people, present.sections.calendars], [sections.people, sections.calendars]);

  assert.equal(newest, 2);
  await mirror.ask('POST', '/api/history/1/restore', { newest });
  assert.deepEqual(await mirror.readSettings(), before);
});

test('a link that is no calendar, or that asks for a password, is not stored and says why', async () => {
  const before = await mirror.readSettings();
  const codeFor = async (answer, body = {}) => {
    mirror.network.answer = answer;
    const { status, json } = await add({ address: LINK, ...body });
    assert.equal(status, 422);
    return json.code;
  };
  assert.equal(await codeFor(() => '<html>Sign in</html>'), 'format');
  assert.equal(await codeFor(() => refusal(401)), 'auth');
  assert.equal(await codeFor(() => refusal(404)), 'not_found');
  assert.equal(await codeFor(() => null), 'network');
  assert.equal(await codeFor(() => ICS, { address: '' }), 'address');
  assert.equal(await codeFor(() => ICS, { address: 'http://169.254.169.254/calendar.ics' }), 'address');
  assert.deepEqual(await mirror.readSettings(), before);
});

test('what cannot be is refused with its place, before anything is stored', async () => {
  withClub();
  const { status, json } = await add({ address: LINK, type: 'outlook', color: 'pink', people: ['member_9'], role: 'boss', ownerEmails: ['nobody'] });
  assert.equal(status, 422);
  assert.deepEqual(json.map(({ path, code }) => `${path} ${code}`).sort(), [
    '/color unreadable', '/ownerEmails/0 unreadable', '/people/member_9 no_such', '/role not_a_choice', '/type not_a_choice',
  ]);
  assert.equal((await mirror.states()).newest, 1);
});

test('"add anyway" stores a calendar whose server is down', async () => {
  const { status, json } = await add({ address: LINK, name: 'Turnen', untested: true });
  assert.equal(status, 200);
  assert.equal(json.sections.calendars.value.sources.at(-1).name, 'Turnen');
});

test('two calendars at the same moment are both there', async () => {
  withClub();
  const answers = await Promise.all(['Turnen', 'Chor'].map((name) => add({ address: LINK, name })));
  assert.deepEqual(answers.map(({ status }) => status), [200, 200]);
  assert.deepEqual((await mirror.readSettings()).sections.calendars.value.sources.slice(-2).map(({ name }) => name).sort(), ['Chor', 'Turnen']);
});

test('the old list of links still works on the new store: colours, a new link, a kept password', async () => {
  const { json: list } = await mirror.ask('GET', '/api/calendar-sources');
  const club = list.sources.find(({ id }) => id === 'calendar_source_5');
  assert.deepEqual([club.url, club.username], ['https://cloud.example.net/remote.php/dav/calendars/jonas/', 'jonas']);
  const before = mirror.inFile('secrets');
  assert.equal((await mirror.ask('POST', '/api/calendar-sources', list)).status, 200);
  assert.deepEqual(mirror.inFile('secrets'), before);
  assert.equal((await mirror.states()).newest, 1, 'nothing has changed');

  club.color = '#112233';
  club.url = 'https://cloud.example.net/remote.php/dav/calendars/jonas/verein/';
  assert.equal((await mirror.ask('POST', '/api/calendar-sources', list)).status, 200);
  const { secrets } = mirror.inFile('secrets');
  assert.deepEqual(secrets['calendar.calendar_source_5'], { value: 'geheim-kalender-verein', address: club.url, user: 'jonas' });
  assert.equal(mirror.inFile('config').services.calendars.colors.calendar_source_5, '#112233');

  club.url = 'https://evil.example.org/';
  await mirror.ask('POST', '/api/calendar-sources', list);
  assert.equal(mirror.inFile('secrets').secrets['calendar.calendar_source_5'].value, '', 'the password does not go to another server');
});
