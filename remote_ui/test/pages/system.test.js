import '../helpers/zone.js';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { qrOf } from '../../src/pages/system/qr.js';
import { getAt, setAt } from '../../src/settings/paths.js';
import { TEXTS } from '../../src/texts/index.js';
import { contract } from '../helpers/contract.js';
import { keyOf, startMirror } from '../helpers/mirror.js';
import { checkCalm, checkFocus, checkRules, checkTitle, checkWidth } from '../helpers/rules.js';
import { HOST, SIZES, buildSite, openBrowser, openByName, openPage } from '../helpers/site.js';

// The page System, with the backend itself and the invented family of the contract.

const { en } = TEXTS;
const t = en.system;
const CODE = 'test-token-0123456789abcdef'; // of backend/test/helpers/server.js
const ACCENT = '/theme/accentColor';

let site;
let browser;
let mirror;
let state; // what the mirror says about itself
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
  const now = new Date().toISOString();
  // It has no PIN, so it asks for the access token. What the PIN changes is in pin.test.js.
  state = { ...contract('state'), hasPin: false, mirror: { ...contract('state').mirror, startedAt: now, lastSeenAt: now } };
  mirror.answers['GET /state'] = () => [200, state];
  // The computer of the tests is no mirror, so it would refuse.
  mirror.answers['GET /system/capabilities'] = () => [200, { canReboot: true, canRestartDisplay: true, timeZone: 'Europe/Berlin' }];
  for (const command of ['reboot', 'shutdown', 'restart-display']) mirror.answers[`POST /system/${command}`] = () => [200, { success: true }];
  context.after(async () => {
    await Promise.all(browser.contexts().map((each) => each.close()));
    await mirror.close();
  });
});

const open = (options) => openPage(browser, mirror, { address: 'system', ...options });
const stored = async (path) => getAt(await mirror.tree(), path);
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const input = (page, path) => field(page, path).locator('input, select').first();
const button = (where, name) => where.getByRole('button', { name, exact: true });
const sheet = (page) => page.getByRole('dialog');
const bar = (page) => page.getByRole('region', { name: en.shell.bar.label });
// What is read out stands in the page a second time.
const seen = (locator) => locator.and(locator.page().locator(':not(p.sr-only)')).first().waitFor({ state: 'visible' });
const gone = (locator) => locator.waitFor({ state: 'hidden' });
// After a question to the mirror the buttons fade in, and some get another colour.
const areButtonsBack = (page) => page.waitForFunction(() => document.getAnimations().every(({ playState }) => playState !== 'running') && [...document.querySelectorAll('dialog button')].every((each) => getComputedStyle(each).opacity === '1'));
const save = async (page) => {
  await button(bar(page), en.shell.save).click();
  await seen(bar(page).getByText(en.shell.bar.saved));
};
const posts = (path) => mirror.requests.filter((request) => request.method === 'POST' && request.path === path);
const code = (page) => sheet(page).getByLabel(en.shell.code.token, { exact: true });

describe('language and time', () => {
  test('what is chosen goes to the mirror with the next save', async () => {
    const page = await open();
    await input(page, '/system/displayLocale').selectOption('en');
    await field(page, '/system/timeFormat').getByRole('radio', { name: '12 h' }).click();
    await input(page, '/system/timezone').selectOption({ label: 'Lisbon' });
    await input(page, '/system/rotation').selectOption({ label: t.choices.rotation[270] });
    assert.equal(await stored('/system/displayLocale'), 'de', 'nothing is stored before the save');
    await save(page);
    const { system } = await mirror.tree();
    assert.deepEqual([system.displayLocale, system.timeFormat, system.timezone, system.rotation], ['en', '12h', 'Europe/Lisbon', 270]);
  });

  test('without a zone of its own the page says which one counts', async () => {
    const page = await open();
    await page.waitForFunction((words) => document.querySelector('[data-setting="/system/timezone"] option:checked')?.textContent === words, 'Automatic (Berlin)');
  });

  test('the list has towns and no names that only a computer knows', async () => {
    const page = await open();
    // Safari lists them, Chrome does not.
    await page.addInitScript(() => {
      const list = Intl.supportedValuesOf;
      Intl.supportedValuesOf = (what) => (what === 'timeZone' ? [...new Set([...list(what), 'CST6CDT', 'Etc/GMT+5', 'Factory'])] : list(what));
    });
    await page.reload();
    await seen(input(page, '/system/timezone'));
    const zones = await input(page, '/system/timezone').evaluate((select) => [...select.options].map(({ value }) => value));
    assert.ok(zones.length > 300 && zones.includes('Europe/Berlin') && zones.includes('America/Indiana/Knox'), String(zones.length));
    assert.deepEqual(zones.filter((zone) => zone && zone !== 'UTC' && (!zone.includes('/') || zone.startsWith('Etc/'))), []);
  });

  test('a zone that this browser does not know stays and is seen', async () => {
    await mirror.edit((tree) => setAt(tree, '/system/timezone', 'Etc/UTC'));
    const page = await open();
    assert.equal(await input(page, '/system/timezone').evaluate((select) => select.selectedOptions[0].textContent), 'UTC');
  });

  test('the language of the page is one of this device: it counts at once, stays, and is no setting of the mirror', async () => {
    const page = await open();
    await page.getByLabel(t.time.ofPage).selectOption('de');
    await seen(page.getByRole('heading', { name: TEXTS.de.system.time.title }));
    await checkTitle(page, 'another language', { title: TEXTS.de.system.title, language: 'de' });
    await page.reload();
    await seen(page.getByRole('heading', { name: TEXTS.de.system.time.title }));
    assert.ok(!mirror.requests.some(({ method }) => method === 'PUT'));
    assert.equal(await bar(page).count(), 0);
  });
});

