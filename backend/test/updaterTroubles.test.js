const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { assertIsWhole, atEveryStep } = require('./helpers/updater/everyStep');

// Everything that can go wrong with an update while the mirror stays on: at each step the updater ends, something fails once, the card
// gets full, or it becomes read-only. Whatever happens, both services run, and trying again later does not make the mirror dark.

const GOES_BACK = 'an update whose display draws nothing';
// The first steps are the same ones there, so here only the end is looked at.
const FROM_THE_END = [['an update that works', 30], ['the way back to the version before', 30], ['settings that lie on a stick', 60]];

// A job that no updater has taken yet can still get one, for two minutes (updates/job.js).
const twoMinutesLater = ({ paths }) => {
  const job = JSON.parse(fs.readFileSync(paths.updateJob, 'utf8'));
  if (job.by) fs.writeFileSync(paths.updateJob, JSON.stringify({ ...job, by: { ...job.by, uptime: job.by.uptime - 121 } }));
};
const run = (mirror) => assert.deepEqual([mirror.unit('mirror-backend'), mirror.unit('mirror-display')].map(Boolean), [true, true], 'the backend and the display run');

for (const [what, last] of [[GOES_BACK], ...FROM_THE_END.slice(0, 1)]) {
  test(`${what}, and the updater is ended at every step`, async (t) => {
    await atEveryStep(t, what, async ({ mirror, press, seconds, ...expected }, at) => {
      const before = await mirror.state();
      assert.ok((await press({ at })).isCut);
      // systemd starts it again.
      if (mirror.isWaiting()) await mirror.runUpdater({ seconds });
      twoMinutesLater(mirror);
      return assertIsWhole(mirror, before, expected);
    }, { last });
  });
}

for (const [what, last] of [[GOES_BACK], ...FROM_THE_END]) {
  test(`${what}, and one thing fails at every step`, async (t) => {
    await atEveryStep(t, what, async ({ mirror, press, seconds, ...expected }, at) => {
      const before = await mirror.state();
      await press({ trouble: 'once', at });
      run(mirror);
      // A copy that could not be deleted goes at the next start.
      if (mirror.isWaiting() || /This stays/.test(mirror.logs.at(-1))) await mirror.runUpdater({ seconds });
      twoMinutesLater(mirror);
      return assertIsWhole(mirror, before, expected);
    }, { last });
  });
}

for (const trouble of ['full', 'readonly']) {
  for (const [what, last] of [[GOES_BACK], ...FROM_THE_END.slice(0, 1)]) {
    test(`${what}, and from every step on the card is ${trouble}`, async (t) => {
      await atEveryStep(t, what, async ({ mirror, press, seconds, ...expected }, at) => {
        const before = await mirror.state();
        await press({ trouble, at });
        run(mirror);
        // systemd tries it every 30 seconds.
        for (let count = 0; count < 2 && mirror.isWaiting(); count += 1) {
          await mirror.runUpdater({ trouble, at: 1, seconds });
          run(mirror);
          assert.deepEqual(mirror.commands().filter((command) => /systemctl (stop|restart) mirror-(backend|display)$/.test(command)), [], 'nobody sees that it tries again');
        }
        await mirror.boot({ seconds });
        return assertIsWhole(mirror, before, expected);
      }, { last });
    });
  }
}
