const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { contract, startFamilyMirror } = require('./helpers/familyMirror');

// Reading and saving the settings: PUT and GET /api/settings. Each test has a mirror of its own state, so the order counts.

let mirror;
test.beforeEach(async () => { mirror = await startFamilyMirror(); });
test.afterEach(() => mirror.close());

const settings = contract('settings');
const FILES = ['config', 'household', 'calendar-sources', 'secrets'];
const allFiles = () => Object.fromEntries(FILES.map((name) => [name, mirror.inFile(name)]));
// After an update the first save writes the settings that are new. From then on they are there.
const saveOnce = async () => mirror.ask('PUT', '/api/settings', (await mirror.readSettings()).sections);

test('the page gets what the contract says', async () => {
  const { status, json } = await mirror.ask('GET', '/api/settings');
  assert.equal(status, 200);
  assert.deepEqual(json, settings);
});

test('a save stores the setting, and answers and files are as in the contract', async () => {
  const { request, status, answer } = contract('answers').find(({ name }) => name === 'a change is saved');
  const saved = await mirror.ask(request.method, request.path, request.body);
  assert.equal(saved.status, status);
  assert.deepEqual(saved.json.sections, answer.sections);
  const { config } = contract('after');
  const { gridLayouts, shown, ...file } = mirror.inFile('config');
  assert.equal(file.system.timeFormat, '12h');
  assert.deepEqual(gridLayouts, config.gridLayouts);
  assert.notEqual(shown, config.shown, 'the wall has to get it');
});

test('every section can be sent back as it came, and no file changes', async () => {
  await saveOnce();
  const before = allFiles();
  const { sections } = await mirror.readSettings();
  const saved = await mirror.ask('PUT', '/api/settings', sections);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.json, { sections, newest: 1 });
  assert.deepEqual(allFiles(), before);
  assert.deepEqual((await mirror.states()).states.length, 1);
});

test('only the file with the setting is written, so a birthday does not make the wall load its layout again', async () => {
  await saveOnce();
  const at = (name) => fs.statSync(name === 'config' ? path.join(mirror.dir, 'config.json') : mirror.dataFile(`${name}.json`)).ino;
  const before = FILES.map(at);
  await mirror.save('people', ({ household }) => { household.members[3].birthdate = '2021-05-05'; });
  assert.deepEqual(FILES.map(at).map((inode, index) => inode === before[index]), [true, false, true, true]);
  assert.equal(mirror.inFile('household').members[3].birthdate, '2021-05-05');
});

test('somebody else saved first: 409 with the present state, and nothing is stored', async () => {
  const { sections: { system } } = await mirror.readSettings();
  await mirror.save('system', (value) => { value.system.displayLocale = 'en'; });
  const before = allFiles();
  const late = await mirror.ask('PUT', '/api/settings', { system: { revision: system.revision, value: { system: { ...system.value.system, rotation: 0 } } } });
  assert.equal(late.status, 409);
  assert.equal(late.json.sections.system.value.system.displayLocale, 'en');
  assert.equal(late.json.newest, 2);
  assert.deepEqual(allFiles(), before);
});

test('two people save at the same moment: one is stored, the other one hears of it, other sections do not mind', async () => {
  const { sections: { system, brief } } = await mirror.readSettings();
  const turned = (rotation) => ({ system: { revision: system.revision, value: { system: { ...system.value.system, rotation } } } });
  const context = { ...brief.value.services.context, maxLines: 1 };
  const answers = await Promise.all([
    mirror.ask('PUT', '/api/settings', turned(0)),
    mirror.ask('PUT', '/api/settings', turned(180)),
    mirror.ask('PUT', '/api/settings', { brief: { revision: brief.revision, value: { services: { ...brief.value.services, context } } } }),
  ]);
  const [first, second, other] = answers;
  const [won, lost] = first.status === 200 ? [first, second] : [second, first]; // whichever came first
  assert.deepEqual([won.status, lost.status, other.status], [200, 409, 200]);
  const { rotation } = won.json.sections.system.value.system;
  assert.equal(lost.json.sections.system.value.system.rotation, rotation);
  const { system: stored, services } = mirror.inFile('config');
  assert.deepEqual([stored.rotation, services.context.maxLines], [rotation, 1]);
});