describe('power', () => {
  const EVENING = '/system/power/autoShutdownEnabled';
  const TIME = '/system/power/autoShutdownTime';

  test('the switch for the evening says that nothing switches it on again, and has its time', async () => {
    const page = await open();
    await seen(field(page, EVENING).getByText(t.power.eveningHelp));
    assert.equal(await field(page, TIME).count(), 0);
    await input(page, EVENING).check();
    await input(page, TIME).fill('22:15');
    await save(page);
    assert.deepEqual([await stored(EVENING), await stored(TIME)], [true, '22:15']);
  });

  test('an empty time is refused at its field', async () => {
    await mirror.edit((tree) => setAt(tree, EVENING, true));
    const page = await open();
    await input(page, TIME).fill('');
    await button(bar(page), en.shell.save).click();
    await seen(field(page, TIME).getByText(en.shell.codes.unreadable));
    assert.equal(await stored(TIME), '23:00');
  });

  test('a restart asks once, says that it restarts, and goes on by itself', async () => {
    const page = await open();
    await seen(page.getByText(en.shell.mirror.on));
    await button(page, t.power.mirror.title).click();
    await button(sheet(page), en.shell.cancel).click();
    await gone(sheet(page));
    assert.equal(posts('/system/reboot').length, 0);

    await button(page, t.power.mirror.title).click();
    await button(sheet(page), t.power.mirror.button).click();
    // Behind the sheet it stands at the top of the page, where nobody who has pressed this button looks.
    await seen(sheet(page).getByText(t.power.mirror.running));
    mirror.trouble.isDown = true;
    await seen(page.locator('main').getByText(en.shell.restarting.title));
    assert.equal(posts('/system/reboot').length, 1);
    mirror.trouble.isDown = false;
    state.mirror.startedAt = new Date().toISOString();
    await sheet(page).getByText(t.power.mirror.done).first().waitFor({ timeout: 12_000 });
    await button(sheet(page), en.shell.close).last().click();
    await gone(page.locator('main').getByText(en.shell.restarting.title));
  });

  test('a mirror that takes its answer with it has restarted all the same', async () => {
    const page = await open();
    mirror.trouble.losesAnswers = 1;
    await button(page, t.power.mirror.title).click();
    await button(sheet(page), t.power.mirror.button).click();
    await seen(page.locator('main').getByText(en.shell.restarting.title));
  });

  test('a command that is refused stays a question, with the reason', async () => {
    mirror.answers['POST /system/shutdown'] = () => [400, { code: 'not_here' }];
    const page = await open();
    await button(page, t.power.off.title).click();
    await button(sheet(page), t.power.off.button).click();
    await seen(sheet(page).getByText(t.power.codes.not_here));
    mirror.answers['POST /system/shutdown'] = () => [200, { success: true }];
    await button(sheet(page), t.power.off.button).click();
    await seen(sheet(page).getByText(t.power.off.done));
  });

  test('the picture is back when it asks the mirror again, and not before', async () => {
    state.mirror.lastSeenAt = new Date(Date.now() - 20_000).toISOString();
    const page = await open();
    await button(page, t.power.picture.title).click();
    await button(sheet(page), t.power.picture.button).click();
    await seen(sheet(page).getByText(t.power.picture.running));
    await page.waitForTimeout(5500);
    assert.equal(await sheet(page).getByText(t.power.picture.done).count(), 0);
    state.mirror.lastSeenAt = new Date().toISOString();
    await seen(sheet(page).getByText(t.power.picture.done));
  });

  test('a device that cannot restart has no buttons for it', async () => {
    mirror.answers['GET /system/capabilities'] = () => [200, { canReboot: false, canRestartDisplay: false, timeZone: 'Europe/Berlin' }];
    const page = await open();
    await seen(page.locator('option', { hasText: 'Automatic (Berlin)' }).locator('xpath=..'));
    for (const what of ['picture', 'mirror', 'off']) assert.equal(await button(page, t.power[what].title).count(), 0, what);
  });
});

