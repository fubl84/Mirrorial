const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createLine } = require('../src/phones/line');

// How the mirror holds the line to a relay that is not as it should be. Time, pauses and the relay are of the test.

const MINUTE = 60_000;

const over = (signal) => new Promise((resolve) => {
  if (signal.aborted) resolve();
  signal.addEventListener('abort', resolve);
});
const waitFor = async (signal) => {
  await over(signal);
  throw signal.reason;
};

//   answers  { [path]: (body, options, world) => json or throws }
//   -> world: { time, isSure, pauses, asked, line, list, receipts, letters }. After `pauses` pauses the line rests
const start = (t, answers = {}, { rests = 8, isSure = true, phones = [] } = {}) => {
  const world = { time: Date.parse('2026-03-18T06:00:00Z'), isSure, pauses: [], asked: [], list: { phones, slot: null, slotEnds: null }, receipts: [], taken: [], states: [] };
  const usual = {
    '/1/hello': () => ({ question: 'q' }),
    '/1/login': () => ({ session: 's' }),
    '/1/phones': () => ({}),
    '/1/letters': ({ wait }, { signal }) => (wait ? waitFor(signal) : { letters: [] }),
  };
  const post = async (relay, path, text, options) => {
    const body = JSON.parse(text);
    world.asked.push({ path, body });
    const answer = await (answers[path] ?? usual[path])(body, options, world);
    return typeof answer === 'number' ? { status: answer, json: {} } : { status: 200, json: answer };
  };
  const pause = async (ms, signal) => {
    world.pauses.push(ms);
    world.states.push(world.line?.status().state);
    world.time += ms;
    if (world.pauses.length >= rests) await over(signal);
  };
  world.line = createLine({
    relay: 'https://notes.example.org',
    word: 'w',
    keys: { address: 'a', signKey: 'k', sealKey: 'l', sign: async () => 'signature', sealer: {} },
    letterbox: { receipts: () => world.receipts, take: async ({ id }) => { world.taken.push(id); return id.startsWith('bad') ? 'signature' : ''; } },
    getList: () => world.list,
    onPair: async () => 'no code is open',
    isClockSure: () => world.isSure,
    post,
    pause,
    now: () => world.time,
  });
  t.after(() => world.line.end());
  return world;
};
const until = async (isSo) => {
  for (let tries = 0; tries < 2000; tries += 1) {
    if (isSo()) return;
    await new Promise((resolve) => { setImmediate(resolve); });
  }
  throw new Error(`It did not happen: ${isSo}`);
};
const rested = (world, count = 8) => until(() => world.pauses.length >= count);
const letterOf = (id) => ({ id, kind: 'note', body: '{}', signature: '' });

test('the pauses grow while there is no answer, up to five minutes, and all of it begins again after an answer', async (t) => {
  let isThere = false;
  const world = start(t, {
    '/1/hello': () => {
      if (!isThere) throw new Error('nobody');
      return { question: 'q' };
    },
  }, { rests: 9 });
  await rested(world, 9);
  world.pauses.forEach((ms, count) => {
    const most = Math.min(5 * MINUTE, 5000 * 2 ** count);
    assert.ok(ms <= most && ms >= most * 0.8, `${count}: ${ms}`);
  });
  assert.equal(world.line.status().state, 'silent');
  assert.equal(world.line.status().answered, null);
  isThere = true;
  world.line.look();
  await until(() => world.line.status().state === 'works');
  assert.equal(world.line.status().answered, world.time);
});

test('without the right time it asks nothing', async (t) => {
  const world = start(t, {}, { rests: 3, isSure: false });
  await rested(world, 3);
  assert.deepEqual([world.asked, world.line.status()], [[], { state: 'clock', answered: null }]);
  world.isSure = true;
  world.line.look();
  await until(() => world.line.status().state === 'works');
});

test('a mirror that the relay does not take says so, and goes on asking', async (t) => {
  const world = start(t, { '/1/login': () => 403 }, { rests: 3 });
  await rested(world, 3);
  assert.equal(world.line.status().state, 'refused');
  assert.equal(world.asked.filter(({ path }) => path === '/1/hello').length, 3);
});

