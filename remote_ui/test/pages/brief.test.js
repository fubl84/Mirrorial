import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { after, before, beforeEach, mock, test } from 'node:test';
import { isOfPerson, nextOf, ruleFor } from '../../src/pages/brief/rules.js';
import { makeWords } from '../../src/pages/brief/words.js';
import { homeOf } from '../../src/settings/homes.js';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTitle, checkWidth } from '../helpers/rules.js';
import { SIZES, buildSite, comesIntoView, openBrowser, openPage } from '../helpers/site.js';

// The page Daily brief, with the backend itself and the invented family of the contract. Both clocks stand at the morning for
// which that family has its calendar.

const NOW = '2026-03-18T05:58:00Z';
const realNow = () => performance.timeOrigin + performance.now();
mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
const setClock = (page) => page.addInitScript((shift) => {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...values) { super(...(values.length ? values : [Real.now() + shift])); }

    static now() { return Real.now() + shift; }
  };
}, Date.parse(NOW) - realNow());

const { en } = TEXTS;
const t = en.brief;
const BACKEND = new URL('../../../backend/src/brief/', import.meta.url);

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
  // Only the date in the head of an answer goes by the real clock.
  Object.defineProperty(mirror, 'lastSeenAt', { get: () => new Date(realNow()).toISOString() });
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = async ({ address = 'brief', ...options } = {}) => {
  const page = await openPage(browser, mirror, { address: 'system', ...options });
  await setClock(page);
  await page.goto(`${mirror.url}#/${address}`);
  await page.reload();
  await seen(page.getByRole('button', { name: /^(Why these lines|Warum das)/ }));
  return page;
};
// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).first().waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
const press = (where, name) => where.getByRole('button', { name, exact: true }).click();
const card = (page, name) => page.getByRole('region', { name, exact: true });
const questions = (page) => card(page, t.questions.title);
const onMirror = (page) => card(page, t.card.title);
const rules = (page) => card(page, t.settings.rules);
const sheet = (page) => page.getByRole('dialog');
const saved = (where) => where.getByRole('group', { name: t.outcome.saved });
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
const badge = (page, count) => seen(page.getByRole('link', { name: new RegExp(`^${t.title}.*${count}`) }));
const storedRules = async () => (await mirror.ask('GET', '/api/brief/rules')).json.rules.filter((rule) => !isOfPerson(rule));
const storedRule = async (title) => (await storedRules()).find(({ match }) => [match.title, ...(match.words ?? [])].includes(title));
const calendarFile = () => mirror.dataFile('cache/calendar-events.json');
const entry = (id, title, start, end, more = {}) => ({
  id, status: 'confirmed', title, description: '', location: '', start, end, isAllDay: false, htmlLink: '', calendarId: 'calendar_source_5', sourceId: 'calendar_source_5', calendarSummary: 'Training Bambini',
  calendarColor: '', calendarTextColor: '', isRecurring: false, recurringEventId: '', attendees: [], declined: false, ...more,
});
const setEvents = async (change) => {
  const cache = JSON.parse(readFileSync(calendarFile(), 'utf8'));
  writeFileSync(calendarFile(), JSON.stringify({ ...cache, events: change(cache.events) }));
  // The mirror keeps what it has read until something changes.
  await mirror.ask('POST', '/api/brief/rules', { rule: { id: 'fresh', match: { scope: 'words', words: ['Nichts'] }, skip: true } });
  await mirror.ask('DELETE', '/api/brief/rules/fresh');
};
const openAll = async (page) => {
  const folded = page.locator('details:not([open]) > summary');
  for (let count = await folded.count(); count > 0; count = await folded.count()) {
    await folded.first().click();
    assert.ok(await folded.count() < count, 'it stays folded');
  }
};

// ---- The words, without a browser ----

const FAMILY = { members: [{ id: 'jonas', name: 'Jonas' }, { id: 'mia', name: 'Mia' }], savedPlaces: [{ id: 'pool', name: 'Schwimmbad' }] };
const wordsIn = (language) => makeWords(TEXTS[language], FAMILY);
const sourcesOf = () => readdirSync(BACKEND).filter((name) => name.endsWith('.js')).map((name) => readFileSync(new URL(name, BACKEND), 'utf8')).join('\n');

