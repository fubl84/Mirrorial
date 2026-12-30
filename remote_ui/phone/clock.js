// The time. A phone can have a wrong clock, and then a note would end too early or be refused, so the clock of the relay counts.

const MATTERS = 60_000; // ms. Below that the clock of the phone is right, and the answer was only slow

let ahead = 0;
export const now = () => Date.now() + ahead;

//   date  the header "Date" of an answer
export const setByRelay = (date) => {
  const time = Date.parse(date ?? '');
  if (Number.isNaN(time)) return;
  const difference = time - Date.now();
  ahead = Math.abs(difference) > MATTERS ? difference : 0;
};
