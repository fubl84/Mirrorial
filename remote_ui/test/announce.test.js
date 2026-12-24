import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { announce, said } from '../src/ui/announce.js';

test('a sentence for screen readers is gone after a while, and the same words are said again', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  announce('Saved');
  mock.timers.tick(100);
  assert.equal(said.get().text, 'Saved');
  mock.timers.tick(10_000);
  announce('Saved');
  assert.equal(said.get().text, '');
  mock.timers.tick(100);
  mock.timers.tick(10_000);
  assert.equal(said.get().text, 'Saved', 'the time counts from the last one');
  mock.timers.tick(10_000);
  assert.equal(said.get().text, '');
  mock.timers.reset();
});
