// The next birthday in the household, for the birthday animation of the display.

const { addDaysToKey, dayKeyDiff, getLocalDateKey } = require('../time/zone');
const { wallTime } = require('./entries');
const { nicknamesOf } = require('./who');

// On 29 February somebody is born who celebrates on 1 March in most years.
const dayInYear = (birthdate, year) => addDaysToKey(`${year}${birthdate.slice(4, 10)}`, 0);

const buildBirthdayContext = (household, { now, timeZone, lookaheadDays }) => {
  const today = getLocalDateKey(now, timeZone);
  const year = Number(today.slice(0, 4));
  const [next] = household.members
    .filter((member) => member.shareInBrief && member.name && /^\d{4}-\d{2}-\d{2}/.test(member.birthdate))
    .map((member) => {
      const day = [year, year + 1].map((each) => dayInYear(member.birthdate, each)).find((each) => each >= today);
      return {
        memberId: member.id,
        memberName: nicknamesOf(member)[0] || member.name,
        legalName: member.name,
        birthdate: member.birthdate,
        nextOccurrence: new Date(wallTime(day, '00:00', timeZone)).toISOString(),
        daysUntil: dayKeyDiff(today, day),
        turning: Number(day.slice(0, 4)) - Number(member.birthdate.slice(0, 4)),
        allowAgeReveal: member.allowAgeReveal,
      };
    })
    .filter(({ daysUntil }) => daysUntil <= lookaheadDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);
  return next ? { ...next, isToday: next.daysUntil === 0, isTomorrow: next.daysUntil === 1 } : null;
};

module.exports = { buildBirthdayContext };