test('the same save twice, because the first answer got lost: 409 with the same values, and one state', async () => {
  const { sections: { system } } = await mirror.readSettings();
  const body = { system: { revision: system.revision, value: { system: { ...system.value.system, rotation: 270 } } } };
  assert.equal((await mirror.ask('PUT', '/api/settings', body)).status, 200);
  const again = await mirror.ask('PUT', '/api/settings', body);
  assert.equal(again.status, 409);
  assert.deepEqual(again.json.sections.system.value, body.system.value);
  assert.equal((await mirror.states()).states.length, 2);
});

test('when one of the files cannot be written, none of them is another one and no state appears', async () => {
  const before = allFiles();
  const { sections: { people, calendars } } = await mirror.readSettings();
  people.value.household.members[0].name = 'Jonas B.';
  calendars.value.sources[0].name = 'Büro';
  calendars.value.services.calendars.colors.calendar_source_1 = '#111111';
  // config.json comes last, and its folder takes no new file. The others are in a folder of their own.
  const inode = fs.statSync(mirror.dataFile('household.json')).ino;
  fs.chmodSync(mirror.dir, 0o500);
  const failed = await mirror.ask('PUT', '/api/settings', { people, calendars });
  fs.chmodSync(mirror.dir, 0o700);
  assert.equal(failed.status, 500);
  assert.equal(failed.json.code, 'failed');
  assert.equal(fs.statSync(mirror.dataFile('household.json')).ino, inode, 'it was not even touched');
  assert.deepEqual(fs.readdirSync(mirror.dir, { recursive: true }).filter((name) => name.endsWith('.tmp')), []);
  assert.deepEqual(allFiles(), before);
  assert.deepEqual((await mirror.states()).states.map(({ id }) => id), [1]);
  assert.equal((await mirror.ask('PUT', '/api/settings', { people, calendars })).status, 200, 'the page can simply send it again');
});

test('when the memory card is full, a save says so and changes nothing', async (t) => {
  const before = allFiles();
  const { sections: { people } } = await mirror.readSettings();
  people.value.household.members[0].name = 'Jonas B.';
  const { open } = fs.promises;
  const full = t.mock.method(fs.promises, 'open', (place, flags, ...rest) => (
    flags === 'w' ? Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })) : open(place, flags, ...rest)
  ));
  const { status, json } = await mirror.ask('PUT', '/api/settings', { people });
  full.mock.restore();
  assert.deepEqual([status, json.code], [507, 'card_full']);
  assert.match(json.details, /memory card .* full/);
  assert.deepEqual(allFiles(), before);
  assert.equal((await mirror.ask('PUT', '/api/settings', { people })).status, 200);
});

test('nobody sees half of a save that is just being written', async () => {
  let isSaving = true;
  const seen = [];
  const look = async () => {
    while (isSaving) {
      const { sections: { people, calendars, mirror: wall } } = await mirror.readSettings();
      seen.push(new Set([people.value.household.members[0].name, calendars.value.sources[0].name, wall.value.theme.fontFamily]));
    }
  };
  const saveAll = async (name) => {
    const { sections: { people, calendars, mirror: wall } } = await mirror.readSettings();
    people.value.household.members[0].name = name;
    calendars.value.sources[0].name = name;
    wall.value.theme.fontFamily = name;
    assert.equal((await mirror.ask('PUT', '/api/settings', { people, calendars, mirror: wall })).status, 200);
  };
  await saveAll('start');
  const looking = [look(), look()];
  for (let count = 1; count <= 15; count += 1) await saveAll(`save ${count}`);
  isSaving = false;
  await Promise.all(looking);
  assert.ok(seen.length > 15, `${seen.length} looks`);
  assert.deepEqual(seen.filter((names) => names.size > 1), []);
});

