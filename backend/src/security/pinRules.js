// What can be a PIN, and which ones somebody would guess first.

const { PublicError } = require('./errors');

const SHORTEST = 6;
const LONGEST = 12;
const IS_PIN = new RegExp(`^\\d{${SHORTEST},${LONGEST}}$`);

// People write "482 913". An access code has at least 16 characters, so it never looks like this.
//   -> the digits, or '' when it is no PIN
const pinIn = (typed) => {
  const digits = typeof typed === 'string' ? typed.replace(/\s/g, '') : '';
  return IS_PIN.test(digits) ? digits : '';
};

// From the lists of what people really choose, as far as the rules below do not find them.
const POPULAR = ['112233', '445566', '778899', '123321', '147258', '159357', '159753', '456123', '789456', '112358', '314159'];
const isSimple = (pin) => {
  const steps = new Set([...pin].slice(1).map((digit, index) => (digit - pin[index] + 10) % 10));
  return steps.size === 1 // 000000, 123456, 987654, 246802
    || /^(\d+)\1+$/.test(pin) // 121212, 482482
    || new Set(pin).size < 3 // 111222
    || POPULAR.includes(pin);
};

//   birthdate  '2021-05-04'
const waysToWrite = (birthdate) => {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)/.exec(birthdate ?? '') ?? [];
  if (!year) return [];
  return [year, year.slice(2)].flatMap((each) => [`${day}${month}${each}`, `${month}${day}${each}`, `${each}${month}${day}`]);
};

// -> the PIN, or throws with the reason
const checkNewPin = (typed, birthdates) => {
  const refuse = (message, code) => { throw new PublicError(message, 422, code); };
  const text = typeof typed === 'string' ? typed.replace(/\s/g, '') : '';
  if (!/^\d*$/.test(text)) refuse('A PIN has only digits.', 'pin_digits');
  if (text.length < SHORTEST) refuse(`A PIN has at least ${SHORTEST} digits.`, 'pin_short');
  if (text.length > LONGEST) refuse(`A PIN has at most ${LONGEST} digits.`, 'pin_long');
  if (isSimple(text)) refuse('Many people choose this PIN, so it is easy to guess.', 'pin_simple');
  if (birthdates.flatMap(waysToWrite).some((way) => text.includes(way))) refuse('This is a birthday of the household, so it is easy to guess.', 'pin_birthday');
  return text;
};

// Too few digits for a PIN. That is a slip of the finger and no try.
const isTooShort = (typed) => new RegExp(`^\\d{1,${SHORTEST - 1}}$`).test(typed);

module.exports = { checkNewPin, isTooShort, pinIn };
