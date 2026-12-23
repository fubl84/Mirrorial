import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { birthdaysOf } from '../src/pages/mirror/birthdays.js';

const { nextBirthdays } = createRequire(import.meta.url)('../../backend/src/brief/birthdays.js');
const person = (name, birthdate, more) => ({ id: name, name, nickname: '', birthdate, shareInBrief: true, allowAgeReveal: false, ...more });
const daysOf = (members, now) => birthdaysOf(members, now).next.map(({ member, day, days }) => `${member.name} ${day} in ${days}`);

test('the nearest birthday comes first, also over New Year, and today counts', () => {
  const family = [person('Mia', '2018-03-14'), person('Ben', '2015-12-30'), person('Lena', '1985-12-28')];
  assert.deepEqual(daysOf(family, new Date(2026, 11, 29, 23, 59)), ['Ben 2026-12-30 in 1', 'Mia 2027-03-14 in 75', 'Lena 2027-12-28 in 364']);
  assert.deepEqual(daysOf(family, new Date(2026, 11, 28))[0], 'Lena 2026-12-28 in 0');
});

test('29 February is on 1 March in other years', () => {
  const [jonas] = birthdaysOf([person('Jonas', '2016-02-29')], new Date(2027, 1, 1)).next;
  assert.deepEqual([jonas.day, jonas.isLeapDay], ['2027-03-01', true]);
  assert.deepEqual(daysOf([person('Jonas', '2016-02-29')], new Date(2028, 1, 1)), ['Jonas 2028-02-29 in 28']);
});

test('says who has none entered and who is never named', () => {
  const { next, missing, hidden } = birthdaysOf([person('Mia', ''), person('Ben', '2015-01-01', { shareInBrief: false }), person('', ''), person('Lena', '', { shareInBrief: false })], new Date(2026, 0, 1));
  assert.deepEqual([next, missing, hidden].map((list) => list.map(({ name }) => name)), [[], ['Mia'], ['Ben']]);
});

test('the page and the mirror mean the same day', () => {
  const family = ['2016-02-29', '2018-03-14', '2015-12-31', '1985-01-01', '1984-06-30'].map((birthdate) => person(birthdate, birthdate));
  for (let day = 0; day < 1500; day += 1) {
    const now = new Date(2026, 0, 1 + day, 12);
    assert.deepEqual(
      birthdaysOf(family, now).next.map(({ member, day: next }) => [member.name, next]).sort(),
      nextBirthdays({ members: family }, { now, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }).map(({ name, day: next }) => [name, next]).sort(),
    );
  }
});
