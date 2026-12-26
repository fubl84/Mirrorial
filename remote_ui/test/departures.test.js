import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linesOf, toggleLine, toggleWay, wholeLine } from '../src/modules/departures/lines.js';

// What is chosen of the lines and directions of a stop, as the form of the departures shows and changes it.

const KNOWN = [
  { line: '6', ways: [['Flughafen'], ['Universität', 'Riensberg']] },
  { line: '10', ways: [['Gröpelingen'], ['Sebaldsbrück']] },
  { line: '102', ways: [['Syke']] },
];
const told = (known, chosen) => linesOf(known, chosen).map(({ id, isChosen, isWhole, ways }) => `${isChosen ? '+' : '-'}${id}${isWhole ? ' whole' : ''}: ${ways.map(({ ends, isChosen: isOn }) => `${isOn ? '+' : '-'}${ends.join('/')}`).join(' ')}`);

test('without a choice no line is chosen, and they stand in the order of their numbers', () => {
  assert.deepEqual(told(KNOWN.toReversed(), []), ['-6: -Flughafen -Universität/Riensberg', '-10: -Gröpelingen -Sebaldsbrück', '-102: -Syke']);
});

test('a direction is chosen when one of its ends is', () => {
  assert.deepEqual(told(KNOWN, [{ id: '6', to: ['Riensberg'] }])[0], '+6: -Flughafen +Universität/Riensberg');
  assert.deepEqual(told(KNOWN, [{ id: '6', to: [] }])[0], '+6 whole: -Flughafen -Universität/Riensberg');
});

test('what does not leave right now stays there', () => {
  assert.deepEqual(told([], [{ id: 'N7', to: [] }, { id: '6', to: ['Universität'] }]), ['+6: +Universität', '+N7 whole: ']);
  assert.deepEqual(told(KNOWN, [{ id: '6', to: ['Depot'] }])[0], '+6: -Flughafen -Universität/Riensberg +Depot');
});

test('a line comes with every direction and goes with all it has', () => {
  const chosen = toggleLine([], '6');
  assert.deepEqual(chosen, [{ id: '6', to: [] }]);
  assert.deepEqual(toggleLine(toggleLine(chosen, '10'), '6'), [{ id: '10', to: [] }]);
});

test('a direction comes with all its ends, and the last one that goes leaves the whole line', () => {
  const one = toggleWay([{ id: '6', to: [] }, { id: '10', to: [] }], '6', ['Universität', 'Riensberg']);
  assert.deepEqual(one, [{ id: '6', to: ['Universität', 'Riensberg'] }, { id: '10', to: [] }]);
  const both = toggleWay(one, '6', ['Flughafen']);
  assert.deepEqual(both[0].to, ['Universität', 'Riensberg', 'Flughafen']);
  assert.deepEqual(toggleWay(both, '6', ['Universität', 'Riensberg'])[0].to, ['Flughafen']);
  assert.deepEqual(toggleWay(one, '6', ['Riensberg', 'Universität', 'Neu'])[0].to, [], 'also when it has one more end today');
  assert.deepEqual(wholeLine(both, '6')[0].to, []);
});