test('a value that cannot be is refused with its place, and everything that came with it stays out', async () => {
  const before = allFiles();
  const { sections: { system, people, mirror: wall, calendars } } = await mirror.readSettings();
  system.value.system.power.autoShutdownTime = '25:00';
  delete system.value.system.rotation;
  people.value.household.members[1].birthdate = '1988-02-30';
  people.value.household.members[2].id = 'member_1';
  people.value.services.travel.homeAirport = 'x'.repeat(501);
  wall.value.modules.ha_1.config.entityCards[2].displayType = 'huge';
  wall.value.layouts.portrait.places[0].w = 30;
  wall.value.modules.weather_1.config.lat = '53';
  calendars.value.sources[1].url = 'https://school.example.org/new.ics';
  const refused = await mirror.ask('PUT', '/api/settings', { system, people, mirror: wall, calendars });
  assert.equal(refused.status, 422);
  assert.deepEqual(refused.json.map(({ path: place, code }) => `${place} ${code}`).sort(), [
    '/household/members/member_1 twice',
    '/household/members/member_2/birthdate unreadable',
    '/layouts/portrait/places/clock_1/w out_of_range',
    '/modules/ha_1/config/entityCards/light.flur_eg/displayType not_a_choice',
    '/modules/weather_1/config/lat wrong_type',
    '/services/travel/homeAirport too_long',
    '/sources/calendar_source_2/url unknown',
    '/system/power/autoShutdownTime unreadable',
    '/system/rotation missing',
  ]);
  assert.deepEqual(allFiles(), before);
});

test('a house check takes each thing once, with a tidy name, and not more than the live picture can ask for', async () => {
  const saveThings = (things) => mirror.save('mirror', ({ modules }) => { modules.house_1 = { type: 'house_check', config: { things }, seen: settings.moduleTypes.house_check.seen }; });
  const thing = (entityId, name = '') => ({ entityId, name });
  const refused = await saveThings([thing('lock.haustuer', ' Haustür'), thing('light.flur'), thing('light.flur'), thing(''), thing('light.bad', 'x'.repeat(41)), { entityId: 'cover.garage' }]);
  assert.equal(refused.status, 422);
  assert.deepEqual(refused.json.map(({ path: place, code }) => `${place.replace('/modules/house_1/config/things/', '')} ${code}`).sort(), [
    '3/entityId unreadable', 'cover.garage/name missing', 'light.bad/name too_long', 'light.flur twice', 'lock.haustuer/name unreadable',
  ]);
  const many = Array.from({ length: 201 }, (_, at) => thing(`light.lamp_${at}`));
  assert.deepEqual((await saveThings(many)).json, [{ path: '/modules/house_1/config/things', code: 'out_of_range' }]);
  assert.equal((await saveThings(many.slice(1))).status, 200);
});

test('a person and a place need a name, and one without from an older version stops nobody', async () => {
  const refused = await mirror.save('people', ({ household }) => {
    household.members[1].name = ' ';
    household.savedPlaces[0].name = '';
  });
  assert.equal(refused.status, 422);
  assert.deepEqual(refused.json, [
    { path: '/household/members/member_2/name', code: 'missing' },
    { path: '/household/savedPlaces/place_1/name', code: 'missing' },
  ]);
  const old = mirror.inFile('household');
  old.members[1].name = '';
  fs.writeFileSync(mirror.dataFile('household.json'), JSON.stringify(old));
  const saved = await mirror.save('people', ({ household }) => { household.members[0].nickname = 'Nanni'; });
  assert.equal(saved.status, 200);
  assert.deepEqual(mirror.inFile('household').members.slice(0, 2).map(({ name, nickname }) => [name, nickname]), [['Jonas', 'Nanni'], ['', 'Leni']]);
});