describe('earlier states', () => {
  const list = (page) => page.getByRole('list', { name: t.earlier.title }).getByRole('listitem');

  test('one goes back and forth, and every state says what it changed', async () => {
    const page = await open();
    await seen(list(page).nth(0).getByText('Weather: place'));
    await seen(list(page).nth(0).getByText(t.earlier.now));
    await seen(list(page).nth(1).getByText('Mia: school'));
    await list(page).nth(1).getByRole('button').click();
    await seen(bar(page).getByText(en.shell.bar.restored));
    assert.equal(await stored('/modules/weather_1/config/location'), 'Delmenhorst, Deutschland');
    await seen(list(page).nth(2).getByText('Mia: school')); // the list has been read again
    await seen(list(page).nth(0).getByText(/^Back to: Today, \d\d:\d\d$/));
    assert.equal(await list(page).nth(0).getByText('Weather: place').count(), 0, 'what going back changed is no change of its own');
    await list(page).nth(1).getByRole('button').click();
    await assert.doesNotReject(async () => {
      for (let tries = 0; tries < 40 && await stored('/modules/weather_1/config/location') !== 'Bremen, Deutschland'; tries += 1) await page.waitForTimeout(100);
      assert.equal(await stored('/modules/weather_1/config/location'), 'Bremen, Deutschland');
    });
  });

  test('all of them are one press away, and what is not saved has to go first', async () => {
    for (const color of ['#EF4444', '#22C55E', '#3B82F6']) await mirror.edit((tree) => setAt(tree, ACCENT, color));
    const page = await open();
    await button(page, t.earlier.all(6)).click();
    assert.equal(await list(page).count(), 6);
    await button(page, t.earlier.fewer).click();
    assert.equal(await list(page).count(), 3);

    await field(page, '/system/timeFormat').getByRole('radio', { name: '12 h' }).click();
    await seen(page.getByText(t.earlier.saveFirst));
    await list(page).nth(1).getByRole('button').click({ force: true });
    assert.equal((await mirror.states()).length, 6);
  });

  test('somebody has saved in between: it is asked before that is lost', async () => {
    const page = await open();
    await seen(list(page).nth(1));
    await mirror.edit((tree) => setAt(tree, '/household/members/member_1/name', 'Jonas Peter'));
    await list(page).nth(1).getByRole('button').click();
    await seen(sheet(page).getByText(en.shell.back.text));
    await seen(sheet(page).getByText('Jonas Peter: name'));
    await button(sheet(page), en.shell.cancel).click();
    assert.equal(await stored('/household/members/member_1/name'), 'Jonas Peter');
  });

  test('what another device has saved while the mirror was away stands in the list', async () => {
    const page = await open();
    await seen(list(page).nth(1));
    const look = () => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    mirror.trouble.isDown = true;
    await look();
    await page.getByText(/^The mirror has not answered since/).waitFor({ timeout: 45_000 });
    await mirror.edit((tree) => setAt(tree, '/household/members/member_1/name', 'Jonas Peter'));
    mirror.trouble.isDown = false;
    await look();
    await seen(list(page).nth(0).getByText('Jonas Peter: name'));
  });
});

// The file that the browser saves. -> { name, content }
const download = async (page, press) => {
  const waiting = page.waitForEvent('download');
  await press();
  const file = await waiting;
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  return { name: file.suggestedFilename(), content: Buffer.concat(chunks).toString() };
};
const upload = async (page, content, name = 'mirrorial.json') => {
  const waiting = page.waitForEvent('filechooser');
  await button(page, t.backup.load).click();
  await (await waiting).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof content === 'string' ? content : JSON.stringify(content)) });
};
const backupOf = async (withKeys) => (await (withKeys ? mirror.ask('POST', '/api/backup/with-keys', { code: CODE }) : mirror.ask('GET', '/api/backup'))).json;
const secretsOf = () => Object.values(mirror.inFile('secrets').secrets).flatMap(({ value, address }) => [value, address]).filter((text) => text.length > 6);

