import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { mock } from 'node:test';
import { setAt } from '../src/settings/paths.js';
import { TEXTS } from '../src/texts/index.js';
import { contract } from '../test/helpers/contract.js';
import { partOf, refusal, startMirror } from '../test/helpers/mirror.js';
import { buildSite, openBrowser, openPage } from '../test/helpers/site.js';
import { NEWS, playUpdates } from '../test/helpers/updates.js';
import { addGoogle, addHouse } from '../test/modules/house.js';

// Takes a picture of every page of the settings, in both languages and at three sizes, with the live picture in it, the backend
// itself and the invented family of the contract. For somebody who wants to see all pages beside each other, and for the README.
//
//   npm run build && ../scripts/build_preview.sh        the live picture. Without it boxes stand in its place
//   npm run pictures -- <folder>                        all of them, into <folder>/de and <folder>/en
//   npm run pictures -- <folder> mirror brief-why       only what has one of these words in its name
//   LANGUAGES=de SIZES=390,820 npm run pictures -- ...  only these
//
// Every service is an invented one, and the clock stands at the morning for which that family has its calendar.

const [, , folder, ...wanted] = process.argv;
if (!folder) throw new Error('Say where the pictures go: npm run pictures -- <folder>');
const only = (name, all) => process.env[name]?.split(',') ?? all;
const LANGUAGES = only('LANGUAGES', ['de', 'en']);
const SIZES = Object.entries({ 1440: [1440, 900], 820: [820, 1180], 390: [390, 844] }).filter(([name]) => only('SIZES', ['1440', '820', '390']).includes(name));

const require = createRequire(import.meta.url);
const { row } = require('../../backend/test/helpers/board.js');
const { account, startGoogle } = require('../../backend/test/helpers/fakeGoogle.js');
const NOW = '2026-03-18T07:02:00+01:00';
mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) });
// The date in the head of an answer goes by the real clock, and the page believes it more than its own.
Object.defineProperty(ServerResponse.prototype, 'sendDate', { get: () => false, set: () => {} });
const DAY = 24 * 3600_000;
const ago = (time) => new Date(Date.now() - time).toISOString();
const FAMILY = 'familie-lindenweg@group.calendar.google.com';

// ---- The mirror ----

const entry = (id, title, start, end, more = {}) => ({
  id, status: 'confirmed', title, description: '', location: '', start, end, isAllDay: false, htmlLink: '', calendarId: FAMILY, sourceId: 'google', calendarSummary: 'Familie',
  calendarColor: '#A78BFA', calendarTextColor: '', isRecurring: false, recurringEventId: '', attendees: [], declined: false, ...more,
});
const swimming = (day) => entry(`schwimmen_${day}`, 'Schwimmen', `2026-03-${day}T15:00:00+01:00`, `2026-03-${day}T16:00:00+01:00`, {
  isRecurring: true, recurringEventId: 'schwimmen', calendarId: 'calendar_source_2', sourceId: 'calendar_source_2', calendarSummary: 'Schule 3b', calendarColor: '#F59E0B',
});
const weather = ({ latitude }) => {
  const [warmth, codes] = latitude > 53.5 ? [3, [3, 3, 61, 3]] : [6, [2, 80, 3, 0]];
  const midnight = Date.parse('2026-03-18T00:00:00+01:00') / 1000;
  return {
    utc_offset_seconds: 3600,
    current: { temperature_2m: warmth, apparent_temperature: warmth - 3, weather_code: codes[0] },
    hourly: {
      time: Array.from({ length: 48 }, (_, hour) => midnight + hour * 3600),
      temperature_2m: Array.from({ length: 48 }, (_, hour) => warmth + Math.round(5 * Math.sin(((hour % 24) - 7) / 4))),
      // A shower in the late morning.
      weather_code: Array.from({ length: 48 }, (_, hour) => ({ 10: 80, 11: 63, 12: 80 }[hour] ?? codes[0])),
      precipitation_probability: Array.from({ length: 48 }, (_, hour) => ({ 11: 60, 12: 85, 13: 55 }[hour] ?? 10)),
      is_day: Array.from({ length: 48 }, (_, hour) => (hour % 24 > 6 && hour % 24 < 19 ? 1 : 0)),
    },
    daily: { time: codes.map((code, day) => midnight + day * 24 * 3600), weather_code: codes, temperature_2m_max: codes.map((code, day) => warmth + 4 + day), temperature_2m_min: codes.map((code, day) => warmth - 2 + day) },
  };
};

// The dates of bins that somebody has entered by hand, with one that moves because of Good Friday.
const BINS = [
  ['Restmüll', '2026-03-19', 2], ['Papier', '2026-03-19', 4], ['Biotonne', '2026-03-20', 1, [{ from: '2026-04-03', to: '2026-04-04' }]], ['Gelber Sack', '2026-03-25', 2], ['Weihnachtsbaum', '2026-04-11', 0],
].map(([name, first, everyWeeks, moved = []], index) => ({ id: `bin_${index + 1}`, name, color: '', first, everyWeeks, moved }));
const addBins = (mirror) => mirror.edit((tree) => setAt(tree, '/household/bins', BINS));

