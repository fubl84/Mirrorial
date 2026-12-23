const test = require('node:test');
const assert = require('node:assert/strict');
const { startCalendarServer } = require('./helpers/calendarServer');
const { startFamilyMirror } = require('./helpers/familyMirror');
const { refusal } = require('./helpers/server');

// The list of all calendars, testing one of them, and adding one by link: POST /api/calendars tests it and stores everything
// that somebody said about it at once.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const LINK = 'https://club.example.org/geheim-turnen.ics';
const ICS = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Turnen Halle 2', 'END:VCALENDAR', ''].join('\r\n');
const add = (body) => mirror.ask('POST', '/api/calendars', body);
const withClub = () => { mirror.network.answer = (url) => (url === LINK ? ICS : null); };
const list = async () => (await mirror.ask('GET', '/api/calendars')).json;
const listWhenRead = async () => {
  for (let count = 0; count < 200; count += 1) {
    const now = await list();
    if (!now.isReading) return now;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
  }
  throw new Error('It never stops reading.');
};

test('looking at the calendars asks no server, and shows what the last read has brought', async () => {
  const { calendars, sources, lastSyncedAt, isReading } = await list();
  assert.equal(calendars.length, 10);
  assert.deepEqual(calendars.filter(({ looksLikeWork }) => looksLikeWork).map(({ summary }) => summary), ['Jonas Arbeit']);
  assert.equal(sources.find(({ id }) => id === 'google').reconnectRequired, true);
  assert.deepEqual([lastSyncedAt, isReading], ['2026-03-18T05:55:00.000Z', false]);
  assert.deepEqual(mirror.network.requests, []);
});

test('without a Google account the names of its chosen calendars stay known', async () => {
  // The family of the contract has no login at Google, so this read finds no account.
  const { json: { calendars, sources } } = await mirror.ask('POST', '/api/calendars/read');
  assert.equal(sources.some(({ id }) => id === 'google'), false);
  assert.deepEqual(calendars.filter(({ sourceId }) => !sourceId).map(({ summary }) => summary), ['Familie', 'Lena']);
});

test('all calendars are read when somebody asks for it, and once after a save that is about them', async () => {
  const readOnce = async () => {
    const asked = mirror.network.requests.splice(0).map(({ url }) => new URL(url).host).filter((host) => host.endsWith('.example.com') || host.endsWith('.example.org')).sort();
    assert.deepEqual(asked, ['calendar.example.com', 'city.example.org', 'school.example.org']);
  };
  const { json } = await mirror.ask('POST', '/api/calendars/read');
  assert.ok(Date.now() - Date.parse(json.lastSyncedAt) < 60000);
  assert.equal(json.isReading, false);
  await readOnce();

  await mirror.save('calendars', (value) => { value.services.calendars.colors.calendar_source_2 = '#22c55e'; });
  assert.equal((await list()).isReading, true, 'the page knows that there is more to come');
  await listWhenRead();
  await readOnce();
});

test('one calendar is tested with what is stored for it, and one that works again is read for the mirror too', async () => {
  const server = await startCalendarServer();
  try {
    const { json: { id } } = await add({ address: server.feedUrl, people: ['member_3'], role: 'person' });
    await listWhenRead();
    const testIt = () => mirror.ask('POST', `/api/calendars/${id}/test`);
    const { json } = await testIt();
    assert.deepEqual([json.entries, json.next.title, json.next.isAllDay], [2, 'Zahnarzt Dr. Weber', false]);
    assert.equal((await list()).isReading, false, 'nothing new for the mirror');

    server.set({ mode: 'fail' });
    const { json: { sources } } = await mirror.ask('POST', '/api/calendars/read');
    assert.equal(sources.find((source) => source.id === id).code, 'network');
    assert.deepEqual([(await testIt()).status, (await testIt()).json.code], [422, 'network']);
    server.set({ mode: 'ok' });
    assert.equal((await testIt()).status, 200);
    assert.equal((await listWhenRead()).sources.find((source) => source.id === id).status, 'ready');
  } finally {
    await server.close();
  }
  assert.equal((await mirror.ask('POST', '/api/calendars/calendar_source_9/test')).json.code, 'no_such_calendar');
  await mirror.ask('DELETE', '/api/secrets/calendar.calendar_source_2');
  assert.equal((await mirror.ask('POST', '/api/calendars/calendar_source_2/test')).json.code, 'no_link');
});

test('the mirror finds out whether a link is one calendar or an account with several', async () => {
  const server = await startCalendarServer();
  try {
    const { status, json, text } = await add({ address: server.davUrl, user: 'lena', value: 'geheim-1', people: ['member_2'], role: 'person' });
    assert.equal(status, 200, text);
    const { type, name } = json.sections.calendars.value.sources.at(-1);
    assert.deepEqual([type, name], ['caldav', new URL(server.davUrl).host], 'the name of one of its calendars is none for the account');
    const [number] = json.sections.people.value.household.members[1].calendarIds.slice(-1);
    assert.match(number, new RegExp(`^${json.id}:[0-9a-f]{8}$`));
    assert.equal(json.sections.people.value.household.calendarRoles[number].role, 'person');
  } finally {
    await server.close();
  }
});