test('every reason of the mirror has words in both languages', () => {
  const code = ['lines.js', 'card.js'].map((name) => readFileSync(new URL(name, BACKEND), 'utf8')).join('\n');
  const said = code.split('\n').flatMap((line) => line.match(/(?:why: |leave\(|leftOut\(line, |EVENING_BEFORE = )(.*)/)?.slice(1) ?? []);
  const textsIn = (line) => [...line.matchAll(/'((?:[^'\\]|\\.)*)'|`([^`]*)`/g)].map(([, plain, filled]) => plain?.replaceAll("\\'", "'") ?? filled.replace(/\$\{[^}]*\}/g, 'Mia'));
  const reasons = [...new Set(said.flatMap(textsIn))];
  assert.ok(reasons.length >= 23, reasons.join('\n'));
  for (const language of ['en', 'de']) {
    const { reasons: known, reasonsWith } = TEXTS[language].brief;
    const words = [...Object.values(known), reasonsWith.away('Mia', true), reasonsWith.named('Mia'), reasonsWith.noRoom, reasonsWith.broken];
    for (const reason of reasons) assert.ok(words.includes(wordsIn(language).reason(reason)), `${language}: ${reason}`);
  }
  assert.equal(wordsIn('en').reason('Jonas und Mia: away'), 'Jonas und Mia are away.');
  assert.equal(wordsIn('de').reason('Mia: away'), 'Mia ist nicht da.');
});

test('everything that the brief refuses has words in both languages', () => {
  const codes = [...sourcesOf().matchAll(/new PublicError\([^;]*?, \d{3}, '(\w+)'\)/g)].map(([, code]) => code).filter((code) => !['no_such_source', 'no_such_rule'].includes(code)); // the page Connections, and deleting twice
  assert.ok(codes.length >= 5, codes.join());
  for (const language of ['en', 'de']) for (const code of codes) assert.ok(TEXTS[language].brief.codes[code], `${language}: ${code}`);
});

test('every kind of evidence is a sentence', () => {
  const live = { what: 'live', evidence: 'provider', observedAt: NOW, status: 'live' };
  const all = [
    ...['user', 'title', 'attendee', 'profile', 'calendar', 'notes'].map((evidence) => ({ what: 'person', value: 'Mia', evidence })),
    { what: 'start', value: '08:10', evidence: 'calendar', calendar: 'Familie' }, { what: 'start', value: '2026-03-19', evidence: 'calendar', calendar: 'Familie' },
    { what: 'start', value: '2026-03-19', evidence: 'user', calendar: '' },
    ...['train', 'flight', 'route'].map((value) => ({ what: 'unasked', value, evidence: 'calendar', calendar: 'Jonas Arbeit', calendarId: 'work' })),
    { what: 'other', value: 'Klavier', evidence: 'calendar', calendar: 'Familie' },
    ...['user', 'calendar'].map((evidence) => ({ what: 'tentative', value: 'not fixed yet', evidence })),
    ...['user', 'notes', 'title'].flatMap((evidence) => ['place', 'bring', 'journey'].map((what) => ({ what, value: 'Bremen', evidence }))),
    ...['number', 'route'].map((evidence) => ({ what: 'journey', value: 'Bremen', evidence })), { what: 'remind', value: 'Taxi!', evidence: 'user' },
    ...['route', 'train', 'flight', 'hours', 'alerts', 'holidays'].map((value) => ({ ...live, value, source: 'transitous' })), { ...live, value: 'hours', source: 'openMeteo', status: 'plan', approximate: true },
  ];
  for (const language of ['en', 'de']) {
    for (const item of all) {
      const text = wordsIn(language).evidence(item);
      assert.match(text, /^[\p{Lu}\d"].*\.$/u, JSON.stringify(item));
      assert.doesNotMatch(text, /undefined|null|openMeteo|transitous/, JSON.stringify(item));
    }
  }
});

test('a question is asked as people ask it', () => {
  const [wednesday, next, thursday] = ['2026-03-18', '2026-03-25', '2026-03-19'].map((day) => ({ id: day, start: `${day}T15:00:00+01:00`, isRecurring: true, recurringEventId: 'swim' }));
  const single = { id: 'one', start: '2026-03-21T15:00:00+01:00', isRecurring: false };
  const far = { id: 'far', start: '2026-04-02', isAllDay: true, isRecurring: false };
  const ask = (language, question, event, events = [event]) => wordsIn(language).question({ kind: 'who', about: [], label: 'Schwimmen', ...question }, event, events).text;
  const mia = { about: ['mia'] };
  assert.equal(ask('en', mia, wednesday, [wednesday, next]), 'Who takes Mia to "Schwimmen" on Wednesdays?');
  assert.equal(ask('de', mia, wednesday, [wednesday, next]), 'Wer bringt Mia mittwochs zu "Schwimmen"?');
  assert.equal(ask('de', mia, { ...wednesday, everyDays: 7 }), 'Wer bringt Mia mittwochs zu "Schwimmen"?', 'a web calendar says how often');
  assert.equal(ask('en', mia, wednesday, [wednesday, thursday, next]), 'Who takes Mia to "Schwimmen" today?', 'on several days of the week');
  assert.equal(ask('de', mia, { ...wednesday, everyDays: 14 }, [wednesday]), 'Wer bringt Mia heute zu "Schwimmen"?');
  assert.equal(ask('en', { ...mia, label: 'Elternabend 3b' }, single), 'Who goes to "Elternabend 3b" on Saturday?');
  assert.equal(ask('de', { ...mia, label: 'Elternabend 3b' }, single), 'Wer geht am Samstag zu "Elternabend 3b"?');
  assert.equal(ask('de', {}, thursday), 'Für wen ist "Schwimmen" morgen?');
  assert.equal(ask('en', {}, thursday), 'Who is "Schwimmen" tomorrow for?');
  assert.equal(ask('de', { kind: 'trip', label: 'Messe' }, far), 'Ist "Messe" am 2. April eine Reise?');
  assert.equal(ask('en', { kind: 'trip', label: 'Messe' }, far), 'Is "Messe" on 2 April a trip away from home?');
});

test('a rule says what it does, and for which entries it is there', () => {
  const rule = { origin: 'answer', match: { scope: 'words', words: ['Schwimmen'] }, people: ['mia'], placeId: 'pool', bring: 'Badesachen', early: 10, mode: 'bike' };
  assert.equal(wordsIn('en').effects(rule), 'For Mia. Place: Schwimmbad. Take Badesachen. Be there 10 minutes early. By bike.');
  assert.equal(wordsIn('de').effects(rule), 'Für Mia. Ort: Schwimmbad. Badesachen mitnehmen. 10 Minuten früher da sein. Mit dem Rad.');
  assert.match(wordsIn('en').effects({ people: ['gone'] }), /not in the family any more/);
  const events = ['2026-03-25', '2026-03-17', '2026-03-20'].map((day) => ({ id: day, title: 'Schwimmen Halle', start: `${day}T15:00:00+01:00`, end: `${day}T16:00:00+01:00` }));
  assert.equal(nextOf(rule, events).id, '2026-03-20');
  assert.equal(ruleFor([{ ...rule, origin: 'profile' }, rule], { scope: 'words', words: ['schwimmen'] }), rule);
});

// ---- Questions ----

test('an answer counts at once, and Undo takes it back', async () => {
  const page = await open();
  const box = questions(page);
  await seen(box.getByRole('heading', { name: 'Who goes to "Elternabend 3b" tomorrow?' }));
  await seen(box.getByText('1 of 2', { exact: true }));
  await badge(page, 2);
  await press(box, 'Lena');
  await seen(saved(box).getByText('For Lena.'));
  assert.deepEqual((await storedRule('Elternabend 3b')).people, ['member_2']);
  await seen(box.getByRole('heading', { name: 'Who takes Ben to "Training" on Friday?' }));
  await seen(box.getByText('1 of 1', { exact: true }));
  await badge(page, 1);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), t.outcome.saved);

  await press(saved(box), t.outcome.undo);
  await gone(saved(box));
  await seen(box.getByText('1 of 2', { exact: true }));
  await badge(page, 2);
  assert.equal(await storedRule('Elternabend 3b'), undefined);
  assert.ok(await page.evaluate(() => document.activeElement !== document.body), 'the keyboard stays in the block');
});

test('whoever takes a child is there together with it, and the mirror shows it before and after', async () => {
  const page = await open();
  const box = questions(page);
  await press(box, t.questions.next);
  await seen(box.getByRole('heading', { name: 'Who takes Ben to "Training" on Friday?' }));
  await press(box, 'Jonas');
  const outcome = saved(box);
  await seen(outcome.getByText('For Ben and Jonas.'));
  await seen(outcome.getByText(/^Tomorrow, 19:00$/));
  await seen(outcome.getByText('Benni: Training'));
  await seen(outcome.getByText('Jonas und Benni: Training'));
  assert.deepEqual((await storedRule('Training')).people, ['member_4', 'member_1']);
  // One question is left. It stands below the answer, on a phone out of sight.
  await press(outcome, t.questions.next);
  await gone(outcome);
  await seen(box.getByRole('heading', { name: 'Who goes to "Elternabend 3b" tomorrow?' }));
});

test('names and titles without a space, longer than any screen, break', async () => {
  const LONG = 'Donaudampfschifffahrt'.repeat(12);
  await mirror.edit((tree) => setAt(tree, '/household/members', tree.household.members.map((member) => ({ ...member, name: LONG + member.id }))));
  const longer = (value) => JSON.parse(JSON.stringify(value).replace(/"(title|summary|text)":"[^"]+"/g, (_, key) => `"${key}":"${LONG}"`));
  for (const path of ['questions', 'explain', 'rules']) {
    const { json } = await mirror.ask('GET', `/api/brief/${path}`);
    mirror.answers[`GET /brief/${path}`] = () => [200, longer(json)];
  }
  const page = await open({ size: 'phone' });
  await seen(questions(page).getByRole('button').first());
  await openAll(page);
  await checkWidth(page, 'the daily brief');
  const alone = questions(page).getByText(t.questions.alone(''));
  while (!await alone.count()) await press(questions(page), t.questions.next);
  await checkWidth(page, 'the question about a child');
});

test('on a phone the next question is on the screen after an answer', async () => {
  const page = await open({ size: 'phone' });
  const box = questions(page);
  await press(box, 'Lena');
  await press(saved(box), t.questions.next);
  await gone(saved(box));
  await comesIntoView(box.getByRole('heading', { name: 'Who takes Ben to "Training" on Friday?' }), 'the next question');
  await press(box, 'Jonas');
  await seen(saved(box));
  // Nothing is left to ask, so the button does not promise it.
  await press(saved(box), t.outcome.done);
  await gone(saved(box));
});

test('a train of a calendar of work: the page says why its delay is missing, and leads to the switch', async () => {
  const kept = { what: 'unasked', value: 'train', evidence: 'calendar', calendar: 'Jonas Arbeit', calendarId: 'calendar_source_1' };
  const { json } = await mirror.ask('GET', '/api/brief/explain');
  mirror.answers['GET /brief/explain'] = () => [200, { ...json, lines: json.lines.map((line, place) => (place ? line : { ...line, evidence: [...line.evidence, kept] })) }];
  const page = await open();
  const box = onMirror(page);
  await press(box, t.card.why);
  await seen(box.getByText(t.evidence.unasked.train('Jonas Arbeit')));
  await box.getByRole('button', { name: `${t.card.letLeave}: Jonas Arbeit` }).click();
  await page.waitForFunction(() => document.activeElement?.closest('[data-setting="/household/calendarRoles/calendar_source_1/mayLeave"]'));
});

test('a child can go alone, and then nobody is asked again', async () => {
  const page = await open();
  const box = questions(page);
  await press(box, t.questions.next);
  const asked = box.getByRole('heading', { name: 'Who takes Ben to "Training" on Friday?' });
  await seen(asked);
  await press(box, 'Ben goes alone');
  await seen(saved(box).getByText('For Ben. No more questions about it.'));
  await gone(asked);
  await press(box, t.questions.dontAsk);
  await seen(saved(box).getByText(t.effects.skip));
  await press(saved(box), t.outcome.done);
  await seen(box.getByText(t.questions.none));
  assert.equal(await page.getByRole('link', { name: new RegExp(`^${t.title}`) }).first().innerText(), t.title, 'no number in the menu');
});

test('what happens every week is asked for the whole series, and it can be different each time', async () => {
  // While it is left out of the brief, an answer would change nothing. So the mirror does not ask.
  await mirror.edit((tree) => setAt(tree, '/services/context/suppressRoutineRecurringEvents', false));
  await setEvents((events) => {
    const training = events.find(({ title }) => title === 'Training');
    const weekly = [19, 26].map((day) => ({ ...training, id: `turnen_${day}`, title: 'Turnen', start: `2026-03-${day}T15:00:00+01:00`, end: `2026-03-${day}T16:00:00+01:00`, isRecurring: true, recurringEventId: 'turnen' }));
    return [...events.filter(({ title }) => title !== 'Elternabend 3b' && title !== 'Training'), ...weekly];
  });
  const page = await open();
  const box = questions(page);
  const asked = box.getByRole('heading', { name: 'Who takes Ben to "Turnen" on Thursdays?' });
  await seen(asked);
  await press(box, t.questions.differs);
  await seen(saved(box).getByText(t.effects.skip));
  await gone(asked);
  assert.deepEqual((await storedRule('Turnen')).match, { scope: 'series', uid: 'turnen', title: 'Turnen' });
  await press(saved(box), t.outcome.undo);
  await seen(asked);
});

test('a trip gets its town, or is none', async () => {
  await setEvents((events) => [...events.filter(({ title }) => title !== 'Elternabend 3b' && title !== 'Training'), entry('trip', 'Jonas Dienstreise', '2026-03-23', '2026-03-26', { isAllDay: true })]);
  const page = await open();
  const box = questions(page);
  await seen(box.getByRole('heading', { name: /^Is "Dienstreise" on Monday a trip/ }));
  await press(box, t.questions.yes);
  await box.getByLabel(t.sheet.tripTo).fill('Bremen');
  await press(box, en.shell.place.search);
  await box.getByRole('button', { name: /Bremen/ }).click();
  await seen(saved(box).getByText(/^A trip to Bremen\.$/));
  assert.equal((await storedRule('Jonas Dienstreise')).journey.to, 'Bremen');
  await press(saved(box), t.outcome.undo);
  await press(box, t.questions.no);
  await seen(saved(box).getByText(t.effects.noJourney));
  assert.equal((await storedRule('Jonas Dienstreise')).journey, false);
});

test('an answer that does not arrive says so, and the question stays', async () => {
  const page = await open();
  const box = questions(page);
  mirror.answers['POST /brief/rules'] = () => [503, { error: 'The brief is not ready', code: 'brief_unread' }];
  await press(box, 'Lena');
  await seen(box.getByText(t.questions.notSaved(t.codes.brief_unread)));
  await seen(box.getByRole('heading', { name: 'Who goes to "Elternabend 3b" tomorrow?' }));
  delete mirror.answers['POST /brief/rules'];
  await press(box, 'Lena');
  await seen(saved(box));
  assert.equal(await box.getByText(t.codes.brief_unread).count(), 0);
});

test('an answer that arrived counts, also when the mirror could not say so', async () => {
  const page = await open();
  const box = questions(page);
  // A browser may ask once more by itself.
  const loses = () => { mirror.trouble.losesAnswers = 2; };
  mirror.trouble.holds = async (method, path) => { if (method === 'GET' && path === '/brief/rules') mirror.trouble.losesAnswers = 0; };
  loses();
  await press(box, 'Lena');
  await seen(saved(box).getByText('For Lena.'));
  assert.deepEqual((await storedRule('Elternabend 3b')).people, ['member_2']);
  loses();
  await press(saved(box), t.outcome.undo);
  await gone(saved(box));
  assert.equal(await storedRule('Elternabend 3b'), undefined);
});

test('a question goes at once with its answer, also when the mirror takes long to find the next ones', async () => {
  const page = await open();
  const box = questions(page);
  await seen(box.getByRole('heading', { name: 'Who goes to "Elternabend 3b" tomorrow?' }));
  let goOn;
  const isRead = new Promise((resolve) => { goOn = resolve; });
  mirror.trouble.holds = async (method, path) => { if (path === '/brief/questions') await isRead; };
  await press(box, 'Lena');
  await seen(saved(box));
  await seen(box.getByRole('heading', { name: 'Who takes Ben to "Training" on Friday?' }));
  await badge(page, 1);
  await press(box, t.questions.more);
  assert.equal(await sheet(page).getByRole('button', { name: 'Ben', exact: true }).getAttribute('aria-pressed'), 'true', 'he is there anyway');
  await press(sheet(page), 'Jonas');
  await press(sheet(page), t.sheet.save);
  await seen(saved(sheet(page)).getByText('For Ben and Jonas.'));
  await press(saved(sheet(page)), t.outcome.done);
  assert.equal(await box.getByRole('heading', { level: 3 }).count(), 0);
  goOn();
  await seen(saved(box));
  assert.deepEqual((await storedRule('Training')).people, ['member_4', 'member_1']);
});

test('when the mirror is back, everything goes on by itself', async () => {
  const page = await open();
  mirror.trouble.isDown = true;
  await press(questions(page), 'Lena');
  await seen(questions(page).getByText(t.questions.notSaved(en.shell.problems.silent)));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  for (const box of [rules(page), onMirror(page)]) await seen(box.getByText(en.shell.problems.silent));
  await seen(page.getByText(/^The mirror has not answered since/).first());
  mirror.trouble.isDown = false;
  for (const box of [rules(page), onMirror(page)]) await box.getByText(en.shell.problems.silent).waitFor({ state: 'hidden', timeout: 15000 });
  await press(questions(page), 'Lena');
  await seen(saved(questions(page)));
});

test('"More choices" opens the sheet: several people, a sentence, and for how long it counts', async () => {
  const page = await open({ size: 'phone', language: 'de' });
  const de = TEXTS.de.brief;
  await card(page, de.questions.title).getByRole('button', { name: de.questions.more }).tap();
  const box = sheet(page);
  await seen(box.getByRole('heading', { name: de.sheet.titles.who }));
  await seen(box.getByText('Morgen, 19:00 - 20:30, Kalender Schule 3b').or(box.getByText(/^Morgen, 19:00 - \d\d:\d\d, Kalender Schule 3b$/)));
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H2', 'no keyboard of the phone');
  for (const name of ['Jonas', 'Lena']) await box.getByRole('button', { name, exact: true }).tap();
  await box.getByLabel(de.sheet.remind).fill('Um 18 Uhr essen');
  await box.getByRole('radio', { name: de.sheet.scopes.words }).check();
  await seen(box.getByText(/^Passt gerade auf 1 Termin: Elternabend 3b\./));
  await box.getByRole('button', { name: de.sheet.save }).tap();
  await seen(box.getByRole('group', { name: de.outcome.saved }).getByText('Für Jonas und Lena. Der Spiegel sagt "Um 18 Uhr essen".'));
  const { match, people, remind } = await storedRule('Elternabend 3b');
  assert.deepEqual({ match, people, remind }, { match: { scope: 'words', words: ['Elternabend 3b'] }, people: ['member_1', 'member_2'], remind: 'Um 18 Uhr essen' });
  await box.getByRole('button', { name: de.outcome.done }).tap();
  await gone(box);
});

// ---- On the mirror ----

test('the card can be seen now, in the evening, in the morning and at another time', async () => {
  const page = await open();
  const box = onMirror(page);
  await seen(box.getByText('Benni: Kinderarzt'));
  await box.getByRole('radio', { name: t.card.looks.evening }).check();
  await seen(box.getByText('Papiertonne rausstellen'));
  await seen(box.getByText(t.card.later('Today, 19:00')));
  await page.keyboard.press('ArrowRight');
  await seen(box.getByText(t.card.later('Today, 07:00')));
  await press(box, t.card.other);
  await box.getByLabel(t.card.otherLabel).fill('2026-03-19T19:30');
  await seen(box.getByText('Biotonne rausstellen'));
  assert.equal(await box.getByRole('radio', { checked: true }).count(), 0);
  await box.getByLabel(t.card.otherLabel).fill('2031-03-19T19:30');
  await seen(box.getByText(t.codes.time_out_of_reach));
  await box.getByRole('radio', { name: t.card.looks.now }).check();
  await seen(box.getByText('Benni: Kinderarzt'));
  assert.equal(await box.getByText(t.codes.time_out_of_reach).count(), 0);
});

test('a day is typed with the keyboard, and the card waits until it is a day', async () => {
  const page = await open();
  const box = onMirror(page);
  await press(box, t.card.other);
  const input = box.getByLabel(t.card.otherLabel);
  assert.equal(await input.inputValue(), '2026-03-18T06:58');
  const before = mirror.requests.filter(({ path }) => path === '/brief/explain').length;
  for (const value of ['0002-03-19T19:30', '0020-03-19T19:30', '0202-03-19T19:30', '2026-03-19T19:30']) {
    await input.fill(value);
    assert.equal(await input.inputValue(), value);
  }
  await seen(box.getByText('Biotonne rausstellen'));
  assert.equal(await box.getByText(t.codes.time_out_of_reach).count(), 0);
  assert.equal(mirror.requests.filter(({ path }) => path === '/brief/explain').length, before + 1);
});

test('nobody asks the mirror while the page is in the background', async () => {
  const page = await open();
  await page.clock.install();
  await page.reload();
  await seen(onMirror(page).getByText('Benni: Kinderarzt'));
  await page.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }));
  const count = () => mirror.requests.filter(({ path }) => path === '/brief/explain').length;
  const before = count();
  await page.clock.runFor(5 * 60000);
  await page.waitForTimeout(200);
  assert.equal(count(), before);
});

