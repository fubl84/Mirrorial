// Who has written a note, when it was sent and when it ends, for the texts. A note lasts until the evening of the next day at most.

// The name that the mirror writes below it, as shortNameOf in backend/src/brief/who.js. None when it may not be on the mirror.
export const signatureOf = ({ name, nickname, shareInBrief }) => (shareInBrief === false ? '' : [...(nickname ?? '').split(','), name.trim().split(/\s+/)[0]].map((each) => each.trim()).find(Boolean) ?? '');

const HALF_A_DAY = 12 * 3600_000;
const isSameDay = (a, b) => a.toDateString() === b.toDateString();

//   -> { time: "18:12", isMidnight, isTomorrow }. What ends in the next hours is said without the day, also after midnight
export const endOf = (until, format, now = new Date()) => {
  const end = new Date(until);
  return { time: format.clock(end), isMidnight: end.getHours() === 0 && end.getMinutes() === 0, isTomorrow: !isSameDay(end, now) && end - now > HALF_A_DAY };
};

export const sentAt = (sent, format, now = new Date()) => ({ time: format.clock(sent), isYesterday: !isSameDay(new Date(sent), now) });
