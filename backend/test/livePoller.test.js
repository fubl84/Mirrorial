const test = require('node:test');
const assert = require('node:assert/strict');

const { createProviders } = require('../src/live');
const { ProviderError } = require('../src/live/errors');
const { createPoller } = require('../src/live/poller');
const { fakeHttp, fakeStore } = require('./helpers/live');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const NOON = Date.parse('2026-03-17T12:00:00+01:00');

const train = (number, eventAt, params = {}) => ({ key: `train:${number}`, entryId: number, kind: 'train', eventAt, params: { number, ...params } });
const drive = (id, eventAt, params = {}) => ({ key: `route:${id}`, entryId: id, kind: 'route', eventAt, params: { mode: 'car', to: id, ...params } });
const late = (delayMinutes) => ({ status: 'live', value: { delayMinutes } });
const takes = (minutes, status = 'live') => ({ status, value: { mode: 'car', minutes } });
const failure = (kind, options) => new ProviderError(kind, `${kind} happened`, options);

// A source whose answer can be changed while the test runs. Every fetch is one request.
const fakeSource = (id, answer, options = {}) => {
  const source = {
    id,
    kinds: ['train', 'route', 'hours'],
    secret: null,
    dailyCap: 100,
    attribution: null,
    answer,
    asked: [],
    typedKey: null,
    isOff: false,
    key: () => (source.isOff ? null : source.typedKey),
    isStored: () => source.typedKey !== null,
    covers: ({ kind }) => source.kinds.includes(kind),
    example: (now) => train('example', now + HOUR),
    fetch: async (lookup, { onRequest, signal, now }) => {
      onRequest();
      source.asked.push(lookup.key);
      const result = typeof source.answer === 'function' ? await source.answer(lookup, { signal, now }) : source.answer;
      if (result instanceof Error) {
        throw result;
      }
      return result;
    },
    ...options,
  };
  return source;
};

const setup = (providers, { store = fakeStore(), at = NOON } = {}) => {
  const clock = { now: at };
  const logged = [];
  const poller = createPoller({ providers, store, now: () => clock.now, timeZone: () => 'Europe/Berlin', log: (line) => logged.push(line) });
  // Lets the minutes pass the way the server does.
  const wait = async (minutes) => {
    for (let passed = 0; passed < minutes; passed += 1) {
      clock.now += MIN;
      await poller.tick();
    }
  };
  return { poller, clock, store, logged, wait };
};

test('an answer becomes a live value with its source and its time', async () => {
  const { poller } = setup([fakeSource('a', { ...late(12), approximate: true })]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  assert.deepEqual(poller.values(), {});
  await poller.tick();
  assert.deepEqual(poller.values(), {
    'train:ICE 905': {
      key: 'train:ICE 905', status: 'live', approximate: true, source: 'a', observedAt: NOON, validUntil: NOON + (20 * MIN), value: { delayMinutes: 12 },
    },
  });
});

test('a source is asked at the pace of the event, not every minute', async () => {
  const source = fakeSource('a', late(0));
  const { poller, wait } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + (2 * HOUR))]);
  await poller.tick();
  await wait(29);
  assert.equal(source.asked.length, 3, 'at 12:00, 12:10 and 12:20');
});

test('a delay that a source tells every time never disappears, from six hours before until the train or the plane is there', async () => {
  const [leaves, arrives] = [NOON + (6 * HOUR), NOON + (9 * HOUR)];
  for (const [kind, delay] of [['train', 25], ['flight', 40]]) {
    const { poller, clock } = setup([fakeSource('a', late(delay), { kinds: [kind] })]);
    poller.setLookups([{ ...train('X 1', leaves, { arriveBy: arrives }), kind }]);
    await poller.tick();
    const gone = [];
    for (; clock.now < arrives + (delay * MIN); await poller.tick()) {
      clock.now += MIN;
      if (!poller.values()['train:X 1']) gone.push(`${(clock.now - leaves) / MIN} min after the start`);
    }
    assert.deepEqual(gone, [], kind);
  }
});