describe('the backup file', () => {
  test('is without keys when nobody asks for more, and brings everything back', async () => {
    const page = await open();
    await button(page, t.backup.download).click();
    const { name, content } = await download(page, () => button(sheet(page), t.backup.download).click());
    await seen(sheet(page).getByText(name));
    assert.match(name, /^mirrorial-\d{4}-\d{2}-\d{2}\.json$/);
    for (const secret of secretsOf()) assert.ok(!content.includes(secret), 'no key and no link is in it');
    await button(sheet(page), en.shell.close).last().click();

    const before = await mirror.tree();
    await mirror.edit((tree) => ['/household/members/member_1/name', ACCENT].reduce((next, path) => setAt(next, path, path === ACCENT ? '#EF4444' : 'Falsch'), tree));
    await page.reload();
    await upload(page, content, name);
    await seen(sheet(page).getByText(name));
    await seen(sheet(page).getByText('Colour for important things'));
    await seen(sheet(page).getByText('Jonas: name'));
    await seen(sheet(page).getByText(t.backup.open.keysStay));
    assert.equal(await stored(ACCENT), '#EF4444', 'a look changes nothing');
    await button(sheet(page), t.backup.open.load).click();
    await seen(sheet(page).getByText(t.backup.open.done));
    assert.deepEqual(await mirror.tree(), before);

    await button(sheet(page), en.shell.close).last().click();
    const states = page.getByRole('list', { name: t.earlier.title }).getByRole('listitem');
    await seen(states.nth(0).getByText('Colour for important things'));
    await states.nth(1).getByRole('button').click();
    await seen(bar(page).getByText(en.shell.bar.restored));
    assert.equal(await stored(ACCENT), '#EF4444', 'loading a file can be undone');
  });

  test('that changes a lot is one short entry in the earlier settings', async () => {
    const file = await backupOf(false);
    await mirror.edit((tree) => tree.household.members.reduce((next, { id }) => setAt(next, `/household/members/${id}/name`, `Falsch ${id}`), setAt(tree, ACCENT, '#EF4444')));
    await mirror.ask('POST', '/api/backup', { file: { ...file, madeAt: '2026-03-01T18:00:00.000Z' }, newest: (await mirror.states())[0].id });
    const page = await open();
    const entry = page.getByRole('list', { name: t.earlier.title }).getByRole('listitem').nth(0);
    await seen(entry.getByText('Backup file loaded (1 March, 19:00)', { exact: true }));
    await seen(entry.getByText('Colour for important things. Jonas: name. Lena: name. And 2 more', { exact: true }));
  });

  test('with keys needs a clear warning and the access token of the mirror, for this very file', async () => {
    const page = await open();
    await button(page, t.backup.download).click();
    await sheet(page).getByRole('radio', { name: t.backup.save.with }).click();
    await seen(sheet(page).getByText(t.backup.save.warning));
    await page.setViewportSize({ width: 844, height: 390 });
    await button(sheet(page), t.backup.download).click();
    assert.equal(posts('/backup/with-keys').length, 0, 'an empty field asks nobody');
    assert.ok(await code(page).evaluate((field) => {
      const { top, bottom } = field.getBoundingClientRect();
      const visible = document.elementFromPoint(window.innerWidth / 2, (top + bottom) / 2);
      return field === document.activeElement && visible === field;
    }), 'but the button leads to it, also on a phone that is held sideways');
    await page.setViewportSize(SIZES.computer);

    await code(page).fill('wrong');
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.wrongToken));
    await code(page).fill(CODE);
    const { name, content } = await download(page, () => page.keyboard.press('Enter'));
    assert.match(name, /-with-keys\.json$/);
    for (const secret of secretsOf()) assert.ok(content.includes(JSON.stringify(secret).slice(1, -1)), 'every key is in it');
    assert.ok(!content.includes(CODE), 'the access token is never in a file');
    await seen(sheet(page).getByText(name));

    // It is not kept: the next file asks again.
    await button(sheet(page), en.shell.close).last().click();
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.documentElement.outerHTML, window.location.href]));
    assert.ok(!kept.includes(CODE));
    await button(page, t.backup.download).click();
    assert.ok(await sheet(page).getByRole('radio', { name: t.backup.save.without }).isChecked());
    await sheet(page).getByRole('radio', { name: t.backup.save.with }).click();
    assert.equal(await code(page).inputValue(), '');
  });

  test('after ten wrong tries the page says 5 minutes, and the right one does not help either', async () => {
    mirror.token = CODE; // so that the page asks with the key of a device
    const page = await open();
    await button(page, t.backup.download).click();
    await sheet(page).getByRole('radio', { name: t.backup.save.with }).click();
    for (let tries = 1; tries <= 10; tries += 1) {
      await code(page).fill(`wrong ${tries}`);
      await page.keyboard.press('Enter');
      await seen(sheet(page).getByText(en.shell.code.wrongToken));
      await page.waitForFunction((count) => document.querySelector('dialog input:not([type=radio])').value.endsWith(count), String(tries));
      for (let waits = 0; waits < 50 && posts('/backup/with-keys').length < tries; waits += 1) await page.waitForTimeout(50);
    }
    await code(page).fill(CODE);
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.tooOften));
    // The normal file needs no code.
    await sheet(page).getByRole('radio', { name: t.backup.save.without }).click();
    assert.match((await download(page, () => button(sheet(page), t.backup.download).click())).name, /\d\.json$/);
  });

  test('with keys brings each key back with its address, and says before what it replaces', async () => {
    const file = await backupOf(true);
    const before = mirror.inFile('secrets').secrets;
    const other = { homeAssistant: { value: 'another-key-1234567', address: 'http://ha-other.example:8123', user: '' }, 'calendar.calendar_source_2': { ...before['calendar.calendar_source_2'], address: 'https://other.example.org/secret-path.ics' } };
    await mirror.ask('DELETE', '/api/secrets/routes.google');
    const page = await open();
    await upload(page, { ...file, secrets: { ...file.secrets, ...other } });
    await seen(sheet(page).getByText(t.backup.open.hasKeys));
    assert.equal(await sheet(page).getByText(t.backup.open.replaces).count(), 0, 'nothing is said before the token is there');
    await page.keyboard.type('wrong'); // the field has the focus
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.wrongToken));
    await code(page).fill(CODE);
    await page.keyboard.press('Enter');

    const row = (words) => sheet(page).getByRole('listitem').filter({ hasText: words });
    await seen(row('the key for Home Assistant').getByText('http://ha-other.example:8123'));
    await seen(row('the key for Home Assistant').getByText(t.backup.open.instead(before.homeAssistant.address)));
    await seen(row('the link of Schule 3b').getByText('other.example.org', { exact: true }));
    await seen(row('the key for Google Routes'));
    await seen(sheet(page).getByText(/The replaced keys do not come back/));
    assert.ok(!(await sheet(page).innerHTML()).includes('secret-path'), 'the link itself is a key');
    assert.deepEqual(mirror.inFile('secrets').secrets.homeAssistant, before.homeAssistant);

    const asked = () => mirror.requests.filter(({ path }) => path === '/state').length;
    const askedBefore = asked();
    await button(sheet(page), t.backup.open.load).click();
    await seen(sheet(page).getByText(t.backup.open.done));
    // Else the page says for half a minute that these keys are missing.
    await page.waitForTimeout(1000);
    assert.ok(asked() > askedBefore, 'how the services are doing is asked for at once');
    const now = mirror.inFile('secrets').secrets;
    assert.deepEqual(now.homeAssistant, other.homeAssistant);
    assert.deepEqual(now['routes.google'], before['routes.google']);
    assert.equal(now['calendar.calendar_source_2'].address, 'https://other.example.org/secret-path.ics');
  });

  test('from another mirror: the page says which calendar would get the link of another one', async () => {
    const file = await backupOf(false);
    file.sections.calendars.sources.find(({ id }) => id === 'calendar_source_2').name = 'Fußball';
    const page = await open();
    await upload(page, file);
    await seen(sheet(page).getByText(t.backup.open.taken));
    await seen(sheet(page).getByText(t.backup.open.takes('Fußball', 'Schule 3b')));
    await areButtonsBack(page);
    await checkRules(page, 'a file from another mirror');
    await button(sheet(page), en.shell.cancel).click();
    // With its own link in the file it is no question.
    const own = await backupOf(true);
    own.sections.calendars.sources.find(({ id }) => id === 'calendar_source_2').name = 'Fußball';
    await upload(page, own);
    await code(page).fill(CODE);
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByRole('button', { name: t.backup.open.load }));
    assert.equal(await sheet(page).getByText(t.backup.open.taken).count(), 0);
  });

  test('that holds what the mirror has already is not loaded', async () => {
    const page = await open();
    await upload(page, await backupOf(false));
    await seen(sheet(page).getByText(t.backup.open.nothing));
    assert.equal(await button(sheet(page), t.backup.open.load).count(), 0);
  });

  test('is looked at again when somebody has saved after the look', async () => {
    const file = await backupOf(false);
    await mirror.edit((tree) => setAt(tree, ACCENT, '#EF4444'));
    const page = await open();
    await upload(page, file);
    await seen(sheet(page).getByText('Colour for important things'));
    await mirror.edit((tree) => setAt(tree, '/household/members/member_1/name', 'Jonas Peter'));
    await button(sheet(page), t.backup.open.load).click();
    await seen(sheet(page).getByText(t.backup.open.changed));
    await seen(sheet(page).getByText(/: name$/));
    assert.equal(await stored('/household/members/member_1/name'), 'Jonas Peter', 'nothing was loaded');
    await button(sheet(page), t.backup.open.load).click();
    await seen(sheet(page).getByText(t.backup.open.done));
    assert.equal(await stored('/household/members/member_1/name'), 'Jonas');
  });

  test('whose answer got lost is not loaded twice', async () => {
    const file = await backupOf(false);
    await mirror.edit((tree) => setAt(tree, ACCENT, '#EF4444'));
    const page = await open();
    await upload(page, file);
    await seen(sheet(page).getByText('Colour for important things'));
    mirror.trouble.losesAnswers = 1;
    await button(sheet(page), t.backup.open.load).click();
    // Chrome asks again by itself, WebKit does not.
    const [done, silent] = [t.backup.open.done, en.shell.problems.silent].map((words) => sheet(page).getByText(words));
    await seen(done.or(silent));
    if (await silent.count()) await button(sheet(page), t.backup.open.load).click();
    await seen(done);
    assert.equal((await mirror.states()).length, 5);
    assert.equal(await stored(ACCENT), file.sections.mirror.theme.accentColor);
  });

  test('that is none, is damaged, too large or too new is refused with the reason, and nothing changes', async () => {
    const file = await backupOf(false);
    const { people, ...others } = file.sections;
    const before = await mirror.tree();
    const page = await open();
    for (const [content, reason] of [
      ['this is no file', 'not_a_backup'], ['null', 'not_a_backup'], [{ hello: 'you' }, 'not_a_backup'], [{ ...file, version: 99 }, 'newer_version'],
      [{ ...file, sections: others }, 'damaged'], [`"${'x'.repeat(2 * 1024 * 1024)}"`, 'too_large'],
    ]) {
      await upload(page, content);
      await seen(sheet(page).getByText(t.backup.codes[reason]));
      await button(sheet(page), en.shell.close).last().click();
      await gone(sheet(page));
    }
    assert.deepEqual(await mirror.tree(), before);
  });

  test('waits while something is not saved', async () => {
    const page = await open();
    await field(page, '/system/timeFormat').getByRole('radio', { name: '12 h' }).click();
    await seen(page.getByText(t.backup.saveFirst));
    assert.equal(await button(page, t.backup.load).getAttribute('aria-disabled'), 'true');
  });
});

