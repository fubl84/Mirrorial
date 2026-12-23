const test = require('node:test');
const assert = require('node:assert/strict');

const { planPolls, validUntil, withinBudget } = require('../src/live/pace');

const TZ = 'Europe/Berlin';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOON = Date.parse('2026-03-17T12:00:00+01:00');
const at = (time, day = '2026-03-17') => Date.parse(`${day}T${time}:00+01:00`);

const lookup = (kind, eventAt, params = {}) => ({ key: `${kind}:x`, entryId: 'x', kind, eventAt, params });
const isDue = (question, now, seen) => planPolls({
  lookups: [question], state: seen ? { [question.key]: seen } : {}, now, timeZone: TZ,
}).length === 1;

// How many minutes lie between two polls when the event is `before` away. null = nobody asks.
const intervalOf = (kind, before, params) => {
  const question = lookup(kind, NOON + before, params);
  if (!isDue(question, NOON)) {
    return null;
  }
  const isDueAfter = (minutes) => isDue(question, NOON, { answeredAt: NOON - (minutes * MIN), value: { status: 'live', value: {} } });
  return [3, 5, 10, 15, 20, 30, 60, 120, 180, 720, 1440].find((minutes) => isDueAfter(minutes) && !isDueAfter(minutes - 1)) ?? 'once';
};

const ARRIVES = { arriveBy: NOON + HOUR };

[
  ['train', {}, [[49, null], [25, null], [24, 120], [7, 120], [6, 30], [2.5, 30], [2, 10], [0.6, 10], [0.5, 3], [0, 3]]],
  ['flight', {}, [[49, null], [48, 720], [25, 720], [24, 180], [7, 180], [6, 60], [2.5, 60], [2, 20], [0.5, 20], [0, 20]]],
  ['route', { mode: 'public_transport' }, [[25, null], [24, 180], [4, 180], [3, 20], [1.5, 20], [1, 5], [0.2, 5]]],
  ['route', {}, [[25, null], [24, 180], [3, 20], [1, 5]]],
  ['route', { mode: 'car' }, [[25, null], [11, 'once'], [4, 'once'], [3, 30], [2, 30], [1.5, 10], [0.2, 10]]],
  ['route', { mode: 'walk' }, [[25, null], [11, 'once'], [1, 'once']]],
  ['route', { mode: 'bike' }, [[25, null], [11, 'once'], [1, 'once']]],
].forEach(([kind, params, cells]) => {
  test(`pace of ${kind} ${params.mode || ''}: ${cells.map(([hours, minutes]) => `${hours} h ${minutes}`).join(', ')}`, () => {
    cells.forEach(([hours, minutes]) => assert.equal(intervalOf(kind, hours * HOUR, params), minutes, `${hours} hours before`));
  });
});

test('after the start: a train is watched for 15 minutes, then until it arrives', () => {
  assert.equal(intervalOf('train', -15 * MIN, ARRIVES), 3);
  assert.equal(intervalOf('train', -16 * MIN, ARRIVES), 10);
  assert.equal(intervalOf('flight', -16 * MIN, ARRIVES), 60);
  assert.equal(intervalOf('train', -16 * MIN, { arriveBy: NOON - MIN }), null);
  assert.equal(intervalOf('route', -MIN, ARRIVES), null);
});

test('a late train is watched until it is really there', () => {
  const question = lookup('train', NOON - (2 * HOUR), { arriveBy: NOON - (10 * MIN) });
  const seen = (minutes) => ({ answeredAt: NOON - (10 * MIN), value: { status: 'live', value: { arriveDelayMinutes: minutes } } });
  assert.equal(isDue(question, NOON, seen(25)), true);
  assert.equal(isDue(question, NOON, seen(5)), false);
});

test('weather every hour, warnings every 15 minutes, holidays once a day', () => {
  assert.equal(intervalOf('hours', 0), 60);
  assert.equal(intervalOf('alerts', 0), 15);
  assert.equal(intervalOf('holidays', 0), 1440);
});

test('a drive for tomorrow is asked for in the evening before, not earlier', () => {
  const drive = lookup('route', at('08:00', '2026-03-18'), { mode: 'car' });
  assert.equal(isDue(drive, at('16:59')), false);
  assert.equal(isDue(drive, at('17:00')), true);
});

test('at night nothing is asked, unless something starts within four hours', () => {
  const weather = lookup('hours', 0);
  const early = lookup('route', at('08:00'), { mode: 'public_transport' });
  const due = (time, lookups) => planPolls({ lookups, state: {}, now: at(time), timeZone: TZ }).map(({ kind }) => kind);
  assert.deepEqual(due('03:00', [weather, early]), []);
  assert.deepEqual(due('04:00', [weather, early]), ['hours', 'route']);
  assert.deepEqual(due('04:59', [weather]), []);
  assert.deepEqual(due('05:00', [weather]), ['hours']);
});

test('the lookup that waited longest comes first', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((key) => ({ ...lookup('train', NOON + HOUR), key }));
  const state = { a: { triedAt: NOON - MIN }, b: { triedAt: NOON - (5 * MIN) } };
  assert.deepEqual(planPolls({ lookups: [a, b, c], state, now: NOON, timeZone: TZ }).map(({ key }) => key), ['c', 'b', 'a']);
});

test('an answer counts for two intervals, at least 6 and at most 70 minutes, the weather for 3 hours', () => {
  const minutes = (kind, before, params) => (validUntil(lookup(kind, NOON + before, params), NOON) - NOON) / MIN;
  assert.equal(minutes('train', 20 * MIN), 6);
  assert.equal(minutes('train', HOUR), 20);
  assert.equal(minutes('train', 10 * HOUR), 70);
  assert.equal(minutes('route', 10 * HOUR, { mode: 'car' }), 70);
  assert.equal(minutes('train', -3 * HOUR, { arriveBy: NOON - MIN }), 20, 'a late train under way');
  assert.equal(minutes('train', -10 * MIN, ARRIVES), 20, 'soon it is asked for every 10 minutes only');
  assert.equal(minutes('flight', 10 * MIN, ARRIVES), 70, 'and a plane once an hour');
  assert.equal(minutes('alerts', 0), 30);
  assert.equal(minutes('hours', 0), 180);
  assert.equal(minutes('holidays', 0), 2880, 'asked once a day, so it has to last longer than a day');
});

test('from 80 % of the daily limit on only the next two hours count, at 100 % nothing', () => {
  const may = (calls, before) => withinBudget({ calls, cap: 100, eventAt: NOON + before, now: NOON });
  assert.equal(may(79, 10 * HOUR), true);
  assert.equal(may(80, 10 * HOUR), false);
  assert.equal(may(80, 2 * HOUR), true);
  assert.equal(may(99, HOUR), true);
  assert.equal(may(100, HOUR), false);
});