test('a day with a train there, a late train back and a bus to the station does not use up the requests of the day', async () => {
  const at = (time) => Date.parse(`2026-03-17T${time}:00+01:00`);
  const iso = (ms) => new Date(ms).toISOString();
  const place = (lat) => ({ lat, lon: 10 });
  const trips = { 'ICE 905': ['08:36', '10:22'], 'ICE 802': ['17:38', '19:26'] };
  const http = fakeHttp((url, { params }) => {
    if (url.endsWith('/plan')) return { direct: [], itineraries: [{ startTime: iso(at('08:00')), endTime: params.time, legs: [{ mode: 'BUS', displayName: '4', realTime: true, from: { departure: iso(at('08:05')) } }] }] };
    if (url.endsWith('/trip')) return { legs: [{ intermediateStops: [], to: { name: 'Hbf', scheduledArrival: iso(at(trips[params.tripId][1])), arrival: iso(at(trips[params.tripId][1]) + (48 * MIN)) } }] };
    return { stopTimes: Object.entries(trips).map(([number, [leaves]]) => ({ displayName: number, tripId: number, realTime: true, place: { scheduledDeparture: iso(at(leaves)), departure: iso(at(leaves) + (10 * MIN)) } })) };
  });
  const { poller, clock, wait } = setup(createProviders({ http, secrets: () => ({}), services: () => ({}) }), { at: at('05:00') });
  const lookups = Object.entries(trips).map(([number, [leaves, arrives]]) => train(number, at(leaves), { from: place(53), to: 'Hbf', arriveBy: at(arrives) }));
  poller.setLookups([...lookups, { ...drive('station', at('08:36'), { mode: 'public_transport', from: place(53), to: place(54), arriveBy: at('08:26') }) }]);
  await wait((at('20:13') - clock.now) / MIN);
  assert.equal(poller.values()['train:ICE 802'].value.arriveDelayMinutes, 48);
  assert.equal(poller.sources().find(({ id }) => id === 'transitous').state, 'works');
});

test('a source that is down is asked again after 5, 15 and then every 60 minutes, and says so', async () => {
  const askedAt = [];
  const source = fakeSource('a', (lookup, { now }) => { askedAt.push((now - NOON) / MIN); return failure('network'); });
  const { poller, wait, logged } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + (3 * HOUR))]);
  await poller.tick();
  await wait(150);
  assert.deepEqual(askedAt, [0, 5, 20, 80, 140]);
  assert.equal(logged[0], '[live] a: network, network happened');
});

test('while a source is down its last value counts until it is out of date', async () => {
  const source = fakeSource('a', late(12));
  const { poller, wait } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  source.answer = failure('network');
  await wait(19);
  assert.equal(poller.values()['train:ICE 905'].value.delayMinutes, 12);
  await wait(1);
  assert.deepEqual(poller.values(), {});
});

test('a source that cannot be read any more counts as down, and the log shows what it said', async () => {
  const source = fakeSource('a', failure('format', { sample: '<html>maintenance' }));
  const { poller, wait, logged } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  await wait(4);
  assert.equal(source.asked.length, 1);
  assert.match(logged[0], /<html>maintenance/);
});

