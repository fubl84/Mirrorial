import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { reasonsOf } from '../src/pages/home/reasons.js';
import { getAt, setAt } from '../src/settings/paths.js';
import { treeOf } from '../src/settings/sections.js';
import { TEXTS } from '../src/texts/index.js';
import { contract } from './helpers/contract.js';

// What needs a look on Home: every reason, and none.

const NOW = Date.parse('2026-03-18T06:02:00.000Z');
const { sections, secrets } = contract('settings');
const { calendarCache } = contract('after');
const LINK = { host: 'calendar.example.com', user: '' };

const allSetTo = (change, list) => list.map((one) => ({ ...one, ...change }));
// The invented family on a day when everything works.
const FINE = {
  tree: treeOf(sections),
  secrets: { ...secrets, 'calendar.calendar_source_4': LINK },
  names: {},
  side: 'portrait',
  now: NOW,
  isPictureStill: false,
  questions: 0,
  answer: { ...contract('state'), connections: allSetTo({ state: 'works', code: null }, contract('state').connections) },
  calendars: { calendars: calendarCache.calendars, sources: allSetTo({ status: 'ready', code: undefined, reconnectRequired: false, lastSuccessAt: '2026-03-18T05:55:00.000Z' }, calendarCache.sources), lastSyncedAt: calendarCache.syncedAt },
  copies: { oldCopies: [] },
  hidden: [],
};
const look = (change, language = 'en') => reasonsOf({ ...FINE, ...change }, TEXTS[language]);
const reasons = (change, language) => look(change, language).reasons;
const only = (change, language) => {
  const all = reasons(change, language);
  assert.equal(all.length, 1, `one reason and not ${all.map(({ id }) => id).join(', ')}`);
  return all[0];
};
const withTree = (...changes) => ({ tree: changes.reduce((tree, [path, value]) => setAt(tree, path, value), FINE.tree) });
const withConnection = (id, change) => ({ answer: { ...FINE.answer, connections: FINE.answer.connections.map((one) => (one.id === id ? { ...one, state: 'problem', ...change } : one)) } });
const withSource = (id, change) => ({ calendars: { ...FINE.calendars, sources: FINE.calendars.sources.map((one) => (one.id === id ? { ...one, status: 'error', ...change } : one)) } });

test('when everything works there is no reason, and nothing is silent', () => {
  assert.deepEqual(look({}), { reasons: [], silent: [] });
});

test('while the mirror has not answered yet nobody is troubled', () => {
  assert.deepEqual(look({ answer: null, calendars: null, copies: null }), { reasons: [], silent: [] });
});

