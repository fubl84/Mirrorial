const assert = require('node:assert/strict');
const test = require('node:test');
const { atEveryStep, assertIsWhole } = require('./helpers/updater/everyStep');

// The plug of a mirror is pulled every night. Here the power goes at each step of an update, also in the middle of what takes long,
// and once more while the mirror puts itself right after that. In the end it has a whole version that runs, and whole settings.

for (const what of ['an update that works', 'an update whose backend gives no card', 'an update whose display draws nothing', 'the way back to the version before', 'settings that lie on a stick']) {
  test(`${what}, cut off at every step`, async (t) => {
    await atEveryStep(t, what, async ({ mirror, press, seconds, ...expected }, at) => {
      const before = await mirror.state();
      const { isCut } = await press({ at });
      assert.ok(isCut, 'the power went');
      // The second cut is at another step each time.
      const again = await mirror.boot({ seconds, at: 1 + ((at * 7) % 40) });
      if (again.isCut) await mirror.boot({ seconds });
      assert.equal((await mirror.state()).trial, null);
      return assertIsWhole(mirror, before, expected);
    });
  });
}