// A tram stop near the home. One tram is late, and one bus does not come.
const leaving = (minutes, line, to, more) => row({ at: new Date(Date.now() + minutes * 60_000).toISOString(), line, to, ...more });
const addDepartures = async (mirror) => {
  const { 'api.transitous.org': others } = mirror.services;
  mirror.services['api.transitous.org'] = (params, body) => (params?.center ? { stopTimes: [
    leaving(3, '6', 'Flughafen', { turn: 1, late: 0 }), leaving(7, '24', 'Neue Vahr-Nord', { mode: 'BUS', isCancelled: true }), leaving(6, '6', 'Universität', { late: 4 }), leaving(14, '24', 'Rablinghausen', { mode: 'BUS', turn: 1 }),
    leaving(15, '6', 'Flughafen', { turn: 1, late: 0 }), leaving(17, '6', 'Riensberg', { late: 1 }), leaving(27, '24', 'Neue Vahr-Nord', { mode: 'BUS' }), leaving(28, '6', 'Universität'), leaving(71, 'N7', 'Osterholz', { mode: 'BUS' }),
  ] } : others(params, body));
  // In the place of the routes.
  await mirror.edit((tree) => setMany(tree, {
    '/modules/bus_1': { type: 'departures', config: { stop: { name: 'Am Stern', town: 'Bremen', lat: 53.0897, lon: 8.8372 }, walkMinutes: 5, lines: [{ id: '6', to: [] }, { id: '24', to: ['Neue Vahr-Nord'] }] } },
    '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'bus_1' } : place)),
  }));
};

// Two notes for the family, in the place of the routes.
const addNotes = async (mirror) => {
  await mirror.edit((tree) => setMany(tree, {
    '/festive/animations': true,
    '/modules/notes_1': partOf('notes', {}),
    '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'notes_1' } : place)),
  }));
  for (const [from, text, lasts] of [['member_4', 'Training is over at six, can someone pick me up?', 'today'], ['member_2', 'Home in 20 minutes ♥', 'two_hours']]) await mirror.ask('POST', '/api/notes', { text, from, lasts });
};
const writeNote = async (page, { home: { write: t } }) => {
  const card = page.getByRole('region', { name: t.title, exact: true });
  await card.getByRole('textbox').fill(t.example);
  await card.getByRole('radio', { name: 'Mia', exact: true }).click();
};

// A house in which two windows and the terrace door are still open. The one in the attic is new, and nobody has ticked it yet.
const addHouseCheck = async (mirror) => {
  const inHouse = (id, name, state, deviceClass) => ({ entity_id: id, state, attributes: { friendly_name: name, device_class: deviceClass } });
  const lamps = ['Flur', 'Küche', 'Bad', 'Wohnzimmer', 'Keller'].map((room, at) => inHouse(`light.lamp_${at + 1}`, `Licht ${room}`, room === 'Keller' ? 'on' : 'off'));
  const windows = [['Bad', 'on'], ['Küche', 'off'], ['Mia', 'on'], ['Ben', 'off'], ['Schlafzimmer', 'off'], ['Dachboden', 'off']].map(([room, state], at) => inHouse(room === 'Küche' ? 'binary_sensor.fenster_kueche' : `binary_sensor.window_${at + 1}`, `Fenster ${room}`, state, 'window'));
  mirror.house.things = [
    ...mirror.house.things.filter(({ entity_id: id }) => id.startsWith('sensor.') || id === 'light.flur_eg'), ...lamps, ...windows, inHouse('binary_sensor.terrace', 'Terrassentür', 'on', 'door'), inHouse('lock.front', 'Haustür', 'locked'),
    inHouse('cover.garage', 'Garage', 'closed', 'garage'), inHouse('switch.stove', 'Herd', 'off'), inHouse('binary_sensor.water', 'Waschküche', 'off', 'moisture'), inHouse('binary_sensor.smoke', 'Rauchmelder Flur', 'off', 'smoke'),
  ];
  const chosen = [...windows.slice(0, 5), ...['binary_sensor.terrace', 'lock.front', 'cover.garage', 'binary_sensor.water', 'binary_sensor.smoke', 'switch.stove'].map((id) => ({ entity_id: id })), ...lamps];
  // In the place of the routes.
  await mirror.edit((tree) => setMany(tree, {
    '/modules/house_1': { type: 'house_check', config: { things: chosen.map(({ entity_id: entityId }) => ({ entityId, name: '' })) } },
    '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'house_1' } : place)),
  }));
};

