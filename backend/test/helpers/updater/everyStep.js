const assert = require('node:assert/strict');
const os = require('node:os');
const { startMirror } = require('./mirror');

// Runs an update again and again, with a trouble at another step each time.

const AT_ONCE = Math.max(2, Math.min(5, os.availableParallelism() / 2));

//   faults      of the new version, see mirror.js
//   mustReturn  it has to go back
//   ends        the version that runs in the end when nothing comes in between
//   code        and why it is not the new one
const SCENARIOS = {
  'an update that works': { ends: '2.4.0' },
  'an update whose backend gives no card': { faults: ['answer'], mustReturn: true, code: 'backend_failed', seconds: { answer: 0.6 } },
  'an update whose display draws nothing': { faults: ['picture'], mustReturn: true, code: 'display_failed' },
  'the way back to the version before': { isBack: true, ends: '2.3.0' },
  'settings that lie on a stick': { faults: ['picture'], mustReturn: true, code: 'display_failed', areLinks: true },
};

// The mirror has a version that runs, all of it, with whole settings.
//   -> whether it is the new one
const assertIsWhole = async (mirror, before, { to, mustReturn = false }) => {
  const now = await mirror.state();
  const isNew = now.links.current === to;
  assert.deepEqual([now.version, Boolean(now.job.endedAt)], [isNew ? now.job.to : now.job.from, true], 'the page is told so');
  assert.ok(isNew || now.links.current === before.links.current, `${now.links.current} is current`);
  if (mustReturn) assert.ok(!isNew, 'a version that does not run does not stay');
  assert.ok(now.isLive, `both services run it, and not ${JSON.stringify(now.runs)}`);
  if (isNew) {
    assert.equal(now.job.phase, 'done');
    assert.equal(now.links.updater, to);
  } else {
    assert.deepEqual(now.settings, before.settings, 'the settings are as they were');
    assert.equal(now.links.updater, before.links.updater);
    assert.equal(now.links.before, before.links.before);
    assert.equal(now.job.phase, 'failed');
  }
  // Nothing is left that holds keys, and nothing that would go on by itself.
  assert.deepEqual(now.apps.filter((name) => !['before', 'current', 'updater', 'versions', 'download', 'job.json'].includes(name)), []);
  assert.deepEqual(now.beside, []);
  return isNew;
};

//   what  one of SCENARIOS
//   run   ({ mirror, press, seconds, to, mustReturn }, at) -> Promise, whether the new version runs in the end. `press({ trouble, at })`
//         is the button
//   last  only so many steps from the end, when another scenario has the ones before
const atEveryStep = async (t, what, run, { last = Infinity } = {}) => {
  const {
    faults, mustReturn, isBack, ends, code = null, seconds, areLinks,
  } = SCENARIOS[what];
  const prepare = async () => {
    const mirror = await startMirror(t, { areLinks });
    mirror.offer({ version: '2.4.0', faults });
    if (isBack) await mirror.press('update', '2.4.0');
    const [kind, to] = isBack ? ['back', '2.3.0'] : ['update', '2.4.0'];
    return {
      mirror, press: (options) => mirror.press(kind, to, { seconds, ...options }), seconds, to, mustReturn,
    };
  };
  const whole = await prepare();
  const { steps: { length: count } } = await whole.press();
  assert.ok(count > 50, `${count} steps`);
  const { links, job } = await whole.mirror.state();
  assert.deepEqual([links.current, job.code], [ends ?? '2.3.0', code], 'without a trouble');

  const came = [];
  const failed = [];
  const steps = Array.from({ length: count }, (_, index) => index + 1).slice(-last);
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (steps.length) {
      const at = steps.shift();
      const prepared = await prepare();
      await run(prepared, at).then((isNew) => { if (isNew) came.push(at); }, (error) => failed.push(`step ${at}: ${error.message}\n${prepared.mirror.logs.join('\n')}`));
    }
  }));
  assert.equal(failed.length, 0, `${failed.length} of ${Math.min(count, last)} steps:\n${failed.slice(0, 20).join('\n')}`);
  if (ends) assert.ok(came.length > 3 && came.length < Math.min(count, last), `${came.length} of them ended with the new version`);
};

module.exports = { SCENARIOS, assertIsWhole, atEveryStep };