test('one lookup that always fails does not keep the others from being asked', async () => {
  const source = fakeSource('a', ({ key }) => (key === 'train:BAD 1' ? failure('network') : late(3)));
  const { poller, wait } = setup([source]);
  poller.setLookups([train('BAD 1', NOON + HOUR), train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  await wait(5);
  assert.equal(poller.values()['train:ICE 905'].value.delayMinutes, 3);
});

test('a lookup that cannot be handled is logged once, and the others are asked', async () => {
  const source = fakeSource('a', late(3), {
    covers: ({ key, kind }) => { if (key === 'train:BAD 1') throw new Error('no station'); return source.kinds.includes(kind); },
  });
  const { poller, wait, logged } = setup([source]);
  const lookups = [drive('auto', NOON + HOUR, { mode: 'auto' }), train('BAD 1', NOON + HOUR), train('ICE 905', NOON + HOUR)];
  poller.setLookups(lookups);
  assert.equal(poller.sources()[0].nextPollAt, NOON);
  await poller.tick();
  poller.setLookups(lookups);
  await wait(10);
  assert.deepEqual(source.asked, ['train:ICE 905', 'train:ICE 905']);
  assert.equal(poller.values()['train:ICE 905'].value.delayMinutes, 3);
  assert.deepEqual(logged.map((line) => line.split(': ')[0]), ['[live] route:auto', '[live] train:BAD 1']);
});

test('a refused key: the next source is asked at once, and the first one again only with another key', async () => {
  const first = fakeSource('first', failure('auth'), { secret: {}, typedKey: 'old-key' });
  const second = fakeSource('second', takes(40));
  const { poller, wait, store } = setup([first, second]);
  poller.setLookups([drive('x', NOON + HOUR)]);
  await poller.tick();
  assert.equal(poller.values()['route:x'].source, 'second');
  await wait(20);
  assert.equal(first.asked.length, 1);
  assert.equal(poller.sources()[0].state, 'key_refused');
  assert.doesNotMatch(store.text, /old-key/);

  first.typedKey = 'new-key';
  first.answer = takes(45);
  await wait(10);
  assert.equal(poller.values()['route:x'].source, 'first');
  assert.equal(poller.sources()[0].state, 'works');
});

test('a key that is saved while the old one is being refused is not refused with it', async () => {
  const source = fakeSource('a', () => {
    if (source.typedKey === 'old-key') {
      source.typedKey = 'new-key';
      return failure('auth');
    }
    return takes(45);
  }, { secret: {}, typedKey: 'old-key' });
  const { poller } = setup([source]);
  poller.setLookups([drive('x', NOON + HOUR)]);
  await poller.tick();
  assert.equal(poller.values()['route:x'].value.minutes, 45);
});

test('a source without a key that refuses us is not given up for ever', async () => {
  const source = fakeSource('a', failure('auth'));
  const { poller, wait } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + (3 * HOUR))]);
  await poller.tick();
  await wait(59);
  assert.equal(source.asked.length, 1);
  await wait(1);
  assert.equal(source.asked.length, 2);
});

test('"too many requests" is a wait of an hour, or as long as the source says', async () => {
  for (const [retryAfterMs, minutes] of [[30 * 1000, 60], [90 * MIN, 90]]) {
    const source = fakeSource('a', failure('limit', { retryAfterMs }));
    const { poller, wait } = setup([source]);
    poller.setLookups([train('ICE 905', NOON + (3 * HOUR))]);
    await poller.tick();
    await wait(minutes - 1);
    assert.equal(source.asked.length, 1);
    assert.equal(poller.sources()[0].state, 'waiting');
    await wait(1);
    assert.equal(source.asked.length, 2);
  }
});

test('an unknown number is asked once per source, until the entry changes', async () => {
  const first = fakeSource('first', failure('not_found'));
  const second = fakeSource('second', failure('not_found'));
  const { poller, wait } = setup([first, second]);
  poller.setLookups([train('ICE 9', NOON + HOUR)]);
  await poller.tick();
  await wait(30);
  assert.deepEqual([first.asked.length, second.asked.length], [1, 1]);
  assert.equal(poller.sources()[0].state, 'works');

  poller.setLookups([train('ICE 9', NOON + (2 * HOUR))]);
  await wait(1);
  assert.equal(first.asked.length, 2);
});

test('the first source is asked first, and is not replaced by the next one while its answer still counts', async () => {
  const first = fakeSource('first', takes(45));
  const second = fakeSource('second', takes(30, 'scheduled'));
  const { poller, wait } = setup([first, second]);
  poller.setLookups([drive('x', NOON + (80 * MIN))]);
  await poller.tick();
  first.answer = failure('network');
  await wait(19);
  assert.equal(poller.values()['route:x'].source, 'first');
  assert.equal(second.asked.length, 0);
  await wait(1);
  assert.equal(poller.values()['route:x'].source, 'second');
});