test('a part that is not there cannot stand on the mirror, and a part that takes turns is no page', async () => {
  const refused = await mirror.save('mirror', ({ modules, layouts }) => {
    delete modules.clock_1;
    modules.rotator_1.config.pages[0].id = 'rotator_1';
    assert.equal(layouts.portrait.places[0].id, 'clock_1');
  });
  assert.equal(refused.status, 422);
  assert.deepEqual(refused.json, [
    { path: '/layouts/portrait/places/clock_1', code: 'no_such' },
    { path: '/layouts/landscape/places/clock_1', code: 'no_such' },
    { path: '/modules/rotator_1/config/pages/rotator_1', code: 'no_such' },
  ]);
});

test('an odd value from an older version stops nobody who changes something else, and stays', async () => {
  const file = path.join(mirror.dir, 'config.json');
  const config = mirror.inFile('config');
  config.theme.fontSizeBase = 99;
  config.system.displayLocale = 'fr';
  config.fromTomorrow = { keep: 'me' };
  config.services.tomorrow = 7;
  fs.writeFileSync(file, JSON.stringify(config));
  assert.equal((await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; })).status, 200);
  assert.equal((await mirror.save('system', ({ system }) => { system.rotation = 0; })).status, 200);
  const { theme, system, fromTomorrow, services } = mirror.inFile('config');
  assert.deepEqual([theme.fontSizeBase, theme.accentColor, system.displayLocale, system.rotation, fromTomorrow, services.tomorrow], [99, '#123456', 'fr', 0, { keep: 'me' }, 7]);
  const refused = await mirror.save('mirror', (value) => { value.theme.fontSizeBase = 98; });
  assert.deepEqual(refused.json, [{ path: '/theme/fontSizeBase', code: 'out_of_range' }]);
});

test('files with broken parts still load, and a save repairs them', async () => {
  const write = (name, content) => fs.writeFileSync(name === 'config' ? path.join(mirror.dir, 'config.json') : mirror.dataFile(`${name}.json`), JSON.stringify(content));
  write('household', { home: null, members: [null, { name: 'Lena', tags: 'Physio' }], calendarRoles: 'none' });
  write('calendar-sources', { sources: [null, 7, { id: 'club', type: 'weird', ownerEmails: 'mia@example.org, mia@example.org' }] });
  write('secrets', { version: 2, secrets: { homeAssistant: null, 'routes.google': { value: 7 } } });
  write('config', { version: 2, services: { context: null, llm: 'off' }, theme: null, modules: [], layouts: null });

  const { sections, secrets } = await mirror.readSettings();
  assert.deepEqual(sections.people.value.household.members.map(({ name, tags }) => [name, tags]), [['Lena', []]]);
  assert.equal(sections.people.value.household.home.label, 'Home');
  assert.deepEqual(sections.calendars.value.sources, [{ id: 'club', type: 'ics', name: '', enabled: true, ownerEmails: ['mia@example.org'] }]);
  assert.deepEqual([secrets.homeAssistant, sections.brief.value.services.llm.enabled], [false, false]);
  assert.equal((await mirror.save('mirror', ({ theme }) => { theme.accentColor = '#123456'; })).status, 200);
  assert.deepEqual(mirror.inFile('config').services.context.eventHintRules, []);

  write('secrets', null);
  assert.equal((await mirror.readSettings()).secrets['routes.google'], false);
});

test('what is no save is refused: rules, unknown sections, no value, no object', async () => {
  const { sections } = await mirror.readSettings();
  const codes = async (body) => {
    const { status, json } = await mirror.ask('PUT', '/api/settings', body);
    return [status, json];
  };
  assert.deepEqual(await codes({ rules: { revision: 'x', value: {} }, system: sections.system }), [422, [{ path: '/rules', code: 'unknown' }]]);
  assert.deepEqual(await codes({ secrets: { revision: 'x', value: {} } }), [422, [{ path: '/secrets', code: 'unknown' }]]);
  assert.deepEqual(await codes({ system: { value: sections.system.value } }), [422, [{ path: '/system', code: 'wrong_type' }]]);
  assert.deepEqual(await codes([]), [422, [{ path: '', code: 'wrong_type' }]]);
});