test('the card speaks the language of the mirror, for a screen reader too', async () => {
  const page = await open();
  assert.equal(await onMirror(page).getByText('Benni: Kinderarzt').evaluate((element) => element.closest('[lang]').lang), 'de');
});

test('the page says why something is there, why something is not, and shows it again', async () => {
  const page = await open();
  const box = onMirror(page);
  await press(box, t.card.why);
  await seen(box.getByText('Benni: the name is in the title.'));
  await seen(box.getByText('08:10: from the calendar Familie.'));
  await seen(box.getByText('Today, 09:30. Hidden by your rule.'));
  await seen(box.getByText('Tomorrow, 16:00. It comes at 17:00 the evening before.'));
  await press(box, `${t.card.showAgain}: Teamrunde`);
  await seen(box.getByRole('group', { name: t.outcome.deleted }));
  assert.equal(await storedRule('Teamrunde'), undefined);
  await gone(rules(page).getByText('"Teamrunde"'));
  await press(box, t.outcome.undo);
  await seen(box.getByText('Today, 09:30. Hidden by your rule.'));
  assert.equal((await storedRule('Teamrunde')).hide, true);
});

test('an entry of a calendar that is left out leads to that calendar', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, '/household/calendarRoles/calendar_source_2/role', 'ignore'), '/services/context/briefExcludedCalendarIds', ['calendar_source_1', 'calendar_source_2']));
  const page = await open();
  await press(onMirror(page), t.card.why);
  await seen(onMirror(page).getByText(t.reasons['its calendar is left out']));
  assert.equal(await page.getByRole('link', { name: `${t.card.openCalendar}: Schule 3b` }).getAttribute('href'), '#/people/calendar_source_2');
});

