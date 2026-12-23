const { tokensMatch } = require('./access');
const { PublicError } = require('./errors');
const { createRateLimiter } = require('./limits');

const WINDOW_MS = 15 * 60000;
const MOST_TRIES = 5;

// Asks for the access code once more, for one request. Whoever finds a phone that is logged in does not have it. The tries
// count for the whole house, so nobody gets more of them with another address.
//
//   -> (code) -> void, throws when it is not the right one
const createCodeCheck = ({ getToken, limiter = createRateLimiter({ windowMs: WINDOW_MS, max: MOST_TRIES }) }) => (code) => {
  if (limiter.isBlocked('house')) throw new PublicError('Too many wrong tries. Try again in 15 minutes.', 429, 'too_many_tries');
  const typed = typeof code === 'string' ? code.trim() : '';
  if (!tokensMatch(typed, getToken())) {
    if (typed) limiter.consume('house'); // an empty field is no try
    throw new PublicError('This is not the access code of the mirror.', 403, 'code_wrong');
  }
  limiter.reset('house');
};

module.exports = { createCodeCheck };
