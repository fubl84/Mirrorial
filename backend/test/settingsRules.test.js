const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeHousehold } = require('../src/config/household');
const { normalizeCalendarSource } = require('../src/calendar/source');
const { SECTIONS } = require('../src/settings/sections');

// A save that is accepted is stored just as it was sent. The household and the calendars have readers of their own, and what
// these would change is refused by the table of the settings before.

const { sections } = require('./fixtures/contract/settings.json');

const READERS = {
  people: ({ household, ...near }) => ({ ...near, household: normalizeHousehold(household) }),
  calendars: ({ sources, ...rest }) => ({ ...rest, sources: sources.map(normalizeCalendarSource) }),
};
const ODD = [
  '', ' ', ' x ', 'x', 0, 1, -1, 1.5, null, true, false, [], {}, [''], ['x', 'x'], ['a@b.example', 'a@b.example'], ['A@B.example'], 'A@B.example', '#fff', '2020-01-01',
  'info', 'ignore', 'auto', 'caldav', { latitude: 1, longitude: 2 }, { latitude: 91, longitude: 2 },
];

const placesIn = (value, keys = []) => [
  ...(keys.length ? [keys] : []),
  ...(value && typeof value === 'object' ? Object.entries(value).flatMap(([key, each]) => placesIn(each, [...keys, key])) : []),
];
const withOdd = (value, keys, odd) => {
  const copy = structuredClone(value);
  keys.slice(0, -1).reduce((part, key) => part[key], copy)[keys.at(-1)] = odd;
  return copy;
};

for (const [name, reader] of Object.entries(READERS)) {
  test(`what can be saved in "${name}" reads back as it was sent, at every place`, () => {
    const { value } = sections[name];
    let accepted = 0;
    for (const keys of placesIn(value)) {
      for (const odd of ODD) {
        const sent = withOdd(value, keys, odd);
        if (SECTIONS[name].problems(sent, '').length) continue;
        accepted += 1;
        assert.deepEqual(SECTIONS[name].read(reader(sent)), sent, `${keys.join('/')} = ${JSON.stringify(odd)}`);
      }
    }
    assert.ok(accepted > 100, `${accepted} were tried`);
  });
}

test('the same address twice is said at the second one', () => {
  const { value } = sections.calendars;
  const sent = { ...value, sources: [{ ...value.sources[0], ownerEmails: ['jonas@example.org', 'jonas@example.org'] }] };
  assert.deepEqual(SECTIONS.calendars.problems(sent, '').map(({ path, code }) => `${path} ${code}`), [`/sources/${value.sources[0].id}/ownerEmails/1 twice`]);
});
