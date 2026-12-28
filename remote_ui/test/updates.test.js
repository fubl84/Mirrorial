import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { newsOf, wordsOf } from '../src/app/updates.js';
import { TEXTS } from '../src/texts/index.js';

// What the page says about an update, from what the mirror answers. How it looks in the browser is in test/pages/updates.test.js.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ago = (time) => new Date(Date.now() - time).toISOString();
const jobOf = (change) => ({ kind: 'update', from: '2.3.0', to: '2.4.0', phase: 'loading', share: 0.4, startedAt: ago(5 * MINUTE), endedAt: null, code: null, ...change });
//   change  what is different in the store: the mirror has 2.3.0 and nothing goes on
const look = (job, { version = '2.3.0', ...change } = {}) => newsOf({ answer: { version, job }, first: '2.3.0', misses: 0, awaySince: 0, seen: '', ...change });
const is = (...values) => look(...values)?.is;

test('without a job, and before the first answer, there is nothing to say', () => {
  assert.equal(look(null), null);
  assert.equal(newsOf({ answer: undefined, first: '', misses: 0, awaySince: 0, seen: '' }), null);
  assert.equal(newsOf({ answer: null, first: '', misses: 3, awaySince: 1, seen: '' }), null);
});

describe('while it is under way', () => {
  const stepAt = (phase, misses, kind = 'update') => {
    const { step, isAway, isLate } = look(jobOf({ phase, kind }), { misses, awaySince: misses ? Date.now() - MINUTE : 0 });
    return [step, isAway, isLate];
  };
  test('a job that waits is at its first step, and the way back has no download', () => {
    assert.deepEqual(stepAt('waiting', 0), ['loading', false, false]);
    assert.deepEqual(stepAt('waiting', 0, 'back'), ['trying', false, false]);
  });
  test('a mirror that is gone after the trial has begun to change, and one lost answer says nothing', () => {
    assert.deepEqual(stepAt('trying', 1), ['trying', false, false]);
    assert.deepEqual(stepAt('trying', 2), ['changing', true, false]);
    assert.deepEqual(stepAt('loading', 2), ['loading', true, false], 'here it is only the Wi-Fi');
  });
  test('it is too long after ten minutes without an answer', () => {
    const isLate = (minutes) => look(jobOf({ phase: 'changing' }), { misses: 9, awaySince: Date.now() - minutes * MINUTE }).isLate;
    assert.deepEqual([9, 11].map(isLate), [false, true]);
  });
  test('the page of the old version stays until it is over, because the mirror can still go back', () => {
    assert.equal(is(jobOf({ phase: 'watching' }), { version: '2.4.0' }), 'running');
    assert.equal(is(jobOf({ phase: 'done', endedAt: ago(0) }), { version: '2.4.0' }), 'old');
  });
});

describe('how it ended', () => {
  const done = jobOf({ phase: 'done', endedAt: ago(MINUTE) });
  const failed = jobOf({ phase: 'failed', code: 'network', endedAt: ago(MINUTE) });
  const isAfter = (job, change) => is(job, { version: job.phase === 'done' ? job.to : job.from, first: job.phase === 'done' ? job.to : job.from, ...change });
  test('is said until somebody has read it, and for a week at most', () => {
    assert.deepEqual([done, failed].map((job) => isAfter(job)), ['done', 'failed']);
    for (const job of [done, failed]) {
      assert.equal(isAfter(job, { seen: job.startedAt }), undefined);
      assert.equal(isAfter({ ...job, endedAt: ago(8 * DAY) }), undefined);
    }
  });
  test('is not said when the mirror has another version since then', () => {
    assert.equal(is(done, { version: '2.5.0', first: '2.5.0' }), undefined);
    assert.equal(is(failed, { version: '2.4.0', first: '2.4.0' }), undefined);
  });
  test('names the version that runs, and why the other one does not', () => {
    const en = TEXTS.en.shell.update;
    assert.deepEqual(wordsOf(look(failed), en), {
      title: 'Version 2.4.0 is not on the mirror',
      text: 'The download did not work. The Wi-Fi at the mirror may be too weak. Try again, and it goes on where it stopped. The mirror carries on with version 2.3.0, and all your settings are still there.',
    });
    const back = jobOf({ kind: 'back', from: '2.4.0', to: '2.3.0', phase: 'failed', code: 'a_new_one', endedAt: ago(0) });
    assert.deepEqual(wordsOf(look(back, { version: '2.4.0', first: '2.4.0' }), en), {
      title: 'The mirror did not go back to version 2.3.0',
      text: 'Something went wrong. The mirror carries on with version 2.4.0, and all your settings are still there.',
    });
  });
});