test('two weather parts keep their two places', async () => {
  await mirror.save('mirror', ({ modules }) => { modules.weather_1.config = { ...modules.weather_1.config, location: 'Oldenburg', lat: 53.14, lon: 8.21 }; });
  const { sections } = await mirror.readSettings();
  const { weather_1: first, rotator_weather_1: second } = sections.mirror.value.modules;
  assert.deepEqual([first.config.location, second.config.location], ['Oldenburg', 'Lübeck, Deutschland']);
  const [, weather] = mirror.inFile('config').gridLayouts.portrait.modules;
  assert.equal(weather.config.location, 'Oldenburg');
});

test('a typed address gets its spot on the map, and the ones that are known are not asked for again', async () => {
  mirror.network.answer = (url, params) => (url.includes('geocoding-api') && params.name === 'Deichweg 5, Bremen'
    ? { results: [{ name: 'Bremen', latitude: 53.1, longitude: 8.9, country: 'Deutschland', timezone: 'Europe/Berlin' }] } : null);
  const saved = await mirror.save('people', ({ household }) => {
    household.savedPlaces.push({ id: 'place_2', name: 'Oma', address: 'Deichweg 5, Bremen', category: 'general', indoor: false, tags: [], location: null });
  });
  const [pool, granny] = saved.json.sections.people.value.household.savedPlaces;
  assert.deepEqual([granny.location.latitude, granny.location.address], [53.1, 'Deichweg 5, Bremen']);
  assert.deepEqual(pool, settings.sections.people.value.household.savedPlaces[0]);
  const asked = mirror.network.requests.filter(({ url }) => url.includes('geocoding-api')).map(({ params }) => params.name);
  assert.deepEqual(asked.filter((name) => name !== 'Kita Regenbogen, Gartenhof'), ['Deichweg 5, Bremen']);
});

test('when nothing may leave the house, no address is looked up, and it is made up for later', async () => {
  const [address, moved] = ['Geheimgasse 7, Bremen', 'Geheimgasse 8, Bremen'];
  mirror.network.answer = (url) => (url.includes('geocoding-api') ? { results: [{ name: 'Bremen', latitude: 53.1, longitude: 8.9, country: 'Deutschland', timezone: 'Europe/Berlin' }] } : null);
  const wasSent = (text) => mirror.network.requests.some((request) => decodeURIComponent(JSON.stringify(request)).includes(text));
  const allow = (privacyMode) => mirror.save('brief', ({ services }) => { services.llm.privacyMode = privacyMode; });
  const spotOf = (saved) => saved.json.sections.people.value.household.home.location;
  await allow('full');
  await mirror.save('people', ({ household }) => { Object.assign(household.home, { address, location: null }); });
  assert.ok(wasSent(address));
  assert.equal((await allow('local-only')).status, 200);
  assert.equal(spotOf(await mirror.save('people', ({ household }) => { Object.assign(household.home, { address: moved }); })), null, 'the spot of the old address does not stay');
  assert.equal(spotOf(await mirror.save('people', ({ household }) => { Object.assign(household.home, { address }); })).latitude, 53.1, 'what is known needs no question');
  await mirror.save('people', ({ household }) => { Object.assign(household.home, { address: moved }); });
  assert.equal(wasSent(moved), false);
  await allow('cloud-redacted');
  assert.equal(spotOf(await mirror.save('people', ({ household }) => { household.savedPlaces[0].name = 'Bad'; })).address, moved);
});

