// Errors whose message is safe and useful to show to the API client (validation problems etc.).
// Every other error is logged on the server and replaced by a generic message, so upstream
// failures (axios, filesystem, provider payloads) never leak internals to the network.
// `code` is for the page, which has the words for it in the language of the user. The message is for everybody else.
// `facts` go into the answer as they are, for example how long somebody has to wait.
class PublicError extends Error {
  constructor(message, status = 400, code = '', facts = {}) {
    super(message);
    this.name = 'PublicError';
    this.status = status;
    this.code = code;
    this.facts = facts;
    this.expose = true;
  }
}

// The one trouble of the device that a family can do something about, so it must not look like any other failure.
const isCardFull = (error) => ['ENOSPC', 'EDQUOT'].includes(error?.code);
const CARD_FULL_DETAILS = 'The memory card of the mirror is full. Nothing more can be saved until there is room on it.';

// Only deliberate, user-facing errors keep their status. Upstream errors (axios etc.) always become 500,
// so e.g. a provider's 401 is never mistaken for a failed Mirrorial login.
const statusFor = (error) => {
  if (isCardFull(error)) return 507;
  return error?.expose === true && Number.isInteger(error.status) ? error.status : 500;
};

const GENERIC_DETAILS = 'The request failed. See the backend log for details.';

const safeDetails = (error, { log = console.error } = {}) => {
  if (error?.expose === true) {
    return error.message;
  }
  log('[api] request failed:', error?.message || error);
  return isCardFull(error) ? CARD_FULL_DETAILS : GENERIC_DETAILS;
};

// The code of any other error (ECONNREFUSED, ENOENT) says something about the inside, so it stays here.
const codeFor = (error) => {
  if (isCardFull(error)) return 'card_full';
  return error?.expose === true ? error.code || 'refused' : 'failed';
};

// Answers a request that went wrong. `failure` says what did not happen.
const answerWithError = (res, failure, error) => res.status(statusFor(error))
  .json({ error: failure, details: safeDetails(error), code: codeFor(error), ...(error?.expose === true ? error.facts : {}) });

module.exports = {
  GENERIC_DETAILS,
  PublicError,
  answerWithError,
  safeDetails,
  statusFor,
};
