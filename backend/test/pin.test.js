const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// The PIN and how often it was typed wrong, with a clock of the test. Over HTTP it is in httpPin.test.js.

// How many hashes are made at the same time. Each takes 32 MB, and a mirror has 416.
const scrypt = crypto.scrypt;
const running = { now: 0, most: 0 };
crypto.scrypt = (...args) => {
  const done = args.pop();
  running.now += 1;
  running.most = Math.max(running.most, running.now);
  return scrypt(...args, (...result) => {
    running.now -= 1;
    done(...result);
  });
};
const { createPin } = require('../src/security/pin');

const PIN = '482913';
const WRONG = '730164';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

let dir;
let paths;
let time;
let pin;
const members = [{ name: 'Mia', birthdate: '2021-05-04' }, { name: 'Gast', birthdate: '' }];
const start = async () => {
  time = crypto.randomInt(1e6); // a restart begins at another number
  pin = createPin({ paths, readHousehold: async () => ({ members }), clock: () => time });
  await pin.start();
};
test.beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirrorial-pin-'));
  paths = { pin: path.join(dir, 'pin.json'), pinTries: path.join(dir, 'pin-tries') };
  await start();
});
test.afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

// -> 'in', or the code of the refusal, with how long to wait or how many tries are left
const attempt = (typed, group = 'home') => pin.check(typed, group).then(() => 'in', ({ code, facts: { waitSeconds, triesLeft } }) => [code, waitSeconds ? waitSeconds / 60 : triesLeft]);
const lock = async (group = 'home') => {
  for (let left = 4; left > 0; left -= 1) assert.deepEqual(await attempt(WRONG, group), ['code_wrong', left]);
  assert.deepEqual(await attempt(WRONG, group), ['code_wrong', 15]);
};
const isRefused = (typed, code) => assert.rejects(pin.set(typed), { code, status: 422 });

test('only the right PIN opens, and only a slow hash of it lies in a file for its owner', async () => {
  assert.equal(await pin.isSet(), false);
  assert.deepEqual(await attempt(PIN), ['no_pin', undefined]);
  assert.deepEqual(fs.readdirSync(dir), [], 'a mirror without a PIN gets no file');
  await pin.set(PIN);
  assert.equal(await pin.isSet(), true);
  assert.equal(await attempt(PIN), 'in');
  assert.deepEqual(await attempt(WRONG), ['code_wrong', 4]);
  for (const file of Object.values(paths)) {
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(PIN));
  }
  const first = fs.readFileSync(paths.pin, 'utf8');
  await pin.set(PIN);
  assert.notEqual(fs.readFileSync(paths.pin, 'utf8'), first, 'the same PIN never looks the same');
});

test('a PIN that somebody would guess first is refused, and one with spaces is taken', async () => {
  for (const typed of ['', '48291', undefined, null, 482913]) await isRefused(typed, 'pin_short');
  await isRefused('4829134829134', 'pin_long');
  for (const typed of ['geheim', '48291a', '٤٨٢٩١٣']) await isRefused(typed, 'pin_digits');
  for (const typed of ['000000', '123456', '654321', '567890', '121212', '482482', '112233', '111222', '159753', '12345678']) await isRefused(typed, 'pin_simple');
  for (const typed of ['040521', '050421', '210504', '04052021', '05042021', '20210504', '2021 05 04', '7040521']) await isRefused(typed, 'pin_birthday');
  assert.equal(await pin.isSet(), false);
  await pin.set(' 482 913 ');
  assert.equal(await attempt(PIN), 'in');
});

test('after five wrong tries the PIN waits, and each further one makes it longer, but never for good', async () => {
  await pin.set(PIN);
  await lock();
  assert.deepEqual(await attempt(PIN), ['pin_locked', 15], 'the right one has to wait too');
  time += 14 * MINUTE;
  assert.deepEqual(await attempt(PIN), ['pin_locked', 1]);
  let wait = 15;
  for (const next of [30, 60, 120, 240, 480, 1440, 1440, 1440]) {
    time += wait * MINUTE;
    assert.deepEqual(await attempt(WRONG), ['code_wrong', next]);
    wait = next;
  }
  time += 24 * HOUR;
  assert.equal(await attempt(PIN), 'in');
  assert.deepEqual(await attempt(WRONG), ['code_wrong', 4], 'and the count begins again');
});

test('strangers and devices that are logged in are counted apart', async () => {
  await pin.set(PIN);
  await lock('strangers');
  assert.equal(await attempt(PIN, 'home'), 'in');
  assert.deepEqual(await attempt(PIN, 'strangers'), ['pin_locked', 15], 'and being right in one does not open the other');
  await pin.forgive('strangers');
  assert.equal(await attempt(PIN, 'strangers'), 'in');
});

