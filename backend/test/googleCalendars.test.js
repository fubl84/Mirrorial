const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGoogleCalendarErrorSource, createGoogleCalendars } = require('../src/google/calendars');

// Which calendars of the Google account the mirror reads. Google is a list and no entries here.

const ACCOUNT = [{ id: 'jonas@example.com', summary: 'Jonas', primary: true }, { id: 'familie@group.calendar.google.com', summary: 'Familie' }];
const LINK = { id: 'calendar_1', summary: 'Schule 3b', sourceId: 'calendar_1' };

//   chosenMeanwhile  what somebody chooses while Google is asked
const read = async ({ selected, known, chosenMeanwhile = selected }) => {
  const calendarsWith = (selectedCalendarIds) => ({ services: { google: { selectedCalendarIds } } });
  let chosen = selected;
  const saves = [];
  const { fetchGoogleCalendarBundle } = createGoogleCalendars({
    readConfig: async () => ({ services: { context: {}, google: { selectedCalendarIds: selected } } }),
    settings: {
      commit: async (change, options) => {
        const { values } = change({ values: { calendars: calendarsWith(chosenMeanwhile) } });
        chosen = values.calendars.services.google.selectedCalendarIds;
        saves.push(options);
        return { values };
      },
    },
    withGoogleClient: async () => ({ account: { email: '' }, client: { request: async ({ url }) => ({ data: { items: url.endsWith('/calendarList') ? ACCOUNT : [] } }) } }),
  });
  const { selectedCalendarIds } = await fetchGoogleCalendarBundle({ calendars: known });
  assert.deepEqual(chosen, selectedCalendarIds);
  return { selectedCalendarIds, saves };
};

test('the main calendar is chosen when the account is new', async () => {
  for (const known of [[], [LINK]]) {
    assert.deepEqual(await read({ selected: [], known }), { selectedCalendarIds: ['jonas@example.com'], saves: [{ isQuiet: true }] });
  }
});

test('the last calendar can be switched off, and nobody switches it on again', async () => {
  assert.deepEqual(await read({ selected: [], known: [LINK, ...ACCOUNT] }), { selectedCalendarIds: [], saves: [] });
});

test('an account that comes back keeps its choice, and another one gets its main calendar', async () => {
  assert.deepEqual(await read({ selected: ['familie@group.calendar.google.com'], known: [] }), { selectedCalendarIds: ['familie@group.calendar.google.com'], saves: [] });
  assert.deepEqual((await read({ selected: ['lena@example.com'], known: [] })).selectedCalendarIds, ['lena@example.com', 'jonas@example.com']);
});

test('another account gets its main calendar, also when the names of the last one are still known', async () => {
  const known = [LINK, { id: 'lena@example.com', summary: 'Lena' }];
  assert.deepEqual((await read({ selected: ['lena@example.com'], known })).selectedCalendarIds, ['lena@example.com', 'jonas@example.com']);
});

test('what somebody chooses while Google is asked stays chosen', async () => {
  const { selectedCalendarIds } = await read({ selected: [], known: [], chosenMeanwhile: ['familie@group.calendar.google.com'] });
  assert.deepEqual(selectedCalendarIds, ['familie@group.calendar.google.com', 'jonas@example.com']);
});

test('what went wrong at Google has a code for the page', () => {
  const codeOf = (error) => buildGoogleCalendarErrorSource(error).code;
  assert.equal(codeOf({ code: 'GOOGLE_RECONNECT_REQUIRED' }), 'signed_out');
  assert.equal(codeOf({ response: { data: { error: 'invalid_grant' } } }), 'signed_out');
  assert.equal(codeOf({ response: { status: 403 } }), 'auth');
  assert.equal(codeOf(Object.assign(new Error('no network'), { code: 'ENOTFOUND' })), 'network');
});