describe('a phone or tablet', () => {
  const picture = (page) => sheet(page).getByRole('img', { name: t.phone.code });
  const code = (page) => sheet(page).getByLabel(en.shell.code.token, { exact: true });
  // What somebody can find who holds the device: what it keeps, what stands in the page and in its fields, and the address.
  const everythingOn = (page) => page.evaluate(() => JSON.stringify([
    { ...localStorage }, { ...sessionStorage }, document.documentElement.outerHTML, [...document.querySelectorAll('input')].map(({ value }) => value), window.location.href,
  ]));
  const openSheet = async (options) => {
    mirror.token = CODE;
    const page = await openByName(browser, mirror, `#access=${keyOf(CODE)}`, options);
    const words = TEXTS[options?.locale === 'de-DE' ? 'de' : 'en'];
    await seen(page.getByRole('heading', { level: 1, name: words.home.title }));
    await page.goto(`${HOST}/#/system`);
    await button(page, words.system.phone.button).click();
    await seen(sheet(page));
    return page;
  };

  test('scans a code and is in, but only after somebody has entered the access token', async () => {
    const page = await openSheet();
    assert.equal(await sheet(page).getByRole('img').count(), 0);
    assert.equal(await sheet(page).getByText(t.phone.byHand).count(), 0);
    assert.ok(!(await everythingOn(page)).includes(CODE), 'the device does not know it');
    await page.keyboard.type(keyOf(CODE)); // the field has the focus. What the device keeps is not enough
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.wrongToken));
    assert.equal(await sheet(page).getByRole('img').count(), 0);

    await code(page).fill(CODE);
    await page.keyboard.press('Enter');
    const squares = await picture(page).evaluate((image) => {
      const size = Number(image.getAttribute('viewBox').split(' ')[2]);
      const dark = new Set(image.querySelector('path').getAttribute('d').match(/M\d+ \d+/g));
      return Array.from({ length: size - 8 }, (_, y) => Array.from({ length: size - 8 }, (__, x) => dark.has(`M${x + 4} ${y + 4}`)));
    });
    const address = `${HOST}/#access=${keyOf(CODE)}`;
    assert.deepEqual(squares, qrOf(address), 'the picture has the key of a device and not the access token');

    const phone = await openByName(browser, mirror, address.slice(HOST.length + 1), { viewport: SIZES.phone });
    await seen(phone.getByRole('heading', { level: 1, name: en.home.title }));
    assert.equal(phone.url(), `${HOST}/#/home`);
    await phone.waitForFunction(() => localStorage.length === 1 && localStorage.getItem('mirrorial.deviceKey'));
    assert.ok(!(await everythingOn(phone)).includes(CODE));
    await phone.reload();
    await seen(phone.getByRole('heading', { level: 1, name: en.home.title }));
    await areButtonsBack(page);
    await checkRules(page, 'the code');
    // Held sideways a phone has little room, and half a code opens nothing.
    await page.setViewportSize({ width: 844, height: 390 });
    await picture(page).scrollIntoViewIfNeeded();
    assert.ok(await picture(page).evaluate((image) => {
      const [{ top, bottom }, room] = [image, image.parentElement].map((element) => element.getBoundingClientRect());
      return top >= room.top - 1 && bottom <= room.bottom + 1 && bottom <= image.nextElementSibling.getBoundingClientRect().top;
    }));
  });

  test('can also type the address, which can be copied, and the access token is nowhere', async () => {
    const page = await openSheet();
    await code(page).fill(` ${CODE} `);
    await button(sheet(page), t.phone.button).click();
    await sheet(page).getByText(t.phone.byHand).click();
    assert.equal(await sheet(page).getByLabel(t.phone.address, { exact: true }).inputValue(), HOST);
    await seen(sheet(page).getByText(t.phone.asksToken));
    assert.ok(!(await everythingOn(page)).includes(CODE));
    await button(sheet(page), t.phone.copyIt(t.phone.address)).click();
    await seen(button(sheet(page), t.phone.copied));
    await areButtonsBack(page);
    await checkRules(page, 'typing instead');
  });

  test('leaves nothing behind: when the sheet is closed the code is gone, and the next one asks again', async () => {
    const page = await openSheet();
    for (const close of [() => button(sheet(page), en.shell.close).last().click(), () => page.keyboard.press('Escape')]) {
      await code(page).fill(CODE);
      await page.keyboard.press('Enter');
      await seen(picture(page));
      await close();
      await gone(sheet(page));
      assert.ok(!(await everythingOn(page)).includes(CODE));
      await button(page, t.phone.button).click();
      assert.equal(await code(page).inputValue(), '');
      assert.equal(await sheet(page).getByRole('img').count(), 0);
    }
  });

  test('an empty field asks nobody, and the tries are the ones of the backup file', async () => {
    const page = await openSheet();
    const posts = () => mirror.requests.filter(({ method }) => method === 'POST');
    await button(sheet(page), t.phone.button).click();
    assert.ok(await code(page).evaluate((input) => input === document.activeElement));
    assert.deepEqual(posts(), []);
    for (let tries = 1; tries <= 9; tries += 1) assert.equal((await mirror.request('POST', '/api/backup/with-keys', { token: keyOf(CODE), body: { code: `wrong ${tries}` } })).status, 403);
    await code(page).fill('wrong 10');
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.wrongToken));
    await code(page).fill(CODE);
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.code.tooOften));
    assert.equal(await sheet(page).getByRole('img').count(), 0);
    assert.deepEqual(posts().map(({ path, body }) => [path, body]), [['/security/device-key', { code: 'wrong 10' }], ['/security/device-key', { code: CODE }]]);
  });

  test('without an answer there is no code, and what was typed is still there', async () => {
    const page = await openSheet();
    mirror.answers['POST /security/device-key'] = () => [500, { error: 'no', code: 'failed' }];
    await code(page).fill(CODE);
    await page.keyboard.press('Enter');
    await seen(sheet(page).getByText(en.shell.problems.broken));
    assert.equal(await sheet(page).getByRole('img').count(), 0);
    delete mirror.answers['POST /security/device-key'];
    await page.keyboard.press('Enter');
    await seen(picture(page));
  });

  test('gets no code from the mirror itself, but the way to the access token', async () => {
    const page = await open();
    await button(page, t.phone.button).click();
    await seen(sheet(page).getByText('cat ~/.config/mirrorial/access-token'));
    assert.equal(await sheet(page).getByRole('img').count(), 0);
    assert.equal(await sheet(page).getByRole('textbox').count(), 0);
  });

  test('before and after the token the sheet keeps the rules in every size', async () => {
    for (const [viewport, locale] of [[SIZES.computer, 'en-GB'], [SIZES.phone, 'de-DE'], [{ width: 320, height: 640 }, 'de-DE'], [{ width: 820, height: 1180 }, 'en-GB'], [{ width: 844, height: 390 }, 'de-DE']]) {
      const words = TEXTS[locale.slice(0, 2)].system;
      const page = await openSheet({ viewport, locale });
      const where = `${viewport.width} px, ${locale}`;
      await checkRules(page, `the question for the token, ${where}`);
      await checkWidth(page, `the question for the token, ${where}`);
      await sheet(page).getByLabel(TEXTS[locale.slice(0, 2)].shell.code.token, { exact: true }).fill(CODE);
      await page.keyboard.press('Enter');
      await seen(sheet(page).getByRole('img', { name: words.phone.code }));
      await sheet(page).getByText(words.phone.byHand).click();
      await areButtonsBack(page);
      await checkRules(page, `the code, ${where}`);
      await checkWidth(page, `the code, ${where}`);
      await page.context().close();
    }
  });
});