test('what has to be deleted at a relay that does not answer: nothing, unless this mirror has been in', async (t) => {
  const nobody = () => { throw new Error('nobody'); };
  const never = start(t, { '/1/hello': nobody }, { rests: 1 });
  await rested(never, 1);
  assert.equal(await never.line.end({ isForGood: true }), true);
  const before = start(t, { '/1/hello': nobody }, { rests: 1, phones: [['id', 'key']] });
  await rested(before, 1);
  assert.equal(await before.line.end({ isForGood: true }), false, 'its phones came over this relay, before the mirror started again');
});

test('a relay that starts again knows no session, and that is no refusal', async (t) => {
  let count = 0;
  const world = start(t, { '/1/letters': (body, { signal }) => { count += 1; return count === 1 ? 403 : waitFor(signal); } });
  await until(() => count === 2);
  assert.deepEqual([world.pauses.length, world.states], [1, ['connecting']]);
  assert.equal(world.asked.filter(({ path }) => path === '/1/phones').length, 2, 'it hears the list again');
});

test('a relay that does not wait does not keep the mirror busy', async (t) => {
  const world = start(t, { '/1/letters': () => ({ letters: [] }) });
  await rested(world);
  assert.ok(world.pauses.at(-1) >= 4 * MINUTE);
  assert.ok(world.asked.length < 20, `${world.asked.length}`);
});

test('nor does one that brings only what cannot be right', async (t) => {
  let count = 0;
  const world = start(t, { '/1/letters': ({ wait }) => ({ letters: wait ? [letterOf(`bad${count += 1}`)] : [] }) });
  await rested(world);
  assert.ok(world.pauses.at(-1) >= 4 * MINUTE);
  assert.equal(world.taken.length, 8);
});

for (const [what, answer] of Object.entries({
  'a page of a hotel': () => { throw new Error('The answer 200 is no JSON.'); }, 'null': () => null, 'no list': () => ({ letters: 'x' }), 'letters that are none': () => ({ letters: [null, 5] }), 'an error': () => 500,
})) {
  test(`${what} instead of letters is no answer`, async (t) => {
    const world = start(t, { '/1/letters': answer }, { rests: 2 });
    await rested(world, 2);
    assert.equal(world.line.status().state, 'silent');
    assert.deepEqual(world.taken, []);
  });
}

test('a proxy that ends the waiting question: the mirror waits less from the second time on', async (t) => {
  const waits = [];
  const world = start(t, {
    '/1/letters': ({ wait }, { signal }) => {
      waits.push(wait);
      if (wait < 60) return waitFor(signal);
      world.time += MINUTE;
      throw new Error('socket hang up');
    },
  });
  await until(() => waits.length === 3);
  assert.deepEqual(waits, [285, 285, 48]);
  assert.deepEqual(world.pauses, [], 'nobody has to wait for it');
});

test('a letter is deleted at the relay only when the mirror has written it down', async (t) => {
  let letters = [letterOf('a1'), letterOf('a2')];
  const world = start(t, {
    '/1/letters': ({ got, wait }, { signal }) => {
      letters = letters.filter(({ id }) => !got.includes(id));
      if (letters.length || !wait) return { letters };
      return waitFor(signal);
    },
  });
  await until(() => !letters.length);
  assert.deepEqual(world.taken, ['a1', 'a2']);
  assert.deepEqual(world.asked.filter(({ path }) => path === '/1/letters').map(({ body }) => body.got).slice(0, 2), [[], ['a1', 'a2']]);
});

test('what is new here is told at once, and only once', async (t) => {
  const world = start(t);
  await until(() => world.line.status().state === 'works');
  world.receipts = [{ id: 'a1', phone: 'p', state: 'home', at: 1, until: 2 }];
  world.list = { phones: [['p', 'k']], slot: null, slotEnds: null };
  assert.equal(await Promise.all([world.line.look(), world.line.knowsList(2000)]).then(([, isKnown]) => isKnown), true);
  world.line.look();
  await until(() => world.asked.filter(({ body }) => body.wait).length >= 3);
  assert.equal(world.asked.filter(({ body }) => body.receipts?.length).length, 1);
  assert.equal(world.asked.filter(({ path }) => path === '/1/phones').length, 2);
  world.receipts = [{ ...world.receipts[0], state: 'shown' }];
  world.line.look();
  await until(() => world.asked.filter(({ body }) => body.receipts?.length).length === 2);
  assert.deepEqual(world.pauses, []);
});