test('a calendar that is removed leaves its number nowhere', async () => {
  await mirror.save('people', ({ household }) => { household.members[0].calendarIds.push('calendar_source_5:ba083477'); });
  const saved = await mirror.save('calendars', (value) => { value.sources = value.sources.filter(({ id }) => !['calendar_source_1', 'calendar_source_5'].includes(id)); });
  assert.equal(saved.status, 200);
  const { sections } = await mirror.readSettings();
  const { brief, people, calendars } = sections;
  assert.deepEqual(saved.json.sections, { brief, people, calendars }, 'the page learns that it is gone from the people and the brief too');
  const text = JSON.stringify([mirror.inFile('household'), mirror.inFile('calendar-sources'), mirror.inFile('config')]);
  assert.doesNotMatch(text, /calendar_source_[15]/);
  assert.match(text, /calendar_source_2/);
});

test('when the last calendar with a role goes, the old lists of the brief do not come back', async () => {
  // They leave out calendar_source_1. As long as somebody has said whose a calendar is, they do not count.
  const { sections: { people, calendars } } = await mirror.readSettings();
  people.value.household.calendarRoles = { calendar_source_3: { role: 'info', info: 'bins', work: false, mayLeave: false } };
  calendars.value.sources[0].name = 'Büro';
  assert.equal((await mirror.ask('PUT', '/api/settings', { people, calendars })).status, 200);
  const modeOf = async () => (await mirror.readSettings()).sections.brief.value.services.context.briefCalendarMode;
  assert.equal(await modeOf(), 'exclude_selected');

  const removed = await mirror.save('calendars', (value) => { value.sources = value.sources.filter(({ id }) => id !== 'calendar_source_3'); });
  assert.deepEqual(Object.keys(removed.json.sections), ['brief', 'people', 'calendars']);
  assert.equal(await modeOf(), 'all');
  const { states, newest } = await mirror.states();
  await mirror.ask('POST', `/api/history/${states[1].id}/restore`, { newest });
  assert.equal(await modeOf(), 'exclude_selected', 'undo brings back exactly what was there');

  assert.equal((await mirror.save('people', ({ household }) => { household.calendarRoles = {}; })).status, 200);
  assert.equal(await modeOf(), 'all', 'also when somebody only takes the role away');
});

test('the calendars of an account have the colour of the account, until one of them gets its own', async () => {
  const colors = async () => {
    const { events } = (await mirror.ask('GET', '/api/display/calendar/events')).json;
    return Object.fromEntries(events.map(({ calendarId, calendarColor }) => [calendarId, calendarColor]));
  };
  const { calendar_source_1: work, 'calendar_source_5:ba083477': club } = await colors();
  assert.deepEqual([work, club], ['#38BDF8', '#34D399']);
  await mirror.save('calendars', ({ services }) => { services.calendars.colors['calendar_source_5:ba083477'] = '#ffffff'; });
  assert.equal((await colors())['calendar_source_5:ba083477'], '#ffffff');
});

test('somebody puts the files of an older version back while the mirror runs: the first answer already fits together', async () => {
  const old = contract('before');
  const write = (file, content) => fs.writeFileSync(file, JSON.stringify(content));
  Object.entries({ household: old.household, 'calendar-sources': old.sources, secrets: old.secrets, 'cache/calendar-events': old.calendarCache }).forEach(([name, content]) => write(mirror.dataFile(`${name}.json`), content));
  write(path.join(mirror.dir, 'config.json'), old.config);
  const { events } = (await mirror.ask('GET', '/api/display/calendar/events')).json;
  assert.deepEqual(events.map(({ calendarId }) => calendarId), contract('after').calendarCache.events.map(({ calendarId }) => calendarId));
});

test('the answer does not wait for the calendars and the brief', async () => {
  let free = null;
  mirror.network.answer = () => new Promise((resolve) => { free = () => resolve(null); });
  const saved = await mirror.save('calendars', ({ sources }) => { sources[0].name = 'Büro'; });
  assert.equal(saved.status, 200);
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  free?.();
});