test('a restart gives no new tries and no shorter wait, whatever the clock on the wall says', async (t) => {
  await pin.set(PIN);
  for (let count = 1; count <= 4; count += 1) {
    await attempt(WRONG);
    await start();
  }
  assert.deepEqual(await attempt(WRONG), ['code_wrong', 15]);
  for (const year of [1970, 2026, 2099]) {
    t.mock.method(Date, 'now', () => Date.UTC(year, 0, 1));
    await start();
    assert.deepEqual(await attempt(PIN), ['pin_locked', 15], `${year}`);
  }
  time += 15 * MINUTE;
  assert.equal(await attempt(PIN), 'in');
});

test('the wait goes on after a restart where it was, so a mirror that is switched off every evening comes to its end', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await pin.set(PIN);
  await lock();
  for (let minute = 1; minute <= 9; minute += 1) {
    time += MINUTE;
    const before = fs.readFileSync(paths.pinTries);
    t.mock.timers.tick(MINUTE);
    while (fs.readFileSync(paths.pinTries).equals(before)) await new Promise(setImmediate);
    await pin.forgive('strangers'); // whatever is still being written is done
  }
  await start();
  assert.deepEqual(await attempt(PIN), ['pin_locked', 6]);
  assert.deepEqual(await attempt(WRONG), ['pin_locked', 6]);
});

test('a try is on the disk before it is checked: whoever pulls the plug after it does not get it back', async (t) => {
  await pin.set(PIN);
  await attempt(WRONG);
  const running = pin.check(WRONG, 'home').catch(() => {});
  const before = fs.readFileSync(paths.pinTries);
  while (fs.readFileSync(paths.pinTries).equals(before)) await new Promise(setImmediate);
  fs.cpSync(dir, `${dir}-cut`, { recursive: true });
  t.after(() => fs.rmSync(`${dir}-cut`, { recursive: true, force: true }));
  await running;
  paths = { pin: path.join(`${dir}-cut`, 'pin.json'), pinTries: path.join(`${dir}-cut`, 'pin-tries') };
  await start();
  assert.deepEqual(await attempt(WRONG), ['code_wrong', 2]);
});

test('a power cut in the middle of writing leaves the count from before or the new one', async () => {
  await pin.set(PIN);
  for (let count = 1; count <= 3; count += 1) await attempt(WRONG);
  const before = fs.readFileSync(paths.pinTries);
  await attempt(WRONG);
  const after = fs.readFileSync(paths.pinTries);
  const changed = [...after.keys()].filter((index) => after[index] !== before[index]);
  for (const cut of [changed[0], changed[0] + 1, changed[Math.floor(changed.length / 2)], changed.at(-1)]) {
    for (const rest of [before, Buffer.alloc(before.length), Buffer.alloc(before.length, 0xff)]) {
      // A block that was only half written: its beginning is new, and the rest is as before or nonsense.
      const block = Math.floor(cut / 4096) * 4096;
      fs.writeFileSync(paths.pinTries, Buffer.concat([before.subarray(0, block), after.subarray(block, cut), rest.subarray(cut, block + 4096), before.subarray(block + 4096)]));
      await start();
      const [code, left] = await attempt(WRONG);
      assert.equal(code, 'code_wrong');
      assert.ok(left === 1 || left === 15, `cut at ${cut}: ${left}`);
    }
  }
});

test('a count that is damaged or gone opens nothing, and after one wait the family goes on', async () => {
  const damages = {
    gone: () => fs.rmSync(paths.pinTries),
    empty: () => fs.writeFileSync(paths.pinTries, ''),
    zeros: () => fs.writeFileSync(paths.pinTries, Buffer.alloc(8192)),
    nonsense: () => fs.writeFileSync(paths.pinTries, crypto.randomBytes(8192)),
    'by hand': () => fs.writeFileSync(paths.pinTries, fs.readFileSync(paths.pinTries, 'utf8').replace(/"wrong":[12]/g, '"wrong":0')),
  };
  for (const [what, damage] of Object.entries(damages)) {
    await pin.set(PIN);
    await attempt(WRONG);
    await attempt(WRONG);
    damage();
    await start();
    for (const group of ['home', 'strangers']) assert.deepEqual(await attempt(PIN, group), ['pin_locked', 15], what);
    time += 10 * MINUTE;
    await start(); // the next start begins the wait again, but gives no try
    assert.deepEqual(await attempt(PIN), ['pin_locked', 15], what);
    time += 15 * MINUTE;
    assert.equal(await attempt(PIN), 'in', what);
  }
});

