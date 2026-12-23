const { mock, test } = require('node:test');
const assert = require('node:assert/strict');

const { startFamilyMirror } = require('./helpers/familyMirror');

// What the page needs for the words of a question: "Who takes Ben to ...?", and a button for everybody who can be the answer.

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-18T05:58:00Z') });

test('a question says whom it is about, who can be the answer, and the title as the mirror writes it', async () => {
  const mirror = await startFamilyMirror((files) => {
    const [first] = files.calendarCache.events;
    files.calendarCache.events.push({ ...first, id: 'open', title: 'Schornsteinfeger', start: '2026-03-19T11:00:00+01:00', end: '2026-03-19T12:00:00+01:00' });
    return files;
  });
  try {
    const { questions } = (await mirror.ask('GET', '/api/brief/questions')).json;
    const wordsOf = (title) => questions.filter((question) => question.title === title).map(({ about, people, label }) => ({ about, people, label }));
    assert.deepEqual(wordsOf('Training'), [{ about: ['member_4'], people: ['member_1', 'member_2'], label: 'Training' }]);
    assert.deepEqual(wordsOf('Schornsteinfeger'), [{ about: [], people: ['member_1', 'member_2', 'member_3', 'member_4'], label: 'Schornsteinfeger' }]);
  } finally {
    await mirror.close();
  }
});