test('what is wrong is chosen first, and then said', async () => {
  const page = await open();
  await press(onMirror(page), t.card.wrong);
  await sheet(page).getByRole('button', { name: /^Benni: Kinderarzt/ }).click();
  const box = sheet(page);
  await seen(box.getByRole('heading', { name: t.sheet.titles.wrong }));
  await seen(box.getByText(t.sheet.onMirror('Benni: Kinderarzt')));
  await press(box, 'Mia');
  await box.getByLabel(t.sheet.bring).fill('Gelbes Heft');
  await press(box, t.sheet.save);
  await seen(saved(box).getByText('For Mia. Take Gelbes Heft.'));
  await press(saved(box), t.outcome.done);
  await seen(onMirror(page).getByText('Gelbes Heft mitnehmen'));
  await page.waitForFunction((text) => document.activeElement.textContent === text, t.card.wrong);
});

test('without a calendar the page says so', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, '/sources', []), '/services/google/selectedCalendarIds', []));
  await setEvents(() => []);
  const page = await open();
  await seen(onMirror(page).getByText(t.card.noCalendar));
  assert.equal(await page.getByRole('link', { name: t.card.addCalendar }).getAttribute('href'), '#/people');
  await seen(questions(page).getByText(t.questions.none));
});

// ---- Rules ----