describe('old copies', () => {
  const DAMAGED = 'secrets.json.damaged-2026-03-17T18-20-00';
  const makeCopies = () => {
    const folder = mirror.dataFile('before-admin');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'config.json'), '{}');
    writeFileSync(mirror.dataFile(DAMAGED), 'broken');
    return { folder, damaged: mirror.dataFile(DAMAGED) };
  };

  test('are not there when there are none', async () => {
    const page = await open();
    const { version } = JSON.parse(readFileSync(new URL('../../../backend/package.json', import.meta.url), 'utf8'));
    await seen(page.getByText(t.updates.version(version), { exact: true }));
    if (!(await mirror.ask('GET', '/api/settings/old-copies')).json.oldCopies.length) assert.equal(await page.getByRole('heading', { name: t.copies.title }).count(), 0);
  });

  test('one is deleted for good after the page has said what goes with it', async () => {
    const { folder, damaged } = makeCopies();
    const page = await open({ address: 'system/copies' });
    await seen(page.getByRole('heading', { name: t.copies.title }));
    assert.equal(await page.evaluate(() => document.activeElement.textContent), t.copies.title, 'a link to it leads there');
    await page.getByRole('button', { name: new RegExp(`^${t.copies.delete}: ${t.copies.kinds.before}`) }).click();
    await seen(sheet(page).getByText(t.copies.why.before));
    await button(sheet(page), en.shell.cancel).click();
    assert.ok(existsSync(folder));

    await page.getByRole('button', { name: new RegExp(`^${t.copies.delete}: ${t.copies.damaged.secrets}`) }).click();
    await seen(sheet(page).getByText(t.copies.why.damaged));
    await button(sheet(page), t.copies.delete).click();
    await gone(sheet(page));
    await gone(page.getByText(t.copies.damaged.secrets));
    assert.ok(!existsSync(damaged));
    assert.ok(existsSync(folder), 'the other one stays');
    await page.waitForFunction((title) => document.activeElement.textContent === title, t.copies.title);
    await page.getByRole('button', { name: new RegExp(`^${t.copies.delete}:`) }).click();
    await button(sheet(page), t.copies.delete).click();
    await gone(page.getByRole('heading', { name: t.copies.title }));
    await page.waitForFunction((title) => document.activeElement.textContent === title, t.title);
  });
});