test('a PIN file that is damaged or gone opens nothing, and a new PIN can be chosen', async (t) => {
  const said = t.mock.method(console, 'error', () => {});
  await pin.set(PIN);
  const good = JSON.parse(fs.readFileSync(paths.pin, 'utf8'));
  const damages = ['', '{', '{}', 'null', '[]', '"482913"', ...[{ hash: '' }, { hash: null }, { salt: 7 }, { hash: 'x'.repeat(64) }, { version: 2 }].map((change) => JSON.stringify({ ...good, ...change }))];
  for (const damage of damages) {
    fs.writeFileSync(paths.pin, damage);
    await start();
    assert.equal(await pin.isSet(), false, damage);
    for (const typed of [PIN, '', WRONG]) assert.deepEqual(await attempt(typed), ['no_pin', undefined], damage);
  }
  assert.equal(said.mock.callCount(), damages.length);
  assert.ok(!said.mock.calls.some(({ arguments: [text] }) => text.includes(PIN)));
  await pin.set(PIN);
  assert.equal(await attempt(PIN), 'in');
});

test('on a full disk the PIN goes on, and the tries still count', async (t) => {
  await pin.set(PIN);
  const { open } = fs.promises;
  const full = t.mock.method(fs.promises, 'open', (file, flags, ...more) => (flags === 'w' ? Promise.reject(Object.assign(new Error('no space left'), { code: 'ENOSPC' })) : open(file, flags, ...more)));
  assert.equal(await attempt(PIN), 'in');
  await assert.rejects(pin.set(WRONG), { code: 'cannot_write', status: 503 });
  assert.equal(await attempt(PIN), 'in', 'the PIN from before stays');
  await lock();
  await start();
  assert.deepEqual(await attempt(PIN), ['pin_locked', 15]);
  time += 15 * MINUTE;
  assert.equal(await attempt(PIN), 'in');
  assert.ok(full.mock.callCount() > 0);
});

test('on a disk that takes nothing any more no PIN is checked, and nobody is locked out for good', async (t) => {
  await pin.set(PIN);
  const { open } = fs.promises;
  const broken = t.mock.method(fs.promises, 'open', (file, flags, ...more) => (flags === 'r' ? open(file, flags, ...more) : Promise.reject(Object.assign(new Error('read-only'), { code: 'EROFS' }))));
  for (let count = 1; count <= 8; count += 1) assert.deepEqual(await attempt(count % 2 ? PIN : WRONG), ['cannot_write', undefined]);
  broken.mock.restore();
  assert.equal(await attempt(PIN), 'in');
});

test('many tries at once are checked one after the other, and only as many as are allowed', async () => {
  await pin.set(PIN);
  running.most = 0;
  const answers = await Promise.all(Array.from({ length: 300 }, (_, index) => attempt(WRONG, index % 3 ? 'home' : 'strangers')));
  const count = (wanted) => answers.filter(([code]) => code === wanted).length;
  assert.deepEqual([count('code_wrong'), count('pin_locked')], [10, 290]);
  assert.equal(running.most, 1);
});

// A mirror has no clock of its own. After a power cut its time is wrong, and in the Wi-Fi it jumps.
test('the time of day has nothing to do with the wait, however it jumps', async (t) => {
  const real = createPin({ paths, readHousehold: async () => ({ members }) }); // with its own clock
  await real.start();
  await real.set(PIN);
  const waiting = () => real.check(PIN, 'home').then(() => 0, ({ code, facts: { waitSeconds } }) => (code === 'pin_locked' ? waitSeconds : code));
  for (let count = 1; count <= 5; count += 1) await assert.rejects(real.check(WRONG, 'home'), { code: 'code_wrong' });
  for (const [years, now] of [[10, Date.now()], [-30, Date.now()]]) {
    t.mock.method(Date, 'now', () => now + years * 365 * 24 * HOUR);
    const left = await waiting();
    assert.ok(left > 14 * 60 && left <= 15 * 60, `${years} years later: ${left} s`);
    t.mock.restoreAll();
  }
});

// In a process of its own, because other tests take memory too.
const afterMany = `
  const fs = require('fs');
  const { createPin } = require('./src/security/pin');
  const megabytes = () => Number(/VmRSS:\\s+(\\d+)/.exec(fs.readFileSync('/proc/self/status', 'utf8'))[1]) / 1024;
  (async () => {
    const pin = createPin({ paths: { pin: process.argv[1] + '/pin.json', pinTries: process.argv[1] + '/pin-tries' }, readHousehold: async () => ({ members: [] }) });
    await pin.start();
    const before = megabytes();
    await pin.set('${PIN}');
    for (let count = 0; count < 12; count += 1) await pin.check('${PIN}', 'home');
    console.log(megabytes() - before);
  })();`;
test('many PINs after each other leave no memory behind', { skip: process.platform !== 'linux' }, () => {
  const more = Number(execFileSync(process.execPath, ['-e', afterMany, dir], { cwd: path.join(__dirname, '..') }));
  assert.ok(more < 32, `${more} MB more than before`);
});
