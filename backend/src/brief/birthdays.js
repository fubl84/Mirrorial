// The next birthday of everybody the mirror may name, for the festive days of the display. It counts the days itself, with its
// own clock (display_app/lib/festive/birthday/birthdays.dart), so it gets all of them, also those that are far away.

const { addDaysToKey, getLocalDateKey } = require('../time/zone');
const { shortNameOf } = require('./who');

// On 29 February somebody is born who celebrates on 1 March in most years.
const dayInYear = (birthdate, year) => addDaysToKey(`${year}${birthdate.slice(4, 10)}`, 0);
const yearOf = (day) => Number(day.slice(0, 4));

// -> [{ name, day: '2027-03-14', turning }], the nearest one first. `turning` is null when the age may not be shown.
const nextBirthdays = (household, { now, timeZone }) => {
  const today = getLocalDateKey(now, timeZone);
  return household.members
    .filter((member) => member.shareInBrief && member.name && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])/.test(member.birthdate))
    .map((member) => {
      const day = [0, 1].map((later) => dayInYear(member.birthdate, yearOf(today) + later)).find((each) => each >= today);
      const age = yearOf(day) - yearOf(member.birthdate);
      return { name: shortNameOf(member), day, turning: member.allowAgeReveal && age > 0 ? age : null };
    })
    .sort((a, b) => (a.day < b.day ? -1 : Number(a.day > b.day)));
};

module.exports = { nextBirthdays };
