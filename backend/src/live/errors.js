// What can go wrong when a source is asked. The poller decides by `kind` what happens next:
//   auth       the key is refused
//   limit      asked too often; retryAfterMs is what the source told us to wait
//   not_found  the source works, but it does not know this number or this place
//   network    no answer, too late, or a server error
//   format     an answer that nobody here can read; `sample` holds it for the log
class ProviderError extends Error {
  constructor(kind, message, { retryAfterMs = 0, status = null, sample = '' } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
    this.status = status;
    this.sample = sample;
  }
}

const textOf = (answer) => (typeof answer === 'string' ? answer : JSON.stringify(answer) ?? '');

const KIND_BY_STATUS = { 401: 'auth', 403: 'auth', 408: 'network', 429: 'limit' };

// "120" or an HTTP date.
const waitFrom = (retryAfter) => {
  const ms = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
  return ms > 0 ? ms : 0;
};

// An axios error carries the request with it, and with that the key. Only the status, the code and the answer go on
// from here.
const fromHttpError = (error) => {
  if (!error.response) {
    return new ProviderError(error.code === 'ERR_BAD_RESPONSE' ? 'format' : 'network', error.code || error.message);
  }
  const { status, headers, data } = error.response;
  return new ProviderError(KIND_BY_STATUS[status] ?? (status >= 500 ? 'network' : 'format'), `HTTP ${status}`, {
    status,
    retryAfterMs: waitFrom(headers?.['retry-after']),
    sample: textOf(data),
  });
};

module.exports = { ProviderError, fromHttpError, textOf };