test('the rules say what they do and when it is next, and what counts not soon is folded away', async () => {
  const page = await open();
  const box = rules(page);
  await seen(box.getByRole('link', { name: '"Papiertonne" The mirror says "Am Abend an die Strasse stellen". Only tomorrow.' }));
  assert.equal(await box.getByText('"Schwimmen"').isVisible(), false);
  await box.getByText(t.rules.others(2)).click();
  await seen(box.getByText('For Mia. Place: Schwimmbad. Take Badesachen und Handtuch.'));
  await seen(box.getByText('"Zahnarzt"'));
  assert.equal(await box.getByText('"Mama"').count(), 0, 'a word for a person stands under People and calendars');
});

test('a rule is added, changed, switched off and deleted, and each step can be taken back', async () => {
  const page = await open();
  await press(rules(page), `${en.shell.add}: ${t.rules.rule}`);
  const box = sheet(page);
  await press(box, t.sheet.save);
  await seen(box.getByText(t.sheet.needsWords));
  await box.getByLabel(t.sheet.words).fill('Klavier');
  await press(box, t.sheet.save);
  await seen(box.getByText(t.sheet.needsEffect));
  await box.getByLabel(t.sheet.bring).fill('Noten');
  await press(box, t.sheet.save);
  await seen(saved(box).getByText('Take Noten.'));
  await press(saved(box), t.outcome.done);
  const { id, origin } = await storedRule('Klavier');
  assert.equal(origin, 'manual');

  await rules(page).getByRole('link', { name: /^"Klavier" Take Noten\. Next tomorrow\.$/ }).click();
  await page.waitForURL((url) => url.hash === `#/brief/${id}`);
  await box.getByText(en.shell.more).click();
  await box.getByLabel(t.sheet.early).fill('zehn');
  await press(box, t.sheet.save);
  await seen(box.getByRole('alert').getByText(t.sheet.earlyWrong));
  await box.getByLabel(t.sheet.early).fill('10');
  await box.getByLabel(t.sheet.outdoor).check();
  await press(box, t.sheet.save);
  await seen(saved(box).getByText('Take Noten. Be there 10 minutes early. It is outside.'));
  await press(saved(box), t.outcome.undo);
  await gone(box);
  assert.equal((await storedRule('Klavier')).early, undefined);
  assert.equal(new URL(page.url()).hash, '#/brief');

  await rules(page).getByRole('link', { name: /^"Klavier"/ }).click();
  await box.getByLabel(t.sheet.inUse).uncheck();
  await press(box, t.sheet.save);
  await press(saved(box), t.outcome.done);
  await rules(page).getByText(t.rules.others(3)).click();
  await rules(page).getByRole('link', { name: `"Klavier" Take Noten. ${t.rules.isOff}` }).click();
  await press(box, t.sheet.delete);
  await seen(box.getByRole('group', { name: t.outcome.deleted }));
  assert.equal(await storedRule('Klavier'), undefined);
  await press(box, t.outcome.undo);
  await gone(box);
  assert.equal((await storedRule('Klavier')).bring, 'Noten');
});

