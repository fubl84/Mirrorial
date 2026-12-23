// The same days as in backend/src/brief/birthdays.js, for what is not saved yet.

const DAY_MS = 24 * 60 * 60 * 1000;
const keyOf = (time) => new Date(time).toISOString().slice(0, 10);

// 29 February becomes 1 March in a year without it.
const inYear = (birthdate, year) => Date.UTC(year, Number(birthdate.slice(5, 7)) - 1, Number(birthdate.slice(8, 10)));

// Who has a birthday and when it comes next, the nearest one first.
//   -> { next: [{ member, day: '2027-03-14', days, isLeapDay }], missing: [member], hidden: [member] }
export const birthdaysOf = (members, now) => {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const named = members.filter((member) => member.name.trim());
  const shown = named.filter((member) => member.shareInBrief);
  return {
    next: shown.filter((member) => member.birthdate).map((member) => {
      const time = [0, 1].map((later) => inYear(member.birthdate, now.getFullYear() + later)).find((each) => each >= today);
      return { member, day: keyOf(time), days: Math.round((time - today) / DAY_MS), isLeapDay: member.birthdate.slice(5) === '02-29' };
    }).sort((a, b) => a.days - b.days),
    missing: shown.filter((member) => !member.birthdate),
    hidden: named.filter((member) => !member.shareInBrief && member.birthdate),
  };
};
