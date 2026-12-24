const { tokensMatch } = require('./access');
const { PublicError } = require('./errors');
const { isTooShort, pinIn } = require('./pinRules');

// Asks for the PIN or the access code, for this one request. Being logged in is not enough: whoever finds a phone that is in has
// neither of them.
//
// They are counted apart, so the access code works while the PIN is locked.
//   wrongCodes  the wrong access codes of every address, also those of security/middleware.js
//
//   -> (req) -> void, throws when `code` in its body is neither of them
const createCodeCheck = ({ getToken, pin, wrongCodes }) => async (req) => {
  const typed = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const group = req.auth.authenticated ? 'home' : 'strangers';
  const digits = pinIn(typed);
  if (digits) return pin.check(digits, group);
  if (isTooShort(typed)) throw new PublicError('A PIN has at least 6 digits.', 403, 'code_short');

  const address = req.socket.remoteAddress;
  if (wrongCodes.isBlocked(address)) throw new PublicError('Too many wrong access codes. Try again in 5 minutes.', 429, 'too_many_tries');
  if (!tokensMatch(typed, getToken())) {
    if (typed) wrongCodes.consume(address); // an empty field is no try
    throw new PublicError('This is neither the PIN nor the access code of the mirror.', 403, 'code_wrong');
  }
  wrongCodes.reset(address);
  return pin.forgive(group);
};

module.exports = { createCodeCheck };
