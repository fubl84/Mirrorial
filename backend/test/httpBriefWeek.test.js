const test = require('node:test');

const expected = require('./briefCorpus/expected.json');
const { startWeekMirror } = require('./helpers/weekMirror');

test('the 21 looks of the week come from the server as the brief alone writes them', async (t) => {
  const mirror = await startWeekMirror();
  t.after(() => mirror.close());
  for (const [day, looks] of Object.entries(expected.week)) {
    for (const [time, card] of Object.entries(looks)) {
      mirror.goTo(day, time);
      await mirror.sync();
      await mirror.shows(card, `${day} ${time}`);
    }
  }
});