test('an old copy that another device has just deleted is simply gone', async () => {
  const file = `${mirror.dataFile('secrets.json')}.damaged-2026-03-17T18-20-00`;
  writeFileSync(file, 'broken');
  const page = await open({ address: 'system/copies' });
  await page.getByRole('button', { name: new RegExp(`^${t.copies.delete}:`) }).click();
  rmSync(file);
  await button(sheet(page), t.copies.delete).click();
  await gone(page.getByRole('heading', { name: t.copies.title }));
  assert.equal(await sheet(page).count(), 0);
});

test('files that a power cut has damaged together each say what was in them', async () => {
  for (const file of [join(mirror.dir, 'config.json'), ...['household.json', 'calendar-sources.json', 'secrets.json'].map(mirror.dataFile)]) writeFileSync(`${file}.damaged-2026-03-17T18-20-00`, 'broken');
  const page = await open({ address: 'system/copies' });
  for (const words of Object.values(t.copies.damaged)) await seen(page.getByRole('listitem').filter({ hasText: words }));
});

test('the page says when mirror, picture and page do not fit together', async () => {
  state.versions = { name: '2.0', backend: 'aaaaaaa', admin: 'aaaaaaa', display: 'bbbbbbb' };
  const page = await open();
  await seen(page.getByText(t.updates.apart));
});