// A day on which everything works, and on which the family has something to do.
const makeMirror = async (site, language, change) => {
  const mirror = await startMirror({ folder: site.folder });
  const house = addHouse(mirror);
  const google = addGoogle(mirror);
  mirror.services['api.open-meteo.com'] = weather;
  const { mirror: device, connections, versions } = contract('state');
  const state = { mirror: { ...device, lastSeenAt: ago(20_000) }, connections: connections.map((one) => (one.state === 'problem' ? { ...one, state: 'works', code: null } : one)), versions: { ...versions, admin: versions.backend, display: versions.backend } };
  mirror.answers['GET /state'] = () => [200, state];
  mirror.answers['GET /system/capabilities'] = () => [200, { canReboot: true, canRestartDisplay: true, timeZone: 'Europe/Berlin' }];

  const file = mirror.dataFile('accounts/google-account.json');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(account()));
  const cache = JSON.parse(readFileSync(mirror.dataFile('cache/calendar-events.json'), 'utf8'));
  cache.sources.filter(({ status }) => status !== 'disabled').forEach((source) => Object.assign(source, { status: 'ready', error: '', code: undefined, reconnectRequired: false, stale: false, lastSuccessAt: ago(7 * 60_000) }));
  cache.events.find(({ id }) => id === 'g1kinderarzt').title = 'Kinderarzt U8 Ben';
  cache.events.push(
    swimming(18), swimming(25),
    entry('ablesen', 'Heizung ablesen', '2026-03-19T11:00:00+01:00', '2026-03-19T12:00:00+01:00'),
    entry('pizza', 'Pizza-Abend', '2026-03-20T18:30:00+01:00', '2026-03-20T20:00:00+01:00'),
    entry('spiel', 'Heimspiel', '2026-03-21T14:00:00+01:00', '2026-03-21T16:00:00+01:00', { calendarId: 'calendar_source_5:ba083477', sourceId: 'calendar_source_5', calendarSummary: 'Training Bambini', calendarColor: '#34D399' }),
    entry('reise', 'Jonas Dienstreise', '2026-03-23', '2026-03-26', { isAllDay: true }),
  );
  writeFileSync(mirror.dataFile('cache/calendar-events.json'), JSON.stringify(cache));

  await mirror.edit((tree) => {
    const next = structuredClone(tree);
    next.system.displayLocale = language;
    next.services.context.suppressRoutineRecurringEvents = false;
    next.services.context.signals.nextEvent = true;
    next.household.members.find(({ id }) => id === 'member_4').nickname = '';
    return next;
  });
  await mirror.ask('POST', '/api/brief/rules', { rule: { id: 'arzt', match: { scope: 'entry', id: 'g1kinderarzt', title: 'Kinderarzt U8 Ben', start: '2026-03-18T08:10:00+01:00' }, bring: 'Gelbes Heft' } });
  Object.assign(mirror, { state, house, google });
  await change?.(mirror);
  return mirror;
};

// ---- What can be seen ----

const button = (where, name) => where.getByRole('button', { name, exact: true });
const sheet = (page) => page.getByRole('dialog');
const field = (page, path) => page.locator(`[data-setting="${path}"]`);
const bar = (page, t) => page.getByRole('region', { name: t.shell.bar.label });
const openRow = (page, name) => page.locator('h3 > button[aria-expanded=false]').filter({ hasText: name }).first().click();
const unfold = (page, name) => page.locator('details:not([open]) > summary').filter({ hasText: name }).first().click();
const save = async (page, t) => {
  await button(bar(page, t), t.shell.save).click();
  await bar(page, t).getByText(t.shell.bar.saved, { exact: true }).waitFor();
};
const middle = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};
const inMenu = async (page, t, name) => {
  await button(page, t.mirror.menu).click();
  await page.getByRole('button', { name: new RegExp(name) }).click();
};
const setMany = (tree, changes) => Object.entries(changes).reduce((next, [path, value]) => setAt(next, path, value), tree);
const chooseKeys = async (page, t) => {
  await button(page, t.system.backup.download).click();
  await sheet(page).getByRole('radio', { name: t.system.backup.save.with }).click();
};
const YESTERDAY = new Date('2026-03-17T18:20:00+01:00');
const damage = ({ dataFile }, name) => {
  const file = dataFile(`${name}.json.damaged-2026-03-17T18-20-00`);
  writeFileSync(file, 'broken');
  utimesSync(file, YESTERDAY, YESTERDAY);
};
const makeCopies = async (mirror) => {
  const before = mirror.dataFile('before-admin');
  mkdirSync(before, { recursive: true });
  writeFileSync(join(before, 'config.json'), '{}');
  utimesSync(join(before, 'config.json'), YESTERDAY, YESTERDAY);
  utimesSync(before, YESTERDAY, YESTERDAY);
  damage(mirror, 'secrets');
};

const withTimes = (mirror) => mirror.edit((tree) => setMany(tree, { '/scenes/enabled': true, '/system/power/autoShutdownEnabled': true }));
const atNight = (page, { mirror: { times: t } }) => page.getByRole('button', { name: new RegExp(`^${t.names.night}`) }).click();

// ---- An update ----