test('every reason has a title, a sentence and one button that leads somewhere, in both languages', () => {
  const damaged = ['secrets', 'config'].map((name) => ({ name: `${name}.json.damaged-2026-03-17T18-20-00`, kind: 'damaged', at: '2026-03-17T18:20:00.000Z' }));
  const everything = {
    ...withConnection('routes', {}),
    answer: { connections: [
      { id: 'googleRoutes', state: 'problem', code: 'auth' }, { id: 'homeAssistant', state: 'problem', code: 'network', lastAnswerAt: null }, { id: 'googleCalendar', state: 'problem', code: 'signed_out' }, { id: 'ai', state: 'problem', code: 'not_found' },
    ] },
    ...withSource('calendar_source_2', { code: 'auth', lastSuccessAt: null }),
    copies: { oldCopies: damaged },
    isPictureStill: true,
    questions: 3,
    ...withTree(['/services/weather/provider', 'openweathermap'], ['/modules/weather_1/config/lat', 52.52], ['/modules/weather_1/config/lon', 13.41], ['/household/calendarRoles/calendar_source_3', undefined]),
    secrets: { ...FINE.secrets, 'calendar.calendar_source_1': false, 'weather.openweathermap': false },
  };
  for (const language of ['en', 'de']) {
    const all = reasons(everything, language);
    assert.deepEqual(all.map(({ id }) => id), [
      'picture', 'damaged keys', 'damaged settings', 'connection googleRoutes', 'connection homeAssistant', 'connection ai', 'keys', 'googleOut', 'unread calendar_source_2', 'noLink', 'whose', 'berlin', 'questions',
    ]);
    for (const { id, title, text, button, to, setting, what } of all) {
      assert.ok(title.trim() && text.trim() && button.trim(), id);
      assert.equal([to, setting, what].filter(Boolean).length, 1, `${id} has one way to go`);
      assert.doesNotMatch(`${title} ${text}`, /undefined|null|NaN|\[object|=>/, id);
    }
  }
});

describe('a new version', () => {
  const updates = { version: '2.3.0', offer: { version: '2.4.0' }, hindrance: null, job: null };
  test('is a friendly reason that leads to its card, until somebody has read it', () => {
    const { title, to, isFriendly, hides } = only({ updates });
    assert.deepEqual([title, to, isFriendly, hides], ['Version 2.4.0 is there', 'system/updates', true, ['version 2.4.0']]);
    assert.equal(only({ updates }, 'de').title, 'Version 2.4.0 ist da');
    assert.deepEqual(reasons({ updates, hidden: ['version 2.4.0'] }), []);
    assert.equal(reasons({ updates, hidden: ['version 2.3.9'] }).length, 1);
  });
  test('is none while the mirror gets it, and where nobody can do anything', () => {
    const job = (phase) => ({ updates: { ...updates, job: { kind: 'update', to: '2.4.0', phase } } });
    assert.deepEqual(reasons(job('loading')), []);
    assert.equal(reasons(job('failed')).length, 1);
    assert.deepEqual(reasons({ updates: { ...updates, hindrance: 'no_package' } }), []);
    assert.equal(reasons({ updates: { ...updates, hindrance: 'no_room' } }).length, 1);
    assert.deepEqual(reasons({ updates: null }), []);
  });
});

describe('Google', () => {
  const out = { ...withSource('google', { code: 'signed_out', reconnectRequired: true, lastSuccessAt: '2026-03-17T05:50:00.000Z' }) };
  test('has signed the mirror out: how many calendars, since when, and where to sign in', () => {
    const { title, text, button, to } = only(out);
    assert.deepEqual([title, text, button, to], ['Google has signed the mirror out', '2 calendars have not been read since yesterday.', 'Sign in again', 'connections/googleCalendar']);
    assert.equal(only(out, 'de').text, '2 Kalender wurden seit gestern nicht gelesen.');
  });
  test('the day is said as people say it', () => {
    const since = (lastSuccessAt, language) => only(withSource('google', { code: 'signed_out', lastSuccessAt }), language).text;
    assert.match(since('2026-03-15T05:50:00.000Z', 'de'), /seit Sonntag nicht/);
    assert.match(since('2026-02-15T05:50:00.000Z', 'de'), /seit dem 15\. Februar nicht/);
    assert.match(since('2026-02-15T05:50:00.000Z', 'en'), /since 15 February\./);
    assert.match(since('2026-03-18T04:50:00.000Z', 'de'), /seit \d\d:50 Uhr nicht/);
  });
  test('is not connected, although calendars of it are chosen', () => {
    const { calendars } = FINE;
    const { id, to } = only({ calendars: { ...calendars, sources: calendars.sources.filter((source) => source.id !== 'google'), calendars: calendars.calendars.filter(({ sourceId }) => sourceId) } });
    assert.deepEqual([id, to], ['googleAway', 'connections/googleCalendar']);
  });
  test('is said once when both answers say it', () => {
    assert.equal(only({ ...out, ...withConnection('googleCalendar', { code: 'signed_out' }) }).id, 'googleOut');
  });
  test('that does not answer is a reason after a day, and a quiet line before', () => {
    const silent = (lastSuccessAt) => look({ ...withSource('google', { code: 'network', lastSuccessAt }), ...withConnection('googleCalendar', { code: 'network' }) });
    assert.deepEqual(silent('2026-03-18T04:50:00.000Z'), { reasons: [], silent: ['Google Calendar'] });
    assert.deepEqual(look({ ...withSource('google', { code: 'auth', lastSuccessAt: '2026-03-18T04:50:00.000Z' }), ...withConnection('googleCalendar', { code: 'auth' }) }), { reasons: [], silent: ['Google Calendar'] }, 'nobody is asked for a key that Google does not have');
    const { reasons: [{ id }], silent: names } = silent('2026-03-16T04:50:00.000Z');
    assert.deepEqual([id, names], ['googleSilent', []]);
  });
});

describe('a connection', () => {
  test('that refuses the key needs a new one, under the name of the service that is chosen', () => {
    const { title, to } = only(withConnection('ai', { code: 'auth' }));
    assert.deepEqual([title, to], ['Anthropic refuses the key', 'connections/ai']);
  });
  test('out in the internet that is silent or has had enough gets well by itself: no reason, and one quiet line', () => {
    for (const code of ['network', 'limit', 'format']) assert.deepEqual(look(withConnection('brightSky', { code })), { reasons: [], silent: ['Bright Sky'] }, code);
  });
  test('that costs money and has had enough for a whole day probably needs some', () => {
    const { title, to } = only(withConnection('ai', { code: 'limit', lastAnswerAt: '2026-03-16T05:30:00.000Z' }));
    assert.deepEqual([title, to], ['Anthropic has stopped answering', 'connections/ai']);
    assert.deepEqual(look(withConnection('ai', { code: 'limit', lastAnswerAt: '2026-03-18T01:30:00.000Z' })), { reasons: [], silent: ['Anthropic'] });
  });
  test('at home that is silent for a while is a reason, a short break is none', () => {
    assert.equal(only(withConnection('homeAssistant', { code: 'network', lastAnswerAt: '2026-03-18T05:30:00.000Z' })).title, 'Home Assistant does not answer');
    assert.deepEqual(look(withConnection('homeAssistant', { code: 'network', lastAnswerAt: '2026-03-18T05:58:00.000Z' })), { reasons: [], silent: ['Home Assistant'] });
  });
  test('at home where something else answers has a wrong address', () => {
    for (const code of ['format', 'not_found']) assert.equal(only(withConnection('homeAssistant', { code })).button, 'Check the address');
  });
  test('to an AI whose model was taken away needs another model', () => {
    assert.equal(only(withConnection('ai', { code: 'not_found' })).button, 'Choose a model');
  });
});

describe('a key that is missing', () => {
  test('is a reason only for a service that is chosen', () => {
    const none = Object.fromEntries(Object.keys(FINE.secrets).filter((name) => !name.startsWith('calendar.')).map((name) => [name, false]));
    const { title, text, to } = only({ secrets: { ...FINE.secrets, ...none } });
    assert.deepEqual([title, text, to], ['3 keys are missing', 'For Home Assistant, Google Routes and Anthropic. Until then the mirror does without them.', 'connections']);
  });
  test('of one service leads right there', () => {
    const { title, to } = only({ secrets: { ...FINE.secrets, 'routes.google': false } }, 'de');
    assert.deepEqual([title, to], ['Der Schlüssel für Google Routes fehlt', 'connections/googleRoutes']);
  });
  test('is none when nothing on the wall needs it', () => {
    const { tree } = FINE;
    const without = { ...tree, layouts: { ...tree.layouts, portrait: { ...tree.layouts.portrait, places: tree.layouts.portrait.places.filter(({ id }) => id !== 'ha_1') } } };
    assert.deepEqual(reasons({ tree: without, secrets: { ...FINE.secrets, homeAssistant: false } }), []);
    // A house check needs the same key, as soon as it has something to look at.
    const withCheck = (things) => ({ ...tree, modules: { ...tree.modules, ha_1: { type: 'house_check', config: { things } } } });
    assert.deepEqual(reasons({ tree: withCheck([]), secrets: { ...FINE.secrets, homeAssistant: false } }), []);
    assert.equal(only({ tree: withCheck([{ entityId: 'lock.haustuer', name: '' }]), secrets: { ...FINE.secrets, homeAssistant: false } }).to, 'connections/homeAssistant');
  });
});

describe('a calendar', () => {
  test('that was not read for a day is a reason, one that failed an hour ago is none', () => {
    const { title, text, to } = only(withSource('calendar_source_2', { code: 'network', lastSuccessAt: '2026-03-16T17:11:00.000Z' }));
    assert.equal(title, 'The mirror cannot read Schule 3b');
    assert.match(text, /^The server does not answer\. It was last read on Monday at \d\d:11\.$/);
    assert.equal(to, 'people/calendar_source_2');
    assert.deepEqual(reasons(withSource('calendar_source_2', { code: 'network', lastSuccessAt: '2026-03-18T05:11:00.000Z' })), []);
  });
  test('is not alone when the internet is away: several that are silent are one reason', () => {
    const silent = (sources) => sources.map((source) => (['calendar_source_1', 'calendar_source_2'].includes(source.id) ? { ...source, status: 'error', code: 'network', lastSuccessAt: '2026-03-16T17:11:00.000Z' } : source));
    const { title, text, to } = only({ calendars: { ...FINE.calendars, sources: silent(FINE.calendars.sources) } });
    assert.deepEqual([title, text, to], ['The mirror cannot read 2 calendars', 'Jonas Arbeit and Schule 3b. The server does not answer.', 'people']);
  });
  test('that is switched off is none', () => {
    assert.deepEqual(reasons({ ...withSource('calendar_source_2', { code: 'network', lastSuccessAt: null }), ...withTree(['/sources/calendar_source_2/enabled', false]) }), []);
  });
  test('without its link, for example after a backup file without keys', () => {
    const { title, text, to } = only({ secrets: { ...FINE.secrets, 'calendar.calendar_source_1': false, 'calendar.calendar_source_2': false } });
    assert.equal(title, 'The links of 2 calendars are missing');
    assert.match(text, /^Jonas Arbeit and Schule 3b\./);
    assert.match(to, /^people\/calendar_source_[12]$/);
  });
  test('without an owner', () => {
    const { title, setting } = only(withTree(['/household/calendarRoles/calendar_source_3', undefined]));
    assert.deepEqual([title, setting], ['Whose calendar is this?', '/household/calendarRoles/calendar_source_3']);
  });
});

describe('the place for the weather', () => {
  const atBerlin = (location, ...more) => withTree(['/modules/weather_1/config/lat', 52.52], ['/modules/weather_1/config/lon', 13.41], ['/modules/weather_1/config/location', location], ...more);
  test('has another name than its coordinates', () => {
    const { title, setting } = only(atBerlin('Bremen, Deutschland'));
    assert.deepEqual([title, setting], ['The weather may be for Berlin', '/modules/weather_1/config/location']);
    assert.equal(getAt(FINE.tree, setting), 'Bremen, Deutschland');
  });
  test('was never chosen, and the family lives somewhere else', () => {
    assert.equal(only(atBerlin('Berlin')).id, 'place');
    assert.deepEqual(reasons(atBerlin('Berlin', ['/household/home/address', 'Lindenweg 4, 10115 Berlin'])), []);
  });
  test('counts only while the weather hangs on the mirror', () => {
    const { tree } = atBerlin('Bremen, Deutschland');
    const without = { ...tree, layouts: { ...tree.layouts, portrait: { ...tree.layouts.portrait, places: tree.layouts.portrait.places.filter(({ id }) => id !== 'weather_1') } } };
    assert.deepEqual(reasons({ tree: without }), []);
  });
});

test('a new household sees what to do first: people, a calendar, the place for the weather', () => {
  const { tree } = withTree(['/modules/weather_1/config/lat', 52.52], ['/modules/weather_1/config/lon', 13.41], ['/modules/weather_1/config/location', 'Berlin'], ['/household/home/address', ''], ['/sources', []], ['/services/google/selectedCalendarIds', []], ['/household/members', []], ['/system/displayLocale', 'en']);
  const first = reasons({ tree, calendars: { calendars: [], sources: [], lastSyncedAt: null } });
  assert.deepEqual(first.map(({ id }) => id), ['people', 'calendar', 'place']);
  const withKeys = reasons({ tree, secrets: { ...FINE.secrets, 'routes.google': false }, calendars: { calendars: [], sources: [], lastSyncedAt: null } });
  assert.deepEqual(withKeys.map(({ id }) => id), ['people', 'calendar', 'place', 'keys'], 'and only then the key of a service');
});

test('a new mirror speaks English. The page says it in German, and only as long as the household is new', () => {
  const empty = [['/household/members', []], ['/sources', []], ['/services/google/selectedCalendarIds', []]];
  const inGerman = (...more) => reasonsOf({ ...FINE, ...withTree(...more), calendars: { calendars: [], sources: [], lastSyncedAt: null } }, TEXTS.de).reasons.filter(({ id }) => id === 'language');
  const [{ title, setting }] = inGerman(...empty, ['/system/displayLocale', 'en']);
  assert.deepEqual([title, setting], ['Der Spiegel spricht Englisch', '/system/displayLocale']);
  assert.deepEqual(inGerman(...empty, ['/system/displayLocale', 'de']), []);
  assert.deepEqual(inGerman(['/system/displayLocale', 'en']), [], 'a family may want it so');
});

test('a damaged file is said until somebody has seen it, and the one with the keys says what to do', () => {
  const copy = (name) => ({ name, kind: 'damaged', at: '2026-03-17T18:20:00.000Z' });
  const [settings, keys] = [copy('household.json.damaged-2026-03-17T18-20-00'), copy('secrets.json.damaged-2026-03-17T18-20-00')];
  assert.match(only({ copies: { oldCopies: [settings] } }).text, /the ones it had saved last/);
  const [first, ...others] = reasons({ copies: { oldCopies: [keys] }, secrets: {} });
  assert.match(first.text, /Load a backup file with keys/);
  assert.deepEqual(reasons({ copies: { oldCopies: [keys] }, hidden: [keys.name], secrets: {} }), others);
  assert.deepEqual(reasons({ copies: { oldCopies: [{ name: 'before-admin', kind: 'before', at: '2026-03-14T17:22:08.000Z' }] } }), [], 'the copy from before the update is no reason');
});

test('the notice about the keys goes when everything in use has its key again', () => {
  const oldCopies = [{ name: 'secrets.json.damaged-2026-03-17T18-20-00', kind: 'damaged', at: '2026-03-17T18:20:00.000Z' }];
  const isSaid = (change) => reasons({ copies: { oldCopies }, ...change }).some(({ id }) => id === 'damaged keys');
  assert.equal(isSaid({}), false);
  for (const name of ['homeAssistant', 'routes.google', 'google.clientSecret', 'calendar.calendar_source_1']) assert.ok(isSaid({ secrets: { ...FINE.secrets, [name]: false } }), name);
  assert.equal(isSaid({ secrets: { ...FINE.secrets, 'weather.openweathermap': false } }), false, 'nobody uses this one');
});

test('several files that were damaged together are one reason for the settings and one for the keys', () => {
  const copies = ['config', 'household', 'calendar-sources', 'secrets'].map((name) => ({ name: `${name}.json.damaged-2026-03-17T18-20-00`, kind: 'damaged', at: '2026-03-17T18:20:00.000Z' }));
  const all = reasons({ copies: { oldCopies: copies }, secrets: {} }).filter(({ hides }) => hides);
  assert.deepEqual(all.map(({ id, to }) => [id, to]), [['damaged keys', 'system/backup'], ['damaged settings', 'system/copies']]);
  assert.deepEqual(all.flatMap(({ hides }) => hides).sort(), copies.map(({ name }) => name).sort());
  const next = { ...copies[0], name: 'config.json.damaged-2026-03-18T05-20-00' };
  assert.deepEqual(only({ copies: { oldCopies: [next, ...copies] }, hidden: copies.map(({ name }) => name) }).hides, [next.name], 'another day is news again');
});

test('questions come last, and one is one', () => {
  assert.equal(only({ questions: 1 }).title, '1 question for you');
  assert.equal(reasons({ questions: 2, isPictureStill: true }).at(-1).to, 'brief');
});