test('without an answer about the device everything else still works', async () => {
  for (const path of ['GET /system/capabilities', 'GET /settings/old-copies', 'GET /state']) mirror.answers[path] = () => [404, { error: 'no' }];
  const page = await open();
  await input(page, '/system/rotation').selectOption({ label: t.choices.rotation[0] });
  await save(page);
  assert.equal(await stored('/system/rotation'), 0);
});

describe('the rules', () => {
  // [what, how it is opened], `press` is 'click' with a mouse and 'tap' with a finger
  const SHEETS = [
    ['the restart', (page, words, press) => button(page, words.system.power.mirror.title)[press]()],
    ['the file with keys', async (page, words, press) => {
      await button(page, words.system.backup.download)[press]();
      await sheet(page).getByRole('radio', { name: words.system.backup.save.with })[press]();
      await seen(sheet(page).getByText(words.system.backup.save.warning));
    }],
    ['the way to the token', (page, words, press) => button(page, words.system.phone.button)[press]()],
    ['a copy', (page, words, press) => page.getByRole('button', { name: new RegExp(`^${words.system.copies.delete}:`) }).first()[press]()],
  ];
  const withAll = async () => {
    mkdirSync(mirror.dataFile('before-admin'), { recursive: true });
    await mirror.edit((tree) => setAt(tree, '/system/power/autoShutdownEnabled', true));
  };

  for (const [size, language] of [['computer', 'en'], ['computer', 'de'], ['phone', 'en'], ['phone', 'de'], [{ width: 820, height: 1180 }, 'de']]) {
    test(`${size.width ?? size}, ${language}`, async () => {
      await withAll();
      const words = TEXTS[language];
      const page = await open({ size, language, hasTouch: size !== 'computer' });
      await seen(page.getByRole('heading', { name: words.system.copies.title }));
      await checkTitle(page, 'System', { title: words.system.title, language });
      await checkRules(page, `System, ${language}`);
      await checkFocus(page, `System, ${language}`);
      for (const [what, openIt] of SHEETS) {
        await openIt(page, words, size === 'computer' ? 'click' : 'tap');
        await seen(sheet(page));
        await checkRules(page, `${what}, ${language}`);
        await page.keyboard.press('Escape');
        await gone(sheet(page));
      }
    });
  }

  test('with the keyboard alone: a file with keys, and the focus comes back to where it was', async () => {
    const page = await open();
    await page.answered();
    await button(page, t.backup.download).focus();
    await page.keyboard.press('Enter');
    await seen(sheet(page));
    await page.keyboard.press('ArrowDown');
    await seen(sheet(page).getByText(t.backup.save.warning));
    await page.keyboard.press('Tab');
    await page.keyboard.type(CODE);
    const { name } = await download(page, () => page.keyboard.press('Enter'));
    assert.match(name, /-with-keys\.json$/);
    await seen(sheet(page).getByText(t.backup.save.done));
    await page.keyboard.press('Escape');
    await gone(sheet(page));
    assert.equal(await page.evaluate(() => document.activeElement.textContent), t.backup.download);
  });

  test('nothing is cut at any width, also with large text', async () => {
    await withAll();
    for (const [width, scale] of [[320, 100], [390, 100], [768, 100], [820, 100], [1024, 100], [1280, 100], [390, 200], [768, 200], [820, 200], [1280, 200], [1440, 200]]) {
      const page = await open({ size: { width, height: 900 }, language: 'de' });
      const words = TEXTS.de;
      await seen(page.getByRole('heading', { name: words.system.copies.title }));
      await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
      await checkWidth(page, `System, ${width} px, ${scale} %`);
      await SHEETS[1][1](page, words, 'click');
      await checkWidth(page, `the file with keys, ${width} px, ${scale} %`);
      await page.context().close();
    }
  });

  test('nothing moves for somebody who does not want it', async () => {
    const page = await open({ reducedMotion: 'reduce' });
    await seen(page.getByRole('heading', { name: t.power.title }));
    await checkCalm(page, 'System');
  });
});