const withUpdate = (change) => (mirror) => {
  mirror.updates = playUpdates(mirror, { offer: '2.4.0' });
  Object.assign(mirror.updates.answer.offer, { releasedAt: NOW });
  change?.(mirror.updates);
};
const jobIn = (phase, more) => ({ kind: 'update', from: '2.3.0', to: '2.4.0', phase, share: null, startedAt: ago(5 * 60_000), endedAt: null, code: null, ...more });
const isUnderWay = (phase, more) => withUpdate(({ answer }) => { answer.job = jobIn(phase, more); });
const askToInstall = (page, { system: { updates: t } }) => button(page, t.installIt('2.4.0')).click();
const startUpdate = (phase, more) => async (page, texts, mirror) => {
  const { system: { updates: t } } = texts;
  await askToInstall(page, texts);
  await button(sheet(page), t.sheet.update.button).click();
  await sheet(page).locator('[aria-current=step]').waitFor();
  mirror.updates.goes(phase, more);
  await sheet(page).locator('[aria-current=step]').filter({ hasText: more ? t.share(more.share * 100) : t.steps[phase] }).waitFor();
};
const paragraph = (title, text) => ({ title, text });
const MUCH = {
  de: [
    paragraph('Tonnen.', 'Ein neues Tile zeigt, welche Tonne wann abgeholt wird. Die Termine kommen aus einem Kalender-Link der Müllabfuhr, oder du trägst sie unter **Menschen und Kalender** selbst ein: die Tonne, einen Tag und alle wie viele Wochen. Am Abend vorher erinnert der Tagesüberblick daran.'),
    paragraph('Die nächsten Stunden.', 'Ein neues Tile zeigt Wetter und Kalender auf einer Zeitleiste. Sie beginnt mit dieser Stunde, und darunter geht jeder Termin von seinem Anfang bis zu seinem Ende.'),
    paragraph('Abfahrten.', 'Ein neues Tile zeigt, wann Bus, Bahn und Zug an deiner Haltestelle abfahren, mit Verspätungen und Ausfällen, wo sie bekannt sind. Sag, wie weit der Weg ist, dann sticht die erste hervor, die du noch schaffst.'),
    paragraph('Hauscheck.', 'Ein neues Tile sagt, was noch offen, nicht abgeschlossen oder an ist, bevor ihr geht.'),
  ],
  en: [
    paragraph('Bins.', 'A new tile shows which bin is collected when. The dates come from a calendar link of the waste company, or you enter them by hand under **People and calendars**: the bin, one day and every how many weeks. The daily brief reminds you the evening before.'),
    paragraph('Hours ahead.', 'A new tile puts the weather and the calendar on one time line. It begins with this hour, and below it each event goes from its start to its end.'),
    paragraph('Departures.', 'A new tile shows when the next buses, trams and trains leave from your stop, with delays and cancellations where they are known. Say how long the walk is, and the first one that you can still reach stands out.'),
    paragraph('House check.', 'A new tile says what is still open, unlocked or on before you leave.'),
  ],
};