test('after a rule is deleted the keyboard goes on at the rules', async () => {
  const page = await open();
  await rules(page).getByRole('link', { name: /^"Papiertonne"/ }).press('Enter');
  await sheet(page).getByRole('button', { name: t.sheet.delete }).press('Enter');
  await sheet(page).getByRole('group', { name: t.outcome.deleted }).getByRole('button', { name: t.outcome.done }).press('Enter');
  await gone(sheet(page));
  await page.keyboard.press('Tab');
  assert.ok(await rules(page).evaluate((box) => box.contains(document.activeElement)));
});

test('Back closes a rule, and typed words are not thrown away without a question', async () => {
  const page = await open();
  const link = rules(page).getByRole('link', { name: /^"Papiertonne"/ });
  await link.click();
  await seen(sheet(page));
  await page.goBack();
  await gone(sheet(page));
  await link.click();
  await sheet(page).getByLabel(t.sheet.remind).fill('Blaue Tonne');
  await page.keyboard.press('Escape');
  await seen(sheet(page).getByText(en.shell.throwAway));
  await press(sheet(page), en.shell.throwAwayButton);
  await gone(sheet(page));
  assert.equal((await storedRule('Papiertonne')).remind, 'Am Abend an die Strasse stellen');
});

test('a rule that somebody thought better of is not saved', async () => {
  const page = await open();
  const before = await storedRules();
  await press(rules(page), `${en.shell.add}: ${t.rules.rule}`);
  await sheet(page).getByLabel(t.sheet.words).fill('Klavier');
  await sheet(page).getByLabel(t.sheet.bring).fill('Noten');
  await press(sheet(page), en.shell.cancel);
  await gone(sheet(page));
  assert.deepEqual(await storedRules(), before);
});