test('a calendar without a typed name is called as it calls itself, and else like its server', async () => {
  withClub();
  const nameOf = ({ json }) => json.sections.calendars.value.sources.at(-1).name;
  assert.equal(nameOf(await add({ address: LINK })), 'Turnen Halle 2');
  assert.equal(nameOf(await add({ address: 'https://club.example.org/geheim-chor.ics', untested: true })), 'club.example.org');
});

test('nobody has asked an account that is added anyway, so whose its calendars are stays open', async () => {
  const kindOf = async (body) => {
    const { json } = await add({ untested: true, people: ['member_3'], role: 'person', ...body });
    const { type } = json.sections.calendars.value.sources.at(-1);
    return [type, json.sections.people.value.household.members[2].calendarIds.includes(json.id)];
  };
  assert.deepEqual(await kindOf({ address: LINK }), ['ics', true]);
  assert.deepEqual(await kindOf({ address: LINK, user: 'mia', value: 'geheim-2' }), ['ics', true]);
  assert.deepEqual(await kindOf({ address: 'https://cloud.example.net/dav/mia/', user: 'mia', value: 'geheim-2' }), ['caldav', false]);
});

test('the first calendar with an owner does not bring back what was left out of the brief before', async () => {
  withClub();
  await mirror.save('people', (value) => { value.household.calendarRoles = {}; });
  await mirror.save('brief', (value) => { Object.assign(value.services.context, { briefCalendarMode: 'exclude_selected', briefExcludedCalendarIds: ['calendar_source_3'] }); });
  const { json } = await add({ address: LINK, people: ['member_3'], role: 'person' });
  const { calendarRoles } = json.sections.people.value.household;
  assert.deepEqual(calendarRoles, { calendar_source_3: { role: 'ignore', info: null, work: false, mayLeave: false }, [json.id]: { role: 'person', info: null, work: false, mayLeave: false } });
});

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
  assert.deepEqual(sections.people.value.household.calendarRoles[id], { role: 'person', info: null, work: false, mayLeave: false });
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
  assert.equal(await codeFor((url, params, body) => (body ? refusal(401) : '<html>Sign in</html>')), 'auth', 'an account that wants its login');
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

test('a browser that asks twice, because no answer came, adds one calendar', async () => {
  withClub();
  const ask = (more) => add({ id: 'calendar_0a1b2c3d4e5f', address: LINK, people: ['member_3'], role: 'person', ...more });
  const [first, second] = await Promise.all([ask(), ask()]);
  assert.deepEqual([first.status, second.status, first.json.id, second.json.id], [200, 200, 'calendar_0a1b2c3d4e5f', 'calendar_0a1b2c3d4e5f']);
  assert.equal((await mirror.states()).newest, 2, 'one state, so one undo');

  // Somebody saw "The mirror does not answer", changed the owner and tried again.
  const { json: { sections } } = await ask({ people: ['member_4'], name: 'Turnen' });
  const { household } = sections.people.value;
  assert.deepEqual(household.members.filter(({ calendarIds }) => calendarIds.includes(first.json.id)).map(({ name }) => name), ['Ben']);
  assert.deepEqual(sections.calendars.value.sources.filter(({ id }) => id === first.json.id).map(({ name }) => name), ['Turnen']);
});

test('a link that is here already is not added again', async () => {
  withClub();
  await add({ address: LINK });
  const before = await mirror.readSettings();
  for (const more of [{}, { untested: true }]) {
    const { status, json } = await add({ address: LINK, name: 'Noch einmal', ...more });
    assert.deepEqual([status, json.code], [422, 'already_there']);
  }
  assert.deepEqual(await mirror.readSettings(), before);
  assert.equal((await add({ address: LINK, user: 'mia', value: 'geheim-3' })).status, 200, 'with another login it can be another one');
});

test('an account whose link leads to a web page has no calendar there, which is something else than half an answer', async () => {
  for (const [answer, code] of [['<html>Willkommen</html>', 'format'], ['<d:multistatus xmlns:d="DAV:"><d:response>', 'incomplete']]) {
    mirror.network.answer = () => answer;
    const { status, json } = await mirror.ask('PUT', '/api/secrets/calendar.calendar_source_5', { address: 'https://club.example.org/dav/', user: 'mia', value: 'geheim-4' });
    assert.deepEqual([status, json.code], [422, code]);
  }
});

test('two calendars at the same moment are both there', async () => {
  mirror.network.answer = () => ICS;
  const answers = await Promise.all(['Turnen', 'Chor'].map((name) => add({ address: `https://club.example.org/geheim-${name}.ics`, name })));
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