test('a way that is out of date stays as the plan until the event, a delay does not', async () => {
  const source = fakeSource('a', ({ kind }) => (kind === 'route' ? takes(25) : late(12)));
  const { poller, wait } = setup([source]);
  poller.setLookups([drive('x', NOON + HOUR), train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  source.answer = failure('network');
  await wait(30);
  const values = poller.values();
  assert.deepEqual(Object.keys(values), ['route:x']);
  assert.equal(values['route:x'].status, 'scheduled');
  assert.equal(values['route:x'].value.minutes, 25);
  await wait(30);
  assert.deepEqual(poller.values(), {});
});

test('a way that may not be kept is gone when it is out of date, also from the disk', async () => {
  const source = fakeSource('a', takes(25), { keepsPlan: false });
  const { poller, wait, store } = setup([source]);
  poller.setLookups([drive('x', NOON + HOUR)]);
  await poller.tick();
  assert.match(store.text, /"minutes":25/);
  source.answer = failure('network');
  await wait(20);
  assert.deepEqual(poller.values(), {});
  assert.doesNotMatch(store.text, /"minutes":25/);
});

test('when the appointment moves or gets another place, the old way is worth nothing', async () => {
  const source = fakeSource('a', takes(25));
  const { poller } = setup([source]);
  const askFor = async (lookup) => { poller.setLookups([lookup]); await poller.tick(); return source.asked.length; };
  assert.equal(await askFor(drive('x', NOON + HOUR)), 1);
  assert.equal(await askFor(drive('x', NOON + HOUR)), 1, 'the same question again');
  poller.setLookups([drive('x', NOON + HOUR, { to: 'elsewhere' })]);
  assert.deepEqual(poller.values(), {});
  assert.equal(await askFor(drive('x', NOON + HOUR, { to: 'elsewhere' })), 2);
  assert.equal(await askFor(drive('x', NOON + (90 * MIN), { to: 'elsewhere' })), 3);
});

test('an answer that arrives after the question was changed is dropped', async () => {
  let release;
  const source = fakeSource('a', () => new Promise((resolve) => { release = resolve; }));
  const { poller } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  const round = poller.tick();
  poller.setLookups([train('ICE 905', NOON + (2 * HOUR))]);
  release(late(12));
  await round;
  assert.deepEqual(poller.values(), {});
});

test('a round that takes longer than a minute is not started twice', async () => {
  let release;
  const source = fakeSource('a', () => new Promise((resolve) => { release = resolve; }));
  const { poller } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  const rounds = [poller.tick(), poller.tick()];
  release(late(12));
  await Promise.all(rounds);
  assert.equal(source.asked.length, 1);
});

test('a source that hangs is given up after ten seconds', async (t) => {
  t.mock.method(AbortSignal, 'timeout', (ms) => (ms === 10000 ? AbortSignal.abort() : new AbortController().signal));
  const hangs = (lookup, { signal }) => new Promise((resolve, reject) => {
    if (signal.aborted) reject(failure('network'));
  });
  const { poller } = setup([fakeSource('a', hangs)]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  assert.equal(poller.sources()[0].state, 'waiting');
});

test('the daily limit: from 80 % on only what happens within two hours, then nothing until midnight', async () => {
  const source = fakeSource('a', late(0), { dailyCap: 10 });
  const { poller, wait, clock } = setup([source]);
  const soon = Array.from({ length: 12 }, (_, index) => train(`ICE ${index}`, NOON + HOUR));
  poller.setLookups(soon.slice(0, 8));
  await poller.tick();
  poller.setLookups([train('ICE 700', NOON + (10 * HOUR)), ...soon.slice(8)]);
  await wait(1);
  assert.equal(source.asked.length, 10);
  assert.equal(source.asked.includes('train:ICE 700'), false);
  assert.equal(poller.sources()[0].state, 'daily_limit');

  clock.now = Date.parse('2026-03-18T00:00:00+01:00');
  poller.setLookups([train('ICE 800', clock.now + HOUR)]);
  await poller.tick();
  assert.equal(source.asked.length, 11);
  assert.equal(poller.sources()[0].callsToday, 1);
});

test('a restart loses neither the count, nor the answers, nor a refused key', async () => {
  const refused = fakeSource('refused', failure('auth'), { secret: {}, typedKey: 'k', kinds: ['route'] });
  const source = fakeSource('a', late(12));
  const lookups = [train('ICE 905', NOON + HOUR), drive('x', NOON + HOUR)];
  const before = setup([refused, source]);
  before.poller.setLookups(lookups);
  await before.poller.tick();

  const after = setup([refused, source], { store: before.store, at: NOON + (2 * MIN) });
  assert.equal(after.poller.values()['train:ICE 905'].value.delayMinutes, 12);
  after.poller.setLookups(lookups);
  await after.poller.tick();
  assert.equal(source.asked.length, 2);
  assert.equal(refused.asked.length, 1);
  assert.deepEqual(after.poller.sources().map(({ callsToday }) => callsToday), [1, 2]);
});

test('a detail that is not known does not make it another question after a restart', async () => {
  const source = fakeSource('a', late(12));
  const lookups = [train('ICE 905', NOON + HOUR, { to: undefined })];
  const before = setup([source]);
  before.poller.setLookups(lookups);
  await before.poller.tick();
  const after = setup([source], { store: before.store });
  after.poller.setLookups(lookups);
  assert.equal(after.poller.values()['train:ICE 905'].value.delayMinutes, 12);
});

test('the list of sources for the admin', async () => {
  const keyless = fakeSource('keyless', late(0), { attribution: { text: 'Volunteers', url: 'https://example.org' } });
  const keyed = fakeSource('keyed', late(0), { secret: {} });
  const { poller, clock } = setup([keyed, keyless]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  assert.deepEqual(poller.sources().map(({ id, key, state, nextPollAt }) => [id, key, state, nextPollAt]), [
    ['keyed', 'missing', 'not_asked', null], ['keyless', 'none', 'not_asked', NOON],
  ]);
  await poller.tick();
  clock.now += MIN;
  assert.deepEqual(poller.sources()[1], {
    id: 'keyless', kinds: keyless.kinds, attribution: keyless.attribution, key: 'none', state: 'works',
    lastAnswerAt: NOON, nextPollAt: NOON + (10 * MIN), error: null, callsToday: 1, dailyCap: 100,
  });
});

test('a source whose key is stored but which is switched off says so, is not asked, and its key is not refused', async () => {
  const source = fakeSource('a', late(0), { secret: {}, typedKey: 'k', isOff: true });
  const { poller } = setup([source]);
  poller.setLookups([train('ICE 905', NOON + HOUR)]);
  await poller.tick();
  assert.equal(poller.sources()[0].key, 'switched_off');
  assert.deepEqual(await poller.test('a'), { works: false, error: 'switched_off', answer: null });
  assert.deepEqual(source.asked, []);
  source.isOff = false;
  assert.equal(poller.sources()[0].key, 'set');
});

test('"Test now" says what happened, ends a refusal, and counts', async () => {
  const source = fakeSource('a', failure('auth'), { secret: {}, typedKey: 'k' });
  const { poller } = setup([source]);
  assert.deepEqual(await poller.test('a'), { works: false, error: 'auth', answer: null });
  assert.equal(poller.sources()[0].state, 'key_refused');
  source.answer = failure('not_found');
  assert.equal((await poller.test('a')).works, true, 'the source answered, it only does not know the example');
  source.answer = late(4);
  assert.deepEqual(await poller.test('a'), { works: true, error: null, answer: late(4) });
  assert.equal(poller.sources()[0].state, 'works');
  assert.equal(poller.sources()[0].callsToday, 3);
  source.typedKey = null;
  assert.equal((await poller.test('a')).works, false);
  assert.equal(source.asked.length, 3, 'nothing to test without a key');
  assert.equal(await poller.test('nobody'), null);
});

test('an answer in a new format is logged with its beginning, without the key', async () => {
  const secrets = { transport: { apiKey: 'flight-key' } };
  const services = { transport: { enabled: true, provider: 'aviationstack' } };
  // The key stands across the place where the sample is cut.
  const http = fakeHttp({ text: 'x'.repeat(170), access_key: 'flight-key', more: 'x'.repeat(500) });
  const { poller, logged } = setup(createProviders({ http, secrets: () => secrets, services: () => services }));
  poller.setLookups([{ key: 'flight:LH 400', entryId: 'x', kind: 'flight', eventAt: NOON + HOUR, params: { number: 'LH 400' } }]);
  await poller.tick();
  assert.equal(logged.length, 1);
  assert.match(logged[0], /^\[live\] aviationStack: format, .*: \{"text":"xxx/);
  assert.doesNotMatch(logged[0], /fligh/);
  assert.ok(logged[0].length < 350);
});