// Each view by its name:
//   at      the address
//   mirror  what is different in this house, it gets one of its own then
//   does    what somebody does before the picture: (page, texts, mirror)
//   isScreen  as much as the window shows, for a sheet and for what lies over the page. The others are as high as the page
//   from    the address under which the page is opened, for a page that is not opened on the mirror itself
const VIEWS = {
  home: { at: 'home' },
  'home-notes': { at: 'home', mirror: addNotes },
  'home-write': { at: 'home', mirror: addNotes, does: writeNote },
  'home-write-no-place': { at: 'home', mirror: () => {}, does: writeNote },
  'home-first-steps': {
    at: 'home',
    mirror: async (mirror) => {
      mirror.answers['GET /calendars'] = () => [200, { calendars: [], sources: [], lastSyncedAt: null }];
      await mirror.edit((tree) => setMany(tree, {
        '/household/members': [], '/household/calendarRoles': {}, '/sources': [], '/services/google/selectedCalendarIds': [], '/household/home/address': '',
        '/modules/weather_1/config/location': 'Berlin', '/modules/weather_1/config/displayName': '', '/modules/weather_1/config/lat': 52.52, '/modules/weather_1/config/lon': 13.41,
      }));
    },
  },
  'home-much-to-do': {
    at: 'home',
    mirror: async (mirror) => {
      Object.assign(mirror.state.connections.find(({ id }) => id === 'ai'), { state: 'problem', code: 'auth' });
      Object.assign(mirror.state.connections.find(({ id }) => id === 'brightSky'), { state: 'problem', code: 'network' });
      const { json } = await mirror.ask('GET', '/api/calendars');
      Object.assign(json.sources.find(({ id }) => id === 'google'), { status: 'error', code: 'signed_out', reconnectRequired: true, lastSuccessAt: ago(DAY) });
      mirror.answers['GET /calendars'] = () => [200, json];
      await mirror.ask('DELETE', '/api/secrets/routes.google');
      damage(mirror, 'household');
    },
  },
  'home-no-answer': {
    at: 'home',
    mirror: () => {},
    does: async (page, _t, mirror) => {
      mirror.trouble.isDown = true;
      await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await page.locator('.grayscale').waitFor({ timeout: 120_000 }); // it asks twice before it says so
    },
  },
  login: { at: 'home', isLocked: true, isScreen: true },

  mirror: { at: 'mirror' },
  'mirror-chosen': { at: 'mirror/weather_1' },
  'mirror-moving': {
    at: 'mirror/weather_1',
    isScreen: true,
    does: async (page) => {
      const [from, to] = [await middle(page.locator('[data-part=ha_1]')), await middle(page.locator('[data-part=weather_1]'))];
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(to[0] - 12, to[1] + 18, { steps: 8 });
    },
  },
  'mirror-size': { at: 'mirror/weather_1', does: async (page, { mirror: t }) => { await button(page, t.tools.size).click(); await button(page, t.sizes.large).click(); } },
  'mirror-more': { at: 'mirror/clock_1', does: (page, { shell }) => unfold(page, shell.more) },
  'mirror-add': { at: 'mirror', does: (page, { mirror: t }) => page.getByRole('button', { name: new RegExp(`^(${t.addPart}|${t.addShort})$`) }).click() },
  'mirror-bins': {
    at: 'mirror/bins_1',
    mirror: async (mirror) => {
      await addBins(mirror);
      // In the place of the routes.
      await mirror.edit((tree) => setMany(tree, {
        '/modules/bins_1': { type: 'bins', config: {} },
        '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'bins_1' } : place)),
      }));
    },
  },
  'mirror-hours': {
    at: 'mirror/hours_1',
    // In the place of the routes.
    mirror: (mirror) => mirror.edit((tree) => setMany(tree, {
      '/modules/hours_1': { type: 'hours_ahead', config: {} },
      '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'hours_1' } : place)),
    })),
  },
  'mirror-air': {
    at: 'mirror/air_1',
    // In the place of the routes.
    mirror: (mirror) => mirror.edit((tree) => setMany(tree, {
      '/modules/air_1': partOf('air', { pollen: { alder: true, birch: true, grass: true, mugwort: true, ragweed: true, olive: false }, uv: true, air: true }),
      '/layouts/portrait/places': tree.layouts.portrait.places.map((place) => (place.id === 'travel_1' ? { ...place, id: 'air_1' } : place)),
    })),
  },
  'mirror-departures': { at: 'mirror/bus_1', mirror: addDepartures, does: (page) => field(page, '/modules/bus_1/config/lines').getByText('24').first().waitFor() },
  'mirror-departures-stop': { at: 'mirror/bus_1', mirror: addDepartures, does: async (page, { shell, modules }) => { await button(page, shell.place.change).click(); await page.getByText(modules.departures.near).waitFor(); } },
  'mirror-house': { at: 'mirror/house_1', mirror: addHouseCheck, does: (page) => field(page, '/modules/house_1/config/things').getByRole('checkbox').first().waitFor() },
  'mirror-house-windows': { at: 'mirror/house_1', mirror: addHouseCheck, does: (page, { modules: { house: t } }) => button(page, t.oneByOne(t.groups.windows)).click() },
  'mirror-notes': { at: 'mirror/notes_1', mirror: addNotes },
  'mirror-taken-off': { at: 'mirror/weather_1', does: (page, { mirror: t, modules }) => button(page, t.takeOff(modules.types.weather)).click() },
  'mirror-menu': { at: 'mirror', isScreen: true, does: (page, { mirror: t }) => button(page, t.menu).click() },
  'mirror-ready-made': { at: 'mirror', does: (page, t) => inMenu(page, t, t.mirror.readyMade.title) },
  'mirror-space': { at: 'mirror', does: (page, t) => inMenu(page, t, t.mirror.settings.gap) },
  'mirror-sideways': {
    at: 'mirror',
    does: async (page, { mirror: t }) => {
      const side = button(page, t.sides.landscape);
      if (!(await side.count())) await button(page, t.menu).click();
      await side.click();
      await page.keyboard.press('Escape');
    },
  },
  celebrations: { at: 'mirror/celebrations' },
  'home-times': { at: 'home', mirror: withTimes },
  'times-off': { at: 'mirror/times' },
  times: { at: 'mirror/times', mirror: withTimes },
  'times-night': { at: 'mirror/times', mirror: withTimes, does: atNight },
  'times-refused': {
    at: 'mirror/times',
    mirror: withTimes,
    does: async (page, t) => {
      await atNight(page, t);
      await field(page, '/scenes/starts/night').locator('input').fill('09:30');
      await button(bar(page, t), t.shell.save).click();
      await page.getByText(t.mirror.times.order).waitFor();
    },
  },
  'times-one-hour': { at: 'mirror/times', mirror: async (mirror) => { await withTimes(mirror); mirror.state.mirror.now = { scene: 'night', until: ago(-43 * 60_000) }; } },
  calendar: { at: 'mirror/calendar_1' },
  tiles: { at: 'mirror/ha_1' },
  'tiles-open': { at: 'mirror/ha_1/sensor.sonde_schlafzimmer_temperatur' },
  'tiles-add': { at: 'mirror/ha_1', isScreen: true, does: async (page, { shell, mirror: { settings }, modules: { tiles: t } }) => { await button(page, `${shell.add}: ${settings.tile}`).click(); await sheet(page).getByText('Steckdose 1', { exact: true }).waitFor(); } },
  'tiles-removed': { at: 'mirror/ha_1/sensor.sonde_bad_temperatur', does: (page, { shell }) => button(page, `${shell.remove}: Bad`).click() },
  ways: { at: 'mirror/travel_1' },
  'ways-open': { at: 'mirror/travel_1/travel_route_1' },
  'ways-add': { at: 'mirror/travel_1', isScreen: true, does: (page, { shell, mirror: { settings } }) => button(page, `${shell.add}: ${settings.way}`).click() },
  slides: { at: 'mirror/rotator_1' },
  'slides-add': { at: 'mirror/rotator_1', isScreen: true, does: (page, { shell, modules: { turns: t } }) => button(page, `${shell.add}: ${t.slide}`).click() },

  brief: { at: 'brief' },
  'brief-why': { at: 'brief', does: (page, { brief: t }) => button(page, t.card.why).click() },
  'brief-wrong': { at: 'brief', isScreen: true, does: (page, { brief: t }) => button(page, t.card.wrong).click() },
  'brief-wrong-this': { at: 'brief', isScreen: true, does: async (page, { brief: t }) => { await button(page, t.card.wrong).click(); await sheet(page).getByRole('button').nth(1).click(); } },
  'brief-rule': { at: 'brief', isScreen: true, does: (page) => page.getByRole('link', { name: /Papiertonne/ }).click() },
  'brief-answered': {
    at: 'brief',
    mirror: () => {},
    does: async (page, { brief: t }) => {
      await page.getByRole('region', { name: t.questions.title, exact: true }).getByRole('button', { name: 'Jonas' }).first().click();
      await page.getByRole('group', { name: t.outcome.saved }).waitFor();
    },
  },
  'brief-privacy': { at: 'brief', does: (page, { brief: t }) => unfold(page, t.privacy.title) },

  people: { at: 'people' },
  'people-person': { at: 'people/member_3', does: (page, { people: t }) => unfold(page, t.person.more) },
  'people-removed': { at: 'people/member_4', does: (page, { shell }) => page.getByRole('button', { name: new RegExp(`^${shell.remove}`) }).first().click() },
  'people-calendar': { at: 'people/calendar_source_1' },
  'people-calendar-google': { at: `people/${FAMILY}` },
  'people-account': { at: 'people/calendar_source_5' },
  'people-place': { at: 'people/place_1' },
  'people-near': { at: 'people/near' },
  'people-bins': { at: 'people/bins', mirror: addBins },
  'people-bins-moved': { at: 'people/bin_3', mirror: addBins, does: (page, { people: t }) => page.getByRole('button', { name: new RegExp(`^${t.bin.move}: `) }).nth(1).click() },
  'people-bins-once': { at: 'people/bin_5', mirror: addBins },
  'people-bins-first': { at: 'people/bins', mirror: (mirror) => mirror.edit((tree) => setAt(tree, '/household/calendarRoles/calendar_source_3/info', 'other')) },
  'people-bins-link': { at: 'people/bins', isScreen: true, does: (page, { people: t }) => button(page, t.bin.addLink).click() },
  'people-add-calendar': { at: 'people', isScreen: true, does: (page, { shell, people: t }) => button(page, `${shell.add}: ${t.settings.calendar}`).click() },
  'people-unsaved': {
    at: 'people/member_4',
    isScreen: true,
    does: async (page, t) => {
      await field(page, '/household/members/member_4/birthdate').locator('input').first().fill('2021-05-14');
      await page.evaluate(() => { window.location.hash = '#/people/calendar_source_2'; });
      await button(field(page, '/household/calendarRoles/calendar_source_2'), 'Ben').click();
      await page.mouse.move(0, 0);
      await bar(page, t).waitFor();
    },
  },
  'people-two-devices': {
    at: 'people/member_4',
    isScreen: true,
    mirror: () => {},
    does: async (page, t, mirror) => {
      await field(page, '/household/members/member_4/birthdate').locator('input').first().fill('2021-05-14');
      await mirror.edit((tree) => setAt(tree, '/household/members/member_4/birthdate', '2021-05-24'));
      await button(bar(page, t), t.shell.save).click();
      await sheet(page).waitFor();
    },
  },
  'last-changes': {
    at: 'people',
    isScreen: true,
    mirror: () => {},
    does: async (page, t) => {
      await openRow(page, 'Ben');
      await field(page, '/household/members/member_4/birthdate').locator('input').first().fill('2021-05-14');
      await save(page, t);
      await field(page, '/household/members/member_4/name').locator('input').first().fill('Benno');
      await button(page, t.shell.last.title).click();
    },
  },

  connections: { at: 'connections' },
  'connections-google-routes': { at: 'connections/googleRoutes' },
  'connections-openrouteservice': { at: 'connections/openRouteService' },
  'connections-google-calendar': { at: 'connections/googleCalendar' },
  'connections-google-first': {
    at: 'connections/googleCalendar',
    mirror: async (mirror) => {
      await mirror.ask('DELETE', '/api/secrets/google.clientSecret');
      mirror.answers['GET /auth/google/status'] = () => [200, { connected: false, email: '', clientConfigured: false, redirectUri: 'http://localhost:3000/api/auth/google/callback', onDevice: {}, tokenStatus: {} }];
      Object.assign(mirror.state.connections.find(({ id }) => id === 'googleCalendar'), { state: 'no_key' });
    },
  },
  'connections-home-assistant': { at: 'connections/homeAssistant' },
  'connections-weather': { at: 'connections/weather' },
  'connections-ai': { at: 'connections/ai' },
  'connections-refused': { at: 'connections/ai', mirror: (mirror) => { Object.assign(mirror.state.connections.find(({ id }) => id === 'ai'), { state: 'problem', code: 'auth' }); } },
  'connections-replace-key': {
    at: 'connections/googleRoutes',
    isScreen: true,
    mirror: (mirror) => { mirror.google.minutes = refusal(403); },
    does: async (page, { shell }) => {
      await button(page, `${shell.secret.replace}: Google Routes`).click();
      await sheet(page).locator('input[type=password]').fill('geheim-neu');
      await button(sheet(page), shell.secret.testAndSave).click();
      await sheet(page).getByText(shell.secret.codes.auth).and(page.locator(':not(p.sr-only)')).first().waitFor();
    },
  },
  'connections-remove-key': { at: 'connections/googleRoutes', isScreen: true, does: (page, { shell }) => button(page, `${shell.remove}: Google Routes`).click() },

  system: { at: 'system' },
  'system-restart': { at: 'system', isScreen: true, does: (page, { system: { power: t } }) => page.getByRole('button', { name: t.mirror.title }).click() },
  'system-backup-save': { at: 'system', isScreen: true, does: (page, { system: t }) => button(page, t.backup.download).click() },
  'system-backup-with-keys': { at: 'system', isScreen: true, does: chooseKeys },
  'system-backup-load': {
    at: 'system',
    isScreen: true,
    mirror: () => {},
    does: async (page, { system: t }, mirror) => {
      const { text } = await mirror.ask('GET', '/api/backup');
      await mirror.edit((tree) => setMany(tree, { '/theme/accentColor': '#22c55e', '/household/members/member_4/birthdate': '2021-05-14' }));
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText(t.backup.load, { exact: true }).first().click()]);
      await chooser.setFiles({ name: 'mirrorial-2026-03-17.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await sheet(page).getByText(t.backup.open.changes).waitFor();
    },
  },
  'system-update-none': { at: 'system/updates', mirror: withUpdate(({ answer }) => { answer.offer = null; }) },
  'system-update': { at: 'system/updates', mirror: withUpdate(({ answer }) => { answer.before = { version: '2.2.0' }; }) },
  'system-update-much': {
    at: 'system/updates',
    mirror: withUpdate(({ answer }) => { answer.offer.news = [{ ...NEWS['2.4.0'], ...MUCH }, { ...NEWS['2.3.0'], version: '2.3.1' }]; }),
    does: (page, { system: { updates: t } }) => button(page, t.allNews).click(),
  },
  'system-update-not-saved': { at: 'system/updates', mirror: withUpdate(), does: (page) => field(page, '/system/updates/daily').getByRole('switch').click() },
  'system-update-never-asked': { at: 'system/updates', isScreen: true, mirror: withUpdate(({ answer }) => { Object.assign(answer, { offer: null, askedAt: null }); }) },
  'system-update-apart': {
    at: 'system/updates',
    isScreen: true,
    mirror: (mirror) => {
      withUpdate(({ answer }) => { answer.offer = null; })(mirror);
      mirror.state.versions = { name: '2.3', backend: 'a1b2c3d', admin: 'a1b2c3d', display: '9f8e7d6' };
    },
  },
  ...Object.fromEntries(['network', 'not_signed', 'unreadable'].map((problem) => [`system-update-problem-${problem}`, { at: 'system/updates', isScreen: true, mirror: withUpdate(({ answer }) => { Object.assign(answer, { offer: null, problem }); }) }])),
  ...Object.fromEntries(['not_set_up', 'no_package', 'needs_node', 'needs_version', 'no_room'].map((code) => [`system-update-hindrance-${code}`, { at: 'system/updates', isScreen: true, mirror: withUpdate(({ answer }) => { answer.hindrance = code; }) }])),
  'system-update-question': { at: 'system/updates', isScreen: true, mirror: withUpdate(), does: askToInstall },
  ...Object.fromEntries([['loading', { share: 0.4 }], ['checking'], ['trying'], ['changing'], ['watching']].map(([phase, more]) => [`system-update-step-${phase}`, { at: 'system/updates', isScreen: true, mirror: withUpdate(), does: startUpdate(phase, more) }])),
  'system-update-step-away': {
    at: 'system/updates',
    isScreen: true,
    mirror: withUpdate(),
    does: async (page, texts, mirror) => {
      await startUpdate('trying')(page, texts, mirror);
      mirror.updates.leaves();
      await sheet(page).getByText(texts.shell.update.away).and(page.locator(':not(p.sr-only)')).waitFor();
    },
  },
  'system-update-step-late': {
    at: 'system/updates',
    isScreen: true,
    mirror: isUnderWay('changing'),
    does: async (page, { shell: { update: t } }, mirror) => {
      const say = (text) => page.locator('main').getByText(text).waitFor();
      mirror.updates.leaves();
      await say(t.away);
      await page.evaluate(() => {
        const now = Date.now.bind(Date);
        Date.now = () => now() + 11 * 60_000;
      });
      await say(t.late);
    },
  },
  'system-update-in-card': { at: 'system/updates', mirror: isUnderWay('loading', { share: 0.7 }) },
  'system-update-done': {
    at: 'system/updates',
    mirror: withUpdate((player) => {
      player.answer.job = jobIn('watching');
      player.returns('2.4.0');
      player.ends();
    }),
  },
  'system-update-failed-sheet': {
    at: 'system/updates',
    isScreen: true,
    mirror: withUpdate(),
    does: async (page, texts, mirror) => {
      await startUpdate('changing')(page, texts, mirror);
      mirror.updates.ends('backend_failed');
      await sheet(page).getByRole('heading', { name: texts.shell.update.failed('2.4.0') }).waitFor();
    },
  },
  'system-update-failed': {
    at: 'system/updates',
    mirror: isUnderWay('failed', { endedAt: ago(60_000), code: 'network' }),
  },
  'system-update-back-question': {
    at: 'system/updates',
    isScreen: true,
    mirror: withUpdate(({ answer }) => { Object.assign(answer, { offer: null, before: { version: '2.2.0' } }); }),
    does: (page, { system: { updates: t } }) => button(page, t.back('2.2.0')).click(),
  },
  'system-update-back-step': { at: 'system/updates', isScreen: true, mirror: isUnderWay('changing', { kind: 'back', to: '2.2.0' }) },
  'system-update-back-done': {
    at: 'system/updates',
    isScreen: true,
    mirror: withUpdate(({ answer }) => { Object.assign(answer, { offer: null, job: jobIn('done', { kind: 'back', from: '2.4.0', to: '2.3.0', endedAt: ago(60_000) }) }); }),
  },
  'home-update': { at: 'home', mirror: withUpdate() },
  'home-update-running': { at: 'home', isScreen: true, mirror: isUnderWay('trying') },
  'home-update-old-page': {
    at: 'people',
    isScreen: true,
    mirror: withUpdate(),
    does: async (page, { shell }, mirror) => {
      await openRow(page, 'Jonas');
      await field(page, '/household/members/member_1/name').locator('input').fill('Jonas Peter');
      mirror.updates.returns('2.4.0');
      await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await page.locator('main').getByText(shell.update.oldPageWaits).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
    },
  },
  'system-phone': { at: 'system', isScreen: true, from: 'http://mirror.example:3000', does: async (page, { system: { phone: t } }) => { await button(page, t.button).click(); await sheet(page).waitFor(); } },
  'system-old-copies': { at: 'system/copies', mirror: makeCopies },
  'system-delete-copy': { at: 'system/copies', isScreen: true, mirror: makeCopies, does: async (page, { system: { copies: t } }) => page.getByRole('button', { name: `${t.delete}: ${t.kinds.before}` }).click() },
};

