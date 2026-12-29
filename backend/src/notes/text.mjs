// What can be written on the mirror: up to 140 letters and five signs. Pure, for the backend and for the page, so that somebody sees
// while writing what will stand there.

export const MOST_LETTERS = 140;
export const SIGNS = ['♥', '☺', '☀', '★', '☕'];

// The keyboard of a phone has thousands of pictures, and the handwriting has these five. What comes close to one becomes it.
const LIKE = {
  '♥': '❤💓💔💕💖💗💘💙💚💛💜💝💞💟🖤🤍🤎🧡🩵🩶🩷😍😘🥰😻💋',
  '☺': '🙂😊😀😃😄😁😆😅😉😋😎🤗🤩😇🤣😂😺',
  '☀': '🌞🌤🌅🌄',
  '★': '⭐🌟✨💫',
  '☕': '🍵🫖',
};
const signFor = new Map(Object.entries(LIKE).flatMap(([sign, pictures]) => [...pictures].map((picture) => [picture, sign])));

const PICTURE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}]/gu;
const LETTER_SIGNS = '©®™';
// Control letters, the ones that turn the direction of a text around, the ones that nobody sees, and what is no letter at all.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Me}\u034f\u115f\u1160\u3164\uffa0\ufe00-\ufe0f]|[\u{e0100}-\u{e01ef}]/gu;
// A letter can carry any number of marks, and then they reach into the lines above it.
const TOO_MANY_MARKS = /(\p{Mn}{2})\p{Mn}+/gu;

// The letters as they come to the mirror, before the ends are cut. A field in which somebody is still writing needs the space at the end.
export const readable = (text) => text
  .normalize('NFC')
  .replace(/(?!\ufeff)\s/gu, ' ')
  .replace(PICTURE, (picture) => (SIGNS.includes(picture) || LETTER_SIGNS.includes(picture) ? picture : signFor.get(picture) ?? ''))
  .replace(UNSEEN, '')
  .replace(TOO_MANY_MARKS, '$1')
  .replace(/ +/g, ' ');

export const tidy = (text) => readable(text).trim();

// As somebody counts them. For `length`, a letter outside of the usual ones is two.
export const lettersIn = (text) => [...text].length;