test('own words are read, and a place that is only typed is not lost', async () => {
  const page = await open();
  await press(rules(page), `${en.shell.add}: ${t.rules.rule}`);
  const box = sheet(page);
  await box.getByLabel(t.sheet.words).fill('Flöte');
  await box.getByText(en.shell.more).click();
  await box.getByLabel(t.sheet.note).fill('Mia geht, im Schwimmbad');
  await press(box, t.sheet.save);
  await seen(box.getByText(t.sheet.needsRead));
  await press(box, t.sheet.read);
  await seen(box.getByText('Understood: For Mia. Place: Schwimmbad. Check it, then save.'));
  await box.getByRole('button', { name: en.shell.place.change }).click();
  await box.getByLabel(t.sheet.place).fill('Musikschule');
  await press(box, t.sheet.save);
  await seen(box.getByText(t.sheet.needsPlace('Musikschule')));
  await box.getByLabel(t.sheet.place).fill('');
  await press(box, t.sheet.save);
  await seen(saved(box).getByText('For Mia.'));
  assert.deepEqual((await storedRule('Flöte')).people, ['member_3']);
});

test('a rule that is gone on another device is deleted here too, and a change brings it back', async () => {
  for (const [act, outcome, left] of [
    [(box) => press(box, t.sheet.delete), t.outcome.deleted, 'Am Abend an die Strasse stellen'],
    [async (box) => {
      await box.getByLabel(t.sheet.remind).fill('Blaue Tonne');
      await press(box, t.sheet.save);
    }, t.outcome.saved, undefined],
  ]) {
    const page = await open({ address: 'brief/rule_papier' });
    await seen(sheet(page));
    await mirror.ask('DELETE', '/api/brief/rules/rule_papier');
    await act(sheet(page));
    await press(sheet(page).getByRole('group', { name: outcome }), t.outcome.undo);
    await gone(sheet(page));
    assert.equal((await storedRule('Papiertonne'))?.remind, left);
    await page.context().close();
  }
});

test('what the mirror does not answer can be asked for again', async () => {
  for (const path of ['questions', 'rules', 'explain']) mirror.answers[`GET /brief/${path}`] = () => [503, { error: 'not ready', code: 'brief_unread' }];
  const page = await openPage(browser, mirror, { address: 'system' });
  await setClock(page);
  await page.goto(`${mirror.url}#/brief`);
  await page.reload();
  for (const box of [questions(page), rules(page), onMirror(page)]) await seen(box.getByText(t.codes.brief_unread));
  mirror.answers = { 'GET /state': mirror.answers['GET /state'] };
  for (const box of [questions(page), rules(page), onMirror(page)]) await press(box, en.shell.tryAgain);
  await seen(rules(page).getByText('"Papiertonne"'));
  for (const box of [questions(page), rules(page), onMirror(page)]) await gone(box.getByText(t.codes.brief_unread));
});

test('a login that somebody has closed is not opened again by the card that looks every minute', async () => {
  const page = await open();
  await page.clock.install();
  await page.reload();
  await seen(onMirror(page).getByText('Benni: Kinderarzt'));
  await page.answered();
  mirror.token = 'another one';
  await page.clock.runFor(61000);
  await sheet(page).getByRole('button', { name: en.shell.close }).click();
  await gone(sheet(page));
  const before = mirror.requests.length;
  await page.clock.runFor(61000);
  await page.waitForTimeout(300);
  assert.ok(mirror.requests.length > before, 'it asked again');
  assert.equal(await sheet(page).count(), 0);
});

// ---- The settings of this page ----

test('every setting of this page has a field, and none of another page', async () => {
  const page = await open();
  await openAll(page);
  const shown = await page.locator('[data-setting]').evaluateAll((all) => all.map((element) => element.dataset.setting));
  const { services } = await mirror.tree();
  const inside = (value, path) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).flatMap(([key, item]) => inside(item, `${path}/${key}`)) : [path]);
  const isHere = (path) => homeOf(path).address === 'brief' && homeOf(path).label !== 'rules';
  assert.deepEqual(shown.sort(), inside(services, '/services').filter(isHere).sort());
  assert.equal(shown.length, 9);
});