// ---- Taking them ----

const TOKEN = 'invented-token-0123456789';
const hasPicture = existsSync(new URL('../dist/preview/', import.meta.url)) && readdirSync(new URL('../dist/preview/', import.meta.url)).length > 0;
if (!hasPicture) console.warn('There is no live picture yet (scripts/build_preview.sh), so boxes stand in its place.');

// Until two pictures in a row are the same: the live picture draws a while, and what the page asks for comes later.
const takeWhenCalm = async (page) => {
  let last = null;
  for (let tries = 0; tries < 25; tries += 1) {
    await page.waitForTimeout(tries ? 500 : 900);
    const now = await page.screenshot({ caret: 'hide' });
    if (last?.equals(now)) return now;
    last = now;
  }
  return last;
};

const take = async (browser, mirror, { at, does, from, isScreen, isLocked }, language, [width, height]) => {
  const isPhone = width < 500;
  const clocked = {
    newContext: async (options) => {
      const context = await browser.newContext(options);
      // The clock of Playwright also stops what the live picture draws with.
      await context.addInitScript((shift) => {
        const Real = Date;
        globalThis.Date = class extends Real {
          constructor(...values) { super(...(values.length ? values : [Real.now() + shift])); }

          static now() { return Real.now() + shift; }
        };
      }, Date.now() - (performance.timeOrigin + performance.now()));
      if (from) {
        await context.route(`${from}/**`, async (route) => {
          const url = route.request().url().replace(`${from}/`, mirror.url);
          await route.fulfill({ response: await route.fetch({ url }) }).catch(() => {});
        });
      }
      return context;
    },
  };
  const opened = from ? Object.assign(Object.create(mirror), { url: `${from}/` }) : mirror;
  const page = await openPage(mirror.updates?.in(clocked) ?? clocked, opened, {
    size: { width, height }, language, address: at, token: isLocked ? '' : TOKEN, deviceScaleFactor: isPhone ? 2 : 1, isMobile: isPhone, hasTouch: width < 1000, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(60_000);
  await page.locator('h1').first().waitFor();
  if (hasPicture && await page.locator('[role="img"]').first().waitFor({ timeout: 1500 }).then(() => true, () => false)) {
    await page.waitForFunction(() => !document.querySelector('[role="img"] + .bg-black'), null, { timeout: 120_000 });
  }
  await page.waitForTimeout(600);
  await does?.(page, TEXTS[language], mirror);
  if (!isScreen) {
    const whole = await page.evaluate(() => {
      // On the page Mirror the picture goes by the height of the window. It keeps the size it has now.
      const stage = document.querySelector('[style*="100dvh"]');
      if (stage) stage.style.maxWidth = `${stage.getBoundingClientRect().width}px`;
      return document.documentElement.scrollHeight;
    });
    if (whole > height) await page.setViewportSize({ width, height: whole });
  }
  const picture = await takeWhenCalm(page);
  const { problems } = page;
  await page.context().close();
  return { picture, problems };
};

const site = await buildSite();
const google = await startGoogle();
const names = Object.keys(VIEWS).filter((name) => !wanted.length || wanted.some((word) => name.includes(word)));
let failed = 0;
for (const language of LANGUAGES) {
  // A date field is written the way of the browser, not of the page.
  Object.assign(process.env, { de: { LANGUAGE: 'de', LC_ALL: 'de_DE.UTF-8' }, en: { LANGUAGE: 'en_GB', LC_ALL: 'en_GB.UTF-8' } }[language]);
  const browser = await openBrowser();
  mkdirSync(join(folder, language), { recursive: true });
  for (const name of names) {
    const { mirror: change, ...view } = VIEWS[name];
    // A mirror lets nobody ask for the weather or a route more than 60 times in a minute, and here the minute never ends:
    // each view gets a mirror of its own, and one that is changed gets one for each size. Two at the same time are not
    // possible, they share the environment of this program.
    let shared = null;
    for (const [size, window] of SIZES) {
      if (!shared) {
        shared = await makeMirror(site, language, change);
        shared.token = TOKEN;
      }
      try {
        const { picture, problems } = await take(browser, shared, view, language, window);
        writeFileSync(join(folder, language, `${name}-${size}.png`), picture);
        if (problems.length) throw new Error(problems.join('\n'));
        console.log(`${language} ${name}-${size}`);
      } catch (error) {
        failed += 1;
        console.error(`${language} ${name}-${size}: ${error.message}`);
        await Promise.all(browser.contexts().map((context) => context.close()));
      }
      if (change) {
        await shared.close();
        shared = null;
      }
    }
    await shared?.close();
  }
  await browser.close();
}
await google.close();
site.remove();
console.log(failed ? `${failed} pictures are missing.` : 'All pictures are there.');
process.exit(failed ? 1 : 0);
