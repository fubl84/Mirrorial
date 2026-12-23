import { textsNow } from '../texts/index.js';

// What went wrong and what to do about it, in the language of the page.
//   error  a MirrorError (api.js)
//   words  { code: text } of the page that asks, for what only happens there
export const problemOf = (error, words = {}) => {
  const { problems, codes } = textsNow().shell;
  if (error?.isSilent) return problems.silent;
  if (error?.code === 'signed_out') return problems.signedOut;
  if (error?.status === 429) return problems.tooOften;
  // An unknown code shows the sentence of the mirror, so nobody sees an empty box.
  const known = words[error?.code] ?? codes[error?.code];
  if (known) return known;
  if (error?.status === 404) return problems.notInThisVersion;
  if (error?.status < 500 || error?.status === 503) return error.details || problems.refused;
  return problems.broken;
};
