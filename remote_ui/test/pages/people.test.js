import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { nameOfColor, freeColor } from '../../src/pages/people/colorNames.js';
import { readRole, takeBackRole, writeRole } from '../../src/pages/people/calendarRoles.js';
import { homeOf } from '../../src/settings/homes.js';
import { idOf, isListWithIds, isObject, getAt, pathTo, setAt } from '../../src/settings/paths.js';
import { treeOf } from '../../src/settings/sections.js';
import { TEXTS } from '../../src/texts/index.js';
import { contract } from '../helpers/contract.js';
import { refusal, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, comesIntoView, openBrowser, openPage } from '../helpers/site.js';

// The page People and calendars, with the backend itself and the invented family of the contract.

const { en } = TEXTS;
const t = en.people;
const LINK = 'https://club.example.org/geheim-turnen.ics';
const ics = (name) => ['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, 'END:VCALENDAR', ''].join('\r\n');
const HOSTS = { 'calendar.example.com': 'Jonas Arbeit', 'school.example.org': 'Schule 3b', 'city.example.org': 'Abfuhr', 'club.example.org': 'Turnen Halle 2' };
const SCHOOL = 'calendar_source_2';
const FAMILY = 'familie-lindenweg@group.calendar.google.com';

let site;
let browser;
let mirror;
before(async () => {
  site = await buildSite();
  browser = await openBrowser();
});
after(async () => {
  await browser?.close();
  site?.remove();
});
beforeEach(async (context) => {
  mirror = await startMirror({ folder: site.folder });
  Object.assign(mirror.services, Object.fromEntries(Object.entries(HOSTS).map(([host, name]) => [host, () => ics(name)])));
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = (options) => openPage(browser, mirror, { address: 'people', ...options });
const stored = async (path) => getAt(await mirror.tree(), path);
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const input = (page, path) => field(page, path).locator('input, select').first();
const chip = (page, id, name) => field(page, `/household/calendarRoles/${id}`).getByRole('button', { name, exact: true });
const row = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}`), expanded: undefined }).and(page.locator('h3 > button'));
const add = (page, what) => page.getByRole('button', { name: `Add: ${what}` }).click();
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const save = async (page) => {
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
};
// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
const isSaved = (page) => seen(page.locator('header').getByText(en.shell.saved));
const sheet = (page) => page.getByRole('dialog');
const readsOf = () => mirror.network.requests.map(({ url }) => new URL(url).host).filter((host) => host in HOSTS);
const said = (page, text) => page.locator('p.sr-only[role=status]').filter({ hasText: text }).waitFor({ state: 'attached' });
const focusIsAt = (page, name) => page.waitForFunction((text) => (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).startsWith(text), name);
const askedFor = (method, path) => mirror.requests.filter((request) => request.method === method && request.path === path).length;
const openAll = async (page) => {
  for (const more of await page.locator('summary').filter({ hasText: /^Not shown|^Nicht gezeigt/ }).all()) await more.click();
  const closed = page.locator('h3 > button[aria-expanded=false]');
  while (await closed.count()) await closed.first().click();
  const folded = page.locator('details:not([open]) > summary');
  while (await folded.count()) await folded.first().click();
};

// ---- Whose a calendar is, without a browser ----

const familyTree = () => treeOf(contract('settings').sections);
const answers = (tree, id) => { const { isOpen, ...role } = readRole(tree, { id }); return { ...role, isOpen }; };

test('an answer that is set back gives exactly what is saved', () => {
  const saved = familyTree();
  const steps = [
    [SCHOOL, { role: 'person', owners: ['member_4'] }, { role: 'person', owners: ['member_3'] }],
    [SCHOOL, { role: 'person', owners: [] }, { role: 'person', owners: ['member_3'] }],
    [SCHOOL, { role: 'person', owners: ['member_3'], work: true, mayLeave: true }, { role: 'person', owners: ['member_3'] }],
    ['calendar_source_3', { role: 'person', owners: ['member_1'] }, { role: 'info' }],
    ['calendar_source_1', { role: 'ignore', work: true }, { role: 'person', owners: ['member_1'], work: true }],
    ['de.german#holiday@group.v.calendar.google.com', { role: 'shared' }, { role: 'info' }],
  ];
  for (const [id, there, back] of steps) {
    const changed = writeRole(saved, saved, { id }, there, [id]);
    assert.notDeepEqual(changed, saved, id);
    assert.deepEqual(writeRole(changed, saved, { id }, back, [id]), saved, id);
    assert.deepEqual(takeBackRole(changed, saved, id), saved, id);
  }
});

test('a calendar of a person without a person is an open question', () => {
  const saved = familyTree();
  assert.equal(answers(saved, SCHOOL).isOpen, false);
  assert.equal(answers(writeRole(saved, saved, { id: SCHOOL }, { role: 'person', owners: [] }), SCHOOL).isOpen, true);
  assert.equal(answers(setAt(saved, '/household/members/member_3', undefined), SCHOOL).isOpen, true, 'its person is gone');
  assert.equal(answers(saved, 'calendar_new').isOpen, true);
});

test('what is about work stays so while its owner changes', () => {
  const saved = familyTree();
  const id = 'calendar_source_1';
  const nobody = writeRole(saved, saved, { id }, { role: 'person', owners: [], work: true });
  const { work, isOpen } = readRole(nobody, { id });
  assert.deepEqual({ work, isOpen }, { work: true, isOpen: true });
  assert.deepEqual(writeRole(nobody, saved, { id }, { role: 'person', owners: ['member_1'], work }), saved);
});

test('the first answer keeps what an older mirror left out of the brief', () => {
  const older = setAt(familyTree(), '/household/calendarRoles', {}); // it leaves out calendar_source_1
  const ids = ['calendar_source_1', SCHOOL, 'calendar_source_3'];
  assert.equal(answers(older, 'calendar_source_1').role, 'ignore');
  const answered = writeRole(older, older, { id: 'calendar_source_3' }, { role: 'shared' }, ids);
  assert.equal(answers(answered, 'calendar_source_1').role, 'ignore');
  assert.deepEqual(writeRole(answered, older, { id: 'calendar_source_3' }, { role: 'person' }, ids), older);
});

test('a colour has the name that a person gives it, and a new calendar gets one that is free', () => {
  assert.deepEqual(['#F59E0B', '#34D399', '#A78BFA', '#888888'].map(nameOfColor), ['orange', 'turquoise', 'purple', undefined]);
  assert.equal(nameOfColor(freeColor(['#ef4444', '#F59E0B'])), 'yellow');
  assert.equal(freeColor(['#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#a855f7', '#ec4899']), '');
});

// ---- The list ----

test('opening the page reads no calendar, and "Read again" reads each one once', async () => {
  const page = await open();
  await seen(row(page, 'Schule 3b'));
  await seen(page.getByText(/^Last read:/));
  assert.deepEqual(readsOf(), []);
  assert.equal(askedFor('POST', '/calendars/read'), 0);
  assert.equal(await page.getByText(t.calendar.why.signed_out, { exact: true }).count(), 2, 'both shown calendars of Google');

  await page.getByRole('button', { name: t.calendar.readAgain }).click();
  await seen(page.getByText(/^Last read: Today/));
  assert.deepEqual(readsOf().sort(), ['calendar.example.com', 'city.example.org', 'school.example.org']);
  assert.deepEqual(page.problems, []);
});

test('the list goes on by itself while the mirror reads', async () => {
  const page = await open({ address: `people/${SCHOOL}` });
  await seen(page.getByText(/^Last read:/));
  let finish;
  const isDone = new Promise((resolve) => { finish = resolve; });
  const { calendars, sources } = (await mirror.ask('GET', '/api/calendars')).json;
  let count = 0;
  mirror.answers['GET /calendars'] = () => {
    count += 1;
    if (count > 1) finish();
    return [200, { calendars, sources, selectedCalendarIds: [], lastSyncedAt: new Date().toISOString(), isReading: count < 2 }];
  };
  await input(page, `/sources/${SCHOOL}/name`).fill('Klasse 3b');
  await save(page);
  await seen(page.getByText(t.calendar.reading));
  await isDone;
  await seen(page.getByText(/^Last read: Today/));
});

test('the calendars stand in the order of their people, and what is not shown is folded away', async () => {
  const page = await open();
  await seen(row(page, 'Training Bambini')); // the mirror has to say first which calendars an account has
  const names = () => page.getByRole('list', { name: t.calendar.title, exact: true }).locator('h3 span.font-semibold.leading-snug').allTextContents();
  assert.deepEqual(await names(), ['Familie', 'Jonas Arbeit', 'Lena', 'Schule 3b', 'Sportverein', 'Training Bambini', 'Vereinsfeste', 'Müllabfuhr']);
  await gone(row(page, 'Schulferien'));
  await page.getByText(t.calendar.notShown(4)).click();
  await seen(row(page, 'Schulferien'));
  // A link opens what is folded away.
  const linked = await open({ address: 'people/calendar_source_4' });
  await seen(input(linked, '/sources/calendar_source_4/name'));
});

// ---- S1 and S2 on this page ----

test('every setting of this page has a field', async () => {
  // Whether it is about work only counts for a calendar of a person or of everybody, and whether the AI may read it for one of work.
  await mirror.edit((tree) => setAt(tree, '/household/bins', [{ id: 'bin_1', name: 'Papier', color: '', first: '2026-03-20', everyWeeks: 2, moved: [{ from: '2026-04-03', to: '2026-04-04' }] }]));
  await mirror.edit((tree) => Object.entries(tree.household.calendarRoles).reduce((next, [id, role]) => (
    setAt(next, `/household/calendarRoles/${id}`, { ...role, role: role.role === 'person' ? 'person' : 'shared', info: null, work: true })), tree));
  const page = await open();
  await seen(row(page, 'Schule 3b'));
  await openAll(page);
  const shown = await page.locator('[data-setting]').evaluateAll((all) => all.map((element) => element.dataset.setting));
  const walk = (value, path = '') => {
    const inside = isListWithIds(value) ? value.map((item) => [idOf(item), item]) : Object.entries(isObject(value) ? value : {});
    return inside.length ? inside.flatMap(([key, item]) => walk(item, `${path}${pathTo(key)}`)) : [path];
  };
  const { household, sources, services } = await mirror.tree();
  const keysOf = (paths) => paths.map((path) => homeOf(path)).filter(({ page: where }) => where === 'people').map(({ key }) => key);
  // What the mirror gives itself, and the order in which people and places were added.
  const isNoField = (key) => / (person|calendar|savedPlace|bin|order)$/.test(key) || key.startsWith('people owner');
  const wanted = keysOf(walk({ household, sources, services })).filter((key) => !isNoField(key));
  const found = new Set(keysOf(shown));
  assert.deepEqual([...new Set(wanted)].filter((key) => !found.has(key)), []);
  assert.ok(new Set(wanted).size > 60);
});

const FIELDS = [
  ['a name', '/household/members/member_4/name', (it) => it.fill('Benjamin'), (it) => it.fill('Ben')],
  ['the other names', '/household/members/member_4/nickname', (it) => it.fill('Benni, Benno'), (it) => it.fill('Benni')],
  ['the colour of a calendar', `/services/calendars/colors/${SCHOOL}`, (it) => it.selectOption({ label: 'Red' }), (it) => it.selectOption({ label: 'Orange' })],
  ['a calendar without a colour', '/services/calendars/colors/calendar_source_3', (it) => it.selectOption({ label: 'Blue' }), (it) => it.selectOption({ label: 'Standard' })],
  ['a calendar on the mirror', `/sources/${SCHOOL}/enabled`, (it) => it.uncheck(), (it) => it.check()],
  ['a calendar of Google on the mirror', `/services/google/selectedCalendarIds/${FAMILY}`, (it) => it.uncheck(), (it) => it.check()],
  ['a work calendar', `/household/calendarRoles/${SCHOOL}/work`, (it) => it.check(), (it) => it.uncheck()],
  ['a tram stop', '/services/travel/closestTubeStation', (it) => it.fill('Am Markt'), (it) => it.fill('')],
  ['words for a place', '/household/savedPlaces/place_1/tags', (it) => it.fill('Bad'), (it) => it.fill('Bad, Schwimmhalle')],
];
test('a changed field says so until it is set back', async () => {
  for (const [what, path, change, setBack] of FIELDS) {
    const page = await open({ address: homeOf(path).address });
    await change(input(page, path));
    await seen(field(page, path).getByText(en.shell.notSaved));
    await seen(page.locator('header').getByText(en.shell.unsaved(1)));
    await setBack(input(page, path));
    await isSaved(page).catch(() => assert.fail(`${what} is still a change`));
    await page.context().close();
  }
});

// ---- People and places ----

test('a person can be added, changed and removed, and kept before the save', async () => {
  const page = await open();
  await add(page, t.settings.person);
  // The name waits for its letters.
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await seen(row(page, t.noName));
  await page.keyboard.type('Oma Elke');
  await seen(row(page, 'Oma Elke'));
  await save(page);
  const members = await stored('/household/members');
  assert.deepEqual([members.length, members[4].name, members[4].places.work.label], [5, 'Oma Elke', 'Work']);

  await row(page, 'Mia').click();
  await page.getByRole('button', { name: `${en.shell.remove}: Mia` }).click();
  await seen(page.getByText(en.shell.isRemoved('Mia')));
  // Her calendar belongs to nobody then.
  await seen(row(page, 'Schule 3b').getByText(t.settings.owner));
  await page.getByRole('button', { name: en.shell.keepIt('Mia') }).click();
  await isSaved(page);
  await page.getByRole('button', { name: `${en.shell.remove}: Oma Elke` }).click();
  await save(page);
  assert.equal((await stored('/household/members')).length, 4);
  assert.deepEqual(page.problems, []);
});

test('a person or a place without a name is not saved, and the page goes to the field', async () => {
  for (const [what, list] of [[t.settings.person, 'members'], [t.settings.savedPlace, 'savedPlaces']]) {
    const page = await open({ size: 'phone' });
    const before = (await stored(`/household/${list}`)).length;
    await add(page, what);
    await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
    await page.keyboard.type(' ');
    await bar(page).getByRole('button', { name: en.shell.save }).click();
    await seen(bar(page).getByText(en.shell.bar.refused(1)));
    await page.waitForFunction((text) => document.activeElement.closest('[data-setting$="/name"]')?.textContent.includes(text), en.shell.codes.missing);
    assert.equal((await stored(`/household/${list}`)).length, before);
    await page.keyboard.type('Oma');
    await save(page);
    assert.equal((await stored(`/household/${list}`)).at(-1).name.trim(), 'Oma');
    await page.context().close();
  }
});

test('from the birthday of a person it is one step to the celebrations', async () => {
  const page = await open({ address: 'people/member_3' });
  await page.getByRole('link', { name: t.person.toCelebrations }).click();
  await seen(page.getByRole('heading', { level: 1, name: en.mirror.celebrations.title }));
});

test('what a person is about stands in the row: school or work, the way there, and an address that is not on the map', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, '/household/members/member_1/birthdate', ''), '/household/members/member_4/birthdate', `${new Date().getFullYear() - 3}-01-01`));
  const page = await open();
  await seen(row(page, 'Jonas').getByText('Work: Hafenbüro. Goes by car.'));
  await seen(row(page, 'Mia').getByText('School: Lindenschule.'));
  await seen(row(page, 'Ben').getByText('3 years. Nursery: Regenbogen. Address not found.'));
  // A school gets another name, and none is the usual one again.
  await row(page, 'Mia').click();
  await page.locator('summary').filter({ hasText: t.person.more }).click();
  await input(page, '/household/members/member_3/places/school/label').fill('');
  await seen(row(page, 'Mia').getByText('School: Schulgasse 1, Bremen.'));
  await save(page);
  assert.equal(await stored('/household/members/member_3/places/school/label'), 'School');
});

test('what is removed and kept says so, and the keyboard stays at its row', async () => {
  const page = await open({ address: 'people/member_3' });
  for (const [name, back] of [['Mia', en.shell.keepIt('Mia')], ['Schule 3b', en.shell.keepIt('Schule 3b')]]) {
    if (await row(page, name).getAttribute('aria-expanded') === 'false') await row(page, name).click();
    await page.getByRole('button', { name: `${en.shell.remove}: ${name}` }).press('Enter');
    await focusIsAt(page, back);
    await said(page, en.shell.isRemoved(name));
    await page.keyboard.press('Enter');
    await page.waitForFunction((text) => document.activeElement.closest('h3')?.textContent.includes(text), name);
    await said(page, en.shell.isBack(name));
  }
  // What was never saved is simply gone.
  await add(page, t.settings.savedPlace);
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await page.keyboard.type('Turnhalle');
  await page.getByRole('button', { name: `${en.shell.remove}: Turnhalle` }).press('Enter');
  await focusIsAt(page, `Add: ${t.settings.savedPlace}`);
  await isSaved(page);
});

test('a place can be added, changed and removed', async () => {
  const page = await open();
  await add(page, t.settings.savedPlace);
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await page.keyboard.type('Turnhalle');
  await seen(row(page, 'Turnhalle').getByText(t.place.noAddress));
  const address = page.locator('[data-setting$="/address"]').filter({ visible: true });
  await address.locator('input').fill('Uferweg 2');
  await seen(row(page, 'Turnhalle').getByText(t.notOnMap));
  await address.getByRole('button', { name: en.shell.place.search }).click();
  await address.locator('button', { hasText: 'Uferweg 2' }).click();
  await gone(row(page, 'Turnhalle').getByText(t.notOnMap));
  await save(page);
  const place = (await stored('/household/savedPlaces')).at(-1);
  assert.deepEqual([place.name, place.location.latitude], ['Turnhalle', 53.0758]);
  await page.getByRole('button', { name: `${en.shell.remove}: Turnhalle` }).click();
  await save(page);
  assert.equal((await stored('/household/savedPlaces')).length, 1);
});

// ---- Calendars ----

test('with a finger: whose a calendar is and its colour', async () => {
  const page = await open({ size: 'phone' });
  await row(page, 'Schule 3b').tap();
  await chip(page, SCHOOL, 'Ben').tap();
  await seen(row(page, 'Schule 3b').getByText('Mia and Ben'));
  await chip(page, SCHOOL, 'Mia').tap();
  await input(page, `/services/calendars/colors/${SCHOOL}`).selectOption({ label: 'Blue' });
  await bar(page).getByRole('button', { name: en.shell.save }).tap();
  await seen(bar(page).getByText(en.shell.bar.saved));
  assert.deepEqual(await stored('/household/members/member_4/calendarIds'), ['calendar_source_5:ba083477', SCHOOL]);
  assert.deepEqual(await stored('/household/members/member_3/calendarIds'), []);
  assert.equal(await stored(`/services/calendars/colors/${SCHOOL}`), '#3b82f6');
});

test('a calendar of work stays one when it gets another owner, and the keyboard stays at the people', async () => {
  const page = await open({ address: 'people/calendar_source_1' });
  const work = page.getByRole('switch', { name: t.settings.workCalendar });
  assert.equal(await work.isChecked(), true);
  await chip(page, 'calendar_source_1', 'Jonas').press('Enter');
  await seen(row(page, 'Jonas Arbeit').getByText(t.settings.owner));
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'JJonas');
  await chip(page, 'calendar_source_1', 'Lena').press('Enter');
  assert.equal(await work.isChecked(), true);
  await save(page);
  assert.deepEqual(await stored('/household/calendarRoles/calendar_source_1'), { role: 'person', info: null, work: true, mayLeave: false });
});

test('the AI reads a calendar of work only when somebody says so, and never because of an answer from before', async () => {
  const path = '/household/calendarRoles/calendar_source_1';
  const page = await open({ address: 'people/calendar_source_1' });
  const work = page.getByRole('switch', { name: t.settings.workCalendar });
  const forAi = page.getByRole('switch', { name: t.settings.workForAi });
  assert.equal(await forAi.isChecked(), false);
  await seen(page.getByText(t.calendar.workForAiHelp));
  await forAi.press('Space');
  await seen(field(page, `${path}/mayLeave`).getByText(en.shell.notSaved));
  await chip(page, 'calendar_source_1', 'Lena').click();
  assert.equal(await forAi.isChecked(), true, 'another owner changes nothing about it');
  await save(page);
  assert.deepEqual(await stored(path), { role: 'person', info: null, work: true, mayLeave: true });

  await work.uncheck();
  await gone(forAi);
  await work.check();
  assert.equal(await forAi.isChecked(), true, 'set back, it is as saved');
  await work.uncheck();
  await save(page);
  assert.deepEqual(await stored(path), { role: 'person', info: null, work: false, mayLeave: false });
  await work.check();
  assert.equal(await forAi.isChecked(), false);
});

test('a colour of ones own goes away with Discard', async () => {
  const page = await open({ address: `people/${SCHOOL}` });
  const color = input(page, `/services/calendars/colors/${SCHOOL}`);
  const before = await color.locator('option:checked').textContent();
  await color.selectOption({ label: en.shell.colors.other });
  const own = field(page, `/services/calendars/colors/${SCHOOL}`).locator('input[type=color]');
  await own.fill('#123456');
  await bar(page).getByRole('button', { name: 'Discard' }).click();
  await gone(own);
  assert.equal(await color.locator('option:checked').textContent(), before);
});

test('a calendar that is information says what it tells, and "Not in the brief" is an answer too', async () => {
  const page = await open({ address: `people/${SCHOOL}` });
  await chip(page, SCHOOL, t.choices.owner.info).click();
  await page.getByLabel(t.calendar.kind).selectOption({ label: 'School holidays' });
  assert.equal(await field(page, `/household/calendarRoles/${SCHOOL}/work`).count(), 0, 'nobody goes to work there');
  await save(page);
  assert.deepEqual(await stored(`/household/calendarRoles/${SCHOOL}`), { role: 'info', info: 'school_holidays', work: false, mayLeave: false });
  await chip(page, SCHOOL, 'Not in the daily brief').click();
  await save(page);
  assert.equal((await stored(`/household/calendarRoles/${SCHOOL}`)).role, 'ignore');
});

test('a new calendar is asked first, and gets its owner, a free colour and its own name', async () => {
  const page = await open();
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await page.keyboard.press('Enter');
  await seen(sheet(page).getByText(t.sheet.whichPerson));
  assert.equal(askedFor('POST', '/calendars'), 0, 'it insists on an answer');
  await sheet(page).getByRole('button', { name: 'Mia' }).click();
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).click();
  await gone(sheet(page));
  // Its row is open, and everything is saved already.
  await seen(row(page, 'Turnen Halle 2').getByText('Mia'));
  await isSaved(page);
  const { id, name } = (await stored('/sources')).at(-1);
  await seen(input(page, `/sources/${id}/name`));
  assert.equal(name, 'Turnen Halle 2');
  assert.deepEqual(await stored('/household/members/member_3/calendarIds'), [SCHOOL, id]);
  assert.equal(await stored(`/services/calendars/colors/${id}`), '#ef4444');
  assert.ok(!(await page.content()).includes('geheim-'), 'the page forgets the link');
  assert.deepEqual(page.problems, []);
});

test('on a phone a person sees that a new calendar is there, and that a new link is saved', async () => {
  const page = await open({ size: 'phone' });
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Mia' }).tap();
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).tap();
  await gone(sheet(page));
  const note = page.getByRole('main').getByText(t.sheet.isAdded('Turnen Halle 2'), { exact: true });
  await seen(note);
  await comesIntoView(note, 'that it is added');
  const { id } = (await stored('/sources')).at(-1);
  await field(page, `/secrets/calendar.${id}`).getByRole('button', { name: t.calendar.replace }).tap();
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK.replace('turnen', 'neu'));
  await sheet(page).getByRole('button', { name: t.sheet.testAndSave }).tap();
  await gone(sheet(page));
  await comesIntoView(field(page, `/secrets/calendar.${id}`).getByText(t.sheet.isSaved, { exact: true }), 'that the link is saved');
});

test('a calendar is added once, also when the answer gets lost', async () => {
  const page = await open();
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Mia' }).click();
  mirror.trouble.losesAnswers = 1;
  const send = sheet(page).getByRole('button', { name: t.sheet.testAndAdd });
  await send.click();
  // Chrome asks again by itself. Any other browser says that no answer came, and a person asks again.
  await Promise.race([gone(sheet(page)), seen(sheet(page).getByText(en.shell.problems.silent).first())]);
  if (await sheet(page).count()) await send.click();
  await gone(sheet(page));
  assert.equal(askedFor('POST', '/calendars'), 2);
  assert.deepEqual((await stored('/sources')).slice(5).map(({ name }) => name), ['Turnen Halle 2']);

  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Everybody' }).click();
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).click();
  await seen(sheet(page).getByText(t.sheet.codes.already_there));
  assert.equal((await stored('/sources')).length, 6);
});

test('whose calendar it is comes as a question again when that person was removed on another device', async () => {
  const page = await open();
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Mia' }).click();
  await mirror.edit((tree) => setAt(tree, '/household/members/member_3', undefined));
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).click();
  await seen(sheet(page).getByText(t.sheet.codes.person_gone));
  await gone(sheet(page).getByRole('button', { name: 'Mia' }));
  await sheet(page).getByRole('button', { name: 'Ben' }).click();
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).click();
  await seen(row(page, 'Turnen Halle 2').getByText('Ben'));
});

test('what goes wrong with a link is said in the language of the page', async () => {
  const page = await open({ language: 'de' });
  const { sheet: words, calendar: { why }, settings: labels } = TEXTS.de.people;
  await page.locator(`section button[aria-label$=": ${labels.calendar}"]`).click();
  const link = sheet(page).getByLabel(words.link, { exact: true });
  await sheet(page).getByRole('button', { name: 'Alle', exact: true }).click();
  const say = async (address, text) => {
    await link.fill(address);
    await sheet(page).getByRole('button', { name: words.testAndAdd }).click();
    await seen(sheet(page).getByText(text));
  };
  mirror.services['club.example.org'] = () => ics('Turnen').slice(0, -20);
  await say(LINK, words.notAdded(why.incomplete));
  mirror.services['club.example.org'] = () => '<html>Willkommen</html>';
  await say(LINK, words.notAdded(why.format));
  await say('ftp://club.example.org/turnen.ics', `${words.notAdded(why.address)} ${words.linkStarts}`);
  assert.equal((await stored('/sources')).length, 5);
});

test('a calendar can belong to a person who is not saved yet', async () => {
  const page = await open();
  await add(page, t.settings.person);
  await page.waitForFunction(() => document.activeElement.closest('[data-setting$="/name"]'));
  await page.keyboard.type('Oma Elke');
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Oma Elke' }).click();
  await sheet(page).getByRole('button', { name: t.sheet.testAndAdd }).click();
  await seen(row(page, 'Turnen Halle 2').getByText('Oma Elke'));
  await save(page);
  const { id } = (await stored('/sources')).at(-1);
  assert.deepEqual((await stored('/household/members')).at(-1).calendarIds, [id]);
  assert.equal((await stored(`/household/calendarRoles/${id}`)).role, 'person');
});

test('a link that does not work says why, asks for a login, and can be added anyway', async () => {
  mirror.services['club.example.org'] = () => refusal(401);
  const page = await open();
  await add(page, t.settings.calendar);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: 'Everybody' }).click();
  const send = sheet(page).getByRole('button', { name: t.sheet.testAndAdd });
  await send.click();
  await seen(sheet(page).getByText(t.sheet.notAdded(t.calendar.why.auth)));
  await page.waitForFunction((label) => document.activeElement.labels?.[0]?.textContent === label, t.sheet.user);

  delete mirror.services['club.example.org'];
  await page.keyboard.type('mia');
  await sheet(page).getByLabel(t.sheet.password).fill('geheim-passwort');
  await send.click();
  await seen(sheet(page).getByText(t.sheet.maybeDown));
  await sheet(page).getByRole('button', { name: t.sheet.addAnyway }).click();
  await gone(sheet(page));
  await seen(row(page, 'club.example.org').getByText('Everybody'));
  assert.equal((await stored('/sources')).length, 6);
});

test('another link keeps the owner, the colour and the name', async () => {
  const before = await mirror.tree();
  const page = await open({ address: `people/${SCHOOL}` });
  await field(page, `/secrets/calendar.${SCHOOL}`).getByRole('button', { name: t.calendar.replace }).click();
  assert.equal(await sheet(page).getByLabel(t.sheet.link, { exact: true }).inputValue(), '', 'the page does not know the link');
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: t.sheet.testAndSave }).click();
  await gone(sheet(page));
  await seen(row(page, 'Schule 3b').getByText('Web link, club.example.org'));
  assert.deepEqual(await mirror.tree(), before);
  await isSaved(page);
});

test('a calendar without its link says so, and takes one', async () => {
  // A backup without keys on a new mirror brings such calendars.
  await mirror.ask('DELETE', `/api/secrets/calendar.${SCHOOL}`);
  const page = await open({ address: `people/${SCHOOL}` });
  await seen(row(page, 'Schule 3b').getByText(t.calendar.why.no_link));
  const box = field(page, `/secrets/calendar.${SCHOOL}`);
  await seen(box.getByText(t.calendar.linkMissing));
  await box.getByRole('button', { name: t.calendar.enter }).click();
  mirror.services['school.example.org'] = () => refusal(404);
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill('https://school.example.org/geheim-3b.ics');
  await sheet(page).getByRole('button', { name: t.sheet.testAndSave }).click();
  await seen(sheet(page).getByText(t.sheet.notStored(t.calendar.why.not_found)));
  mirror.services['school.example.org'] = () => ics('Schule 3b');
  await sheet(page).getByRole('button', { name: t.sheet.testAndSave }).click();
  await gone(sheet(page));
  await seen(row(page, 'Schule 3b').getByText('Web link, school.example.org'));
});

test('a calendar that was removed on another device says so when somebody tests it or gives it a link', async () => {
  const page = await open({ address: `people/${SCHOOL}` });
  await seen(row(page, 'Schule 3b'));
  await mirror.edit((tree) => setAt(tree, `/sources/${SCHOOL}`, undefined));
  await page.getByRole('button', { name: t.calendar.test }).click();
  await seen(page.getByText(t.calendar.goneThere));
  await field(page, `/secrets/calendar.${SCHOOL}`).getByRole('button', { name: t.calendar.replace }).click();
  await sheet(page).getByLabel(t.sheet.link, { exact: true }).fill(LINK);
  await sheet(page).getByRole('button', { name: t.sheet.testAndSave }).click();
  await seen(sheet(page).getByText(t.sheet.codes.no_such_key));
});

test('a calendar with a wrong link says so in its row, and testing it says whether it works again', async () => {
  mirror.services['school.example.org'] = () => refusal(404);
  await mirror.ask('POST', '/api/calendars/read');
  const page = await open({ address: `people/${SCHOOL}` });
  await seen(row(page, 'Schule 3b').getByText(t.calendar.why.not_found));
  const testIt = page.getByRole('button', { name: t.calendar.test });
  await testIt.click();
  await seen(page.getByText(`${t.calendar.why.not_found}.`));
  mirror.services['school.example.org'] = () => ics('Schule 3b');
  await testIt.click();
  await seen(page.getByText(t.calendar.works(0)));
  await gone(row(page, 'Schule 3b').getByText(t.calendar.why.not_found));
});

test('a removed calendar comes back with Undo and is read again', async () => {
  const page = await open({ address: `people/${SCHOOL}` });
  // What was changed about it goes with it.
  await chip(page, SCHOOL, 'Ben').click();
  await page.getByRole('button', { name: `${en.shell.remove}: Schule 3b` }).click();
  await seen(page.locator('header').getByText(en.shell.unsaved(1)));
  await seen(page.getByText(en.shell.isRemoved('Schule 3b')));
  await save(page);
  await gone(page.getByText(en.shell.isRemoved('Schule 3b')));
  assert.equal(await stored(`/sources/${SCHOOL}`), undefined);
  mirror.network.requests.length = 0;

  await bar(page).getByRole('button', { name: en.shell.undo }).click();
  await seen(row(page, 'Schule 3b').getByText('Mia'));
  await seen(row(page, 'Schule 3b').getByText('Web link, school.example.org'));
  await seen(page.getByText(/^Last read: Today/));
  assert.ok(readsOf().includes('school.example.org'));
});

test('the last calendar of Google can be switched off, and its name stays in the bar', async () => {
  const page = await open({ address: `people/${FAMILY}` });
  await input(page, `/services/google/selectedCalendarIds/${FAMILY}`).uncheck();
  await seen(bar(page).getByText(/^Familie: on the mirror/));
  await row(page, 'Lena').last().click();
  await input(page, '/services/google/selectedCalendarIds/lena@example.com').uncheck();
  await save(page);
  assert.deepEqual(await stored('/services/google/selectedCalendarIds'), []);
});

test('a calendar of a Google account that is not connected stays in the list and says so', async () => {
  const page = await open();
  // The account of this mirror has no login, so the next read does not find it.
  await page.getByRole('button', { name: t.calendar.readAgain }).click();
  await seen(page.getByText(/^Last read: Today/));
  await seen(row(page, 'Familie').getByText(t.calendar.why.not_connected));
  await row(page, 'Familie').click();
  assert.equal(await page.getByRole('link', { name: t.calendar.connect }).getAttribute('href'), '#/connections/googleCalendar');
});

test('Google is not called disconnected before the mirror has read anything, and a calendar that Google lost says so', async () => {
  const { calendars, sources, ...list } = (await mirror.ask('GET', '/api/calendars')).json;
  mirror.answers['GET /calendars'] = () => [200, { ...list, calendars: [], sources: [], lastSyncedAt: null }];
  const page = await open();
  await seen(row(page, FAMILY));
  assert.equal(await page.getByText(t.calendar.why.not_connected).count(), 0);

  const ready = sources.map((source) => (source.id === 'google' ? { id: 'google', type: 'google', status: 'ready' } : source));
  mirror.answers['GET /calendars'] = () => [200, { ...list, calendars: calendars.filter(({ id }) => id !== FAMILY), sources: ready }];
  await page.reload();
  await seen(row(page, FAMILY).getByText(t.calendar.why.gone));
});

test('the calendars of an account that nobody has asked say that an answer is missing', async () => {
  const { calendars, sources, ...list } = (await mirror.ask('GET', '/api/calendars')).json;
  const fresh = { id: 'calendar_source_5:0a1b2c3d', summary: 'Jugend', sourceId: 'calendar_source_5', sourceType: 'caldav' };
  mirror.answers['GET /calendars'] = () => [200, { ...list, calendars: [...calendars, fresh], sources }];
  const page = await open();
  await row(page, 'Jugend').click();
  await seen(row(page, 'Jugend').getByText(t.settings.owner));
  await chip(page, fresh.id, 'Mia').click();
  await seen(row(page, 'Jugend').getByText('Mia'));
  await seen(bar(page).getByText(/^Jugend: owner/));
  await save(page);
  assert.equal((await stored(`/household/calendarRoles/${fresh.id}`)).role, 'person');
});

test('without a calendar the page says what one is good for, and where Google is connected', async () => {
  mirror.answers['GET /calendars'] = () => [200, { calendars: [], sources: [], selectedCalendarIds: [], lastSyncedAt: null, isReading: false }];
  await mirror.edit((tree) => setAt(setAt(setAt(tree, '/sources', []), '/services/google/selectedCalendarIds', []), '/household/members', []));
  const page = await open();
  await seen(page.getByText(t.calendar.none));
  await seen(page.getByText(t.person.none));
  assert.equal(await page.getByRole('link', { name: t.calendar.connectGoogle }).getAttribute('href'), '#/connections/googleCalendar');
});

// ---- The rules for every page ----

for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de']]) {
  test(`the rules hold with everything open: ${size}, ${language}`, async () => {
    const words = TEXTS[language].people;
    const page = await open({ size, language, reducedMotion: 'reduce' });
    await seen(row(page, 'Schule 3b'));
    await checkTitle(page, 'people', { title: words.title, language });
    await checkRules(page, 'closed');
    await openAll(page);
    await checkRules(page, 'open');
    await checkCalm(page, 'open');
    await page.locator(`section button[aria-label$=": ${words.settings.calendar}"]`).click();
    await sheet(page).getByRole('button', { name: words.sheet.addLogin }).click();
    await sheet(page).getByLabel(words.sheet.link, { exact: true }).fill('https://down.example.org/a.ics');
    await sheet(page).getByRole('button', { name: words.choices.owner.info }).click();
    await sheet(page).getByRole('button', { name: words.sheet.testAndAdd }).click();
    await seen(sheet(page).getByRole('button', { name: words.sheet.addAnyway }));
    await checkRules(page, 'the sheet');
  });
}

test('on an iPad everything has its room', async () => {
  const page = await open({ size: { width: 820, height: 1180 }, hasTouch: true, language: 'de' });
  await seen(row(page, 'Schule 3b'));
  await openAll(page);
  await checkRules(page, 'iPad');
});

test('long names and big letters have room at every width', async () => {
  const long = 'Maximiliane-Charlotte Freifrau von Hohenstein-Wittelsbach';
  await mirror.edit((tree) => [
    ['/household/members/member_1/name', long],
    ['/household/members/member_3/name', 'Wolfeschlegelsteinhausenbergerdorffius'],
    [`/household/members/member_1/calendarIds/${SCHOOL}`, SCHOOL],
    [`/sources/${SCHOOL}/name`, 'Elternbeirat, Klassenfahrten, Schulfeste und andere wichtige Termine der Klasse 3b'],
    ['/household/savedPlaces/place_1/name', 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabteilung'],
  ].reduce((next, [path, value]) => setAt(next, path, value), tree));
  for (const [width, scale] of [[320, 100], [390, 100], [820, 100], [1024, 100], [1440, 100], [390, 200], [1280, 200], [1440, 200]]) {
    const page = await open({ size: { width, height: 900 }, language: 'de', address: `people/${SCHOOL}` });
    await seen(row(page, 'Elternbeirat'));
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    await checkWidth(page, `${width} px, ${scale} %`);
    await page.context().close();
  }
});

test('with the keyboard everything is reached and seen', async () => {
  for (const viewport of Object.values(SIZES)) {
    const page = await open({ size: viewport, address: `people/${SCHOOL}` });
    await seen(input(page, `/sources/${SCHOOL}/name`));
    await input(page, `/sources/${SCHOOL}/name`).fill('Klasse'); // so that the bar lies over the page
    await checkFocus(page, `${viewport.width}`);
  }
});