test('a switch waits for the bar, survives a reload, and the card follows after the save', async () => {
  const page = await open();
  const bins = '/services/context/signals/household';
  await onMirror(page).getByRole('radio', { name: t.card.looks.evening }).check();
  await seen(onMirror(page).getByText('Papiertonne rausstellen'));
  await field(page, bins).getByRole('switch').uncheck();
  await seen(field(page, bins).getByText(en.shell.notSaved));
  await field(page, '/services/context/maxLines').getByRole('radio', { name: '1' }).check();
  await page.reload();
  await seen(field(page, bins).getByText(en.shell.notSaved));
  assert.equal(getAt(await mirror.tree(), bins), true);
  await onMirror(page).getByRole('radio', { name: t.card.looks.evening }).check();
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  await gone(onMirror(page).getByText('Papiertonne rausstellen'));
  assert.equal(await onMirror(page).locator('li').count(), 1);
  const tree = await mirror.tree();
  assert.equal(getAt(tree, bins), false);
  assert.equal(getAt(tree, '/services/context/maxLines'), 1);
});

test('the AI and what may leave the house say in one sentence how things are', async () => {
  const page = await open();
  const summary = page.locator('summary').filter({ hasText: t.privacy.title });
  await seen(summary.getByText(t.privacy.aiGets['cloud-redacted']));
  await summary.click();
  await page.getByRole('radio', { name: t.choices.mayLeave.full }).check();
  await seen(summary.getByText(t.privacy.aiGets.full));
  await seen(page.getByText(t.privacy.means.full));
  await field(page, '/services/llm/enabled').getByRole('switch').uncheck();
  await seen(summary.getByText(t.privacy.aiOff));
  await summary.click();
  await seen(summary.getByText(en.shell.notSaved));
  await bar(page).getByRole('button', { name: en.shell.save }).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
  const { llm } = (await mirror.tree()).services;
  assert.deepEqual({ enabled: llm.enabled, privacyMode: llm.privacyMode }, { enabled: false, privacyMode: 'full' });
});

test('an AI without a key gets nothing, and the page says so', async () => {
  await mirror.edit((tree) => ({ ...tree, services: { ...tree.services, llm: { ...tree.services.llm, enabled: true, provider: 'google' } } }));
  const page = await open();
  const summary = page.locator('summary').filter({ hasText: t.privacy.title });
  await seen(summary.getByText(t.privacy.noKey));
  assert.equal(await summary.getByText(t.privacy.aiGets['cloud-redacted']).count(), 0);
});

test('in the mode in which nothing leaves the house no place is searched', async () => {
  await mirror.edit((tree) => setAt(tree, '/services/llm/privacyMode', 'local-only'));
  const page = await open();
  await press(rules(page), `${en.shell.add}: ${t.rules.rule}`);
  assert.equal(await sheet(page).getByRole('button', { name: en.shell.place.search }).count(), 0);
  await sheet(page).getByLabel(t.sheet.words).fill('Flöte');
  await sheet(page).getByLabel(t.sheet.place).fill('Musikschule');
  await press(sheet(page), en.shell.place.asItIs);
  await press(sheet(page), t.sheet.save);
  await seen(saved(sheet(page)).getByText('Place: Musikschule.'));
});

// ---- The rules for every page ----

for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de']]) {
  test(`the rules hold with everything open: ${size}, ${language}`, async () => {
    const words = TEXTS[language].brief;
    const page = await open({ size, language, reducedMotion: 'reduce' });
    await seen(page.getByText('"Papiertonne"'));
    await checkTitle(page, 'brief', { title: words.title, language });
    await checkRules(page, 'closed'); await press(page, words.card.why);
    await press(page, words.card.other);  await openAll(page);
    await checkRules(page, 'open');
    await checkCalm(page, 'open');
    await press(page, words.card.wrong);
    await checkRules(page, 'what is wrong');
    await sheet(page).getByRole('button', { name: /^Benni: Kinderarzt/ }).click();
    await sheet(page).locator('summary').click();
    await checkRules(page, 'the sheet');
    await sheet(page).getByRole('button', { name: 'Mia', exact: true }).click();
    await press(sheet(page), words.sheet.save);
    await seen(sheet(page).getByRole('group', { name: words.outcome.saved }));
    await checkRules(page, 'after an answer');
  });
}

test('on an iPad everything has its room', async () => {
  const page = await open({ size: { width: 820, height: 1180 }, hasTouch: true, language: 'de' });
  await page.getByRole('button', { name: TEXTS.de.brief.card.why }).tap();
  await openAll(page);
  await checkRules(page, 'iPad');
});

test('long names and big letters have room at every width', async () => {
  await mirror.edit((tree) => setAt(setAt(tree, '/household/members/member_1/name', 'Maximiliane-Charlotte Freifrau von Hohenstein-Wittelsbach'), '/household/members/member_4/name', 'Wolfeschlegelsteinhausenbergerdorffius'));
  await setEvents((events) => [...events.filter(({ title }) => title !== 'Elternabend 3b'), entry('long', 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabteilung', '2026-03-18T15:00:00+01:00', '2026-03-18T16:00:00+01:00')]);
  for (const [width, scale] of [[320, 100], [390, 100], [820, 100], [1280, 100], [1440, 100], [390, 200], [768, 200], [820, 200], [1280, 200], [1440, 200]]) {
    const page = await open({ size: { width, height: 900 }, language: 'de' });
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    await press(page, TEXTS.de.brief.card.why);
    await openAll(page);
    await checkWidth(page, `${width} px, ${scale} %`);
    await press(page, `${TEXTS.de.shell.add}: ${TEXTS.de.brief.rules.rule}`);
    await checkWidth(page, `the sheet, ${width} px, ${scale} %`);
    await page.context().close();
  }
});

test('with the keyboard everything is reached and seen', async () => {
  for (const viewport of Object.values(SIZES)) {
    const page = await open({ size: viewport });
    await field(page, '/services/context/signals/birthdays').getByRole('switch').uncheck(); // so that the bar lies over the page
    await checkFocus(page, `${viewport.width}`);
  }
});
