const assert = require('node:assert/strict');
const os = require('node:os');
const test = require('node:test');
const { startMirror } = require('./helpers/updater/mirror');

// The plug of a mirror is pulled every night. Here the power goes at each step of an update, also in the middle of what takes long,
// and once more while the mirror puts itself right after that. In the end it has a whole version that runs, and whole settings.

const AT_ONCE = Math.max(2, Math.min(12, os.availableParallelism() / 2));

const assertIsWhole = async (mirror, before, { to, mustReturn = false }, where) => {
  const now = await mirror.state();
  const isNew = now.links.current === to;
  assert.deepEqual([now.version, Boolean(now.job.endedAt)], [isNew ? now.job.to : now.job.from, true], `${where}: the page is told so`);
  assert.ok(isNew || now.links.current === before.links.current, `${where}: ${now.links.current} is current`);
  if (mustReturn) assert.ok(!isNew, `${where}: a version that does not run does not stay`);
  assert.ok(now.isLive, `${where}: both services run it`);
  if (isNew) {
    assert.equal(now.job.phase, 'done', where);
    assert.equal(now.links.updater, to, where);
  } else {
    assert.deepEqual(now.settings, before.settings, `${where}: the settings are as they were`);
    assert.equal(now.links.updater, before.links.updater, where);
    assert.equal(now.links.before, before.links.before, where);
    assert.equal(now.job.phase, 'failed', where);
  }
  // Nothing is left that holds keys, and nothing that would go on by itself.
  assert.deepEqual(now.apps.filter((name) => !['before', 'current', 'updater', 'versions', 'download', 'job.json'].includes(name)), [], where);
  assert.deepEqual([now.beside, now.trial], [[], null], where);
  return isNew;
};

const SCENARIOS = {
  'an update that works': { ends: '2.4.0' },
  'an update whose backend gives no card': { faults: ['answer'], mustReturn: true, seconds: { answer: 0.6 } },
  'an update whose display draws nothing': { faults: ['picture'], mustReturn: true },
  'the way back to the version before': { isBack: true, ends: '2.3.0' },
};
for (const [what, { faults, mustReturn, isBack, ends, seconds }] of Object.entries(SCENARIOS)) {
  test(`${what}, cut off at every step`, async (t) => {
    const prepare = async () => {
      const mirror = await startMirror(t);
      mirror.offer({ version: '2.4.0', faults });
      if (isBack) await mirror.press('update', '2.4.0');
      return { mirror, press: (options) => (isBack ? mirror.press('back', '2.3.0', options) : mirror.press('update', '2.4.0', { seconds, ...options })), to: isBack ? '2.3.0' : '2.4.0' };
    };
    const whole = await prepare();
    const { count } = await whole.press();
    assert.ok(count > 50, `${count} steps`);
    assert.equal((await whole.mirror.state()).links.current, ends ?? '2.3.0', 'without a cut');

    const came = [];
    const failed = [];
    const run = async (cutAt) => {
      const { mirror, press, to } = await prepare();
      const before = await mirror.state();
      const { isCut } = await press({ cutAt });
      assert.ok(isCut, `step ${cutAt} of ${count}`);
      // The second cut is at another step each time.
      const again = await mirror.boot({ seconds, cutAt: 1 + ((cutAt * 7) % 40) });
      const last = again.isCut ? await mirror.boot({ seconds }) : again;
      const where = `step ${cutAt} of ${count}${again.isCut ? ', and once more' : ''}`;
      try {
        if (await assertIsWhole(mirror, before, { to, mustReturn }, where)) came.push(cutAt);
      } catch (error) {
        failed.push(`${error.message}\n${again.log}\n${last.log}`);
      }
    };
    const steps = Array.from({ length: count }, (_, index) => index + 1);
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (steps.length) await run(steps.shift()); }));
    assert.equal(failed.length, 0, `${failed.length} of ${count} cuts:\n${failed.slice(0, 5).join('\n')}`);
    if (ends) assert.ok(came.length > 3 && came.length < count, `${came.length} of ${count} cuts ended with the new version`);
  });
}
