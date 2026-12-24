import { textsNow } from '../texts/index.js';

// Why the mirror did not take what somebody has typed as the PIN or the access token.
const CODE_PROBLEMS = {
  code_wrong: (words, { triesLeft, waitSeconds }) => (waitSeconds && words.locked(waitSeconds)) || (triesLeft ? words.wrongPin(triesLeft) : words.wrongToken),
  code_short: (words) => words.tooShort,
  pin_locked: (words, { waitSeconds }) => words.locked(waitSeconds),
  no_pin: (words) => words.noPin,
  too_many_tries: (words) => words.tooOften,
};
export const isAboutCode = (error) => error?.code in CODE_PROBLEMS;

// What went wrong and what to do about it, in the language of the page.
//   error  a MirrorError (api.js)
//   words  { code: text } of the page that asks, for what only happens there
export const problemOf = (error, words = {}) => {
  const { problems, codes, code } = textsNow().shell;
  if (error?.isSilent) return problems.silent;
  if (error?.code === 'signed_out') return problems.signedOut;
  if (isAboutCode(error)) return CODE_PROBLEMS[error.code](code, error.body);
  if (error?.status === 429) return problems.tooOften;
  // An unknown code shows the sentence of the mirror, so nobody sees an empty box.
  const known = words[error?.code] ?? codes[error?.code];
  if (known) return known;
  if (error?.status === 404) return problems.notInThisVersion;
  if (error?.status < 500 || error?.status === 503) return error.details || problems.refused;
  return problems.broken;
};
