const { assertSafeOutboundUrl } = require('../security/urlGuard');
const { PublicError } = require('../security/errors');

// Calendar subscriptions are the primary way to connect calendars (Google "secret address", iCloud public
// link, Outlook "publish calendar", Nextcloud, ...). Users paste whatever link their provider shows, so
// this module makes that forgiving and safe.

const MAX_ICS_BYTES = 25 * 1024 * 1024;

const refusal = (code, message) => Object.assign(new PublicError(message), { code });

const assertCalendarLink = (link, label = 'Calendar URL') => {
  try {
    assertSafeOutboundUrl(link, label);
  } catch (error) {
    throw refusal('address', error.message);
  }
};

// webcal:// is not a transport, it just means "subscribe to this iCalendar feed". Providers serve it over
// https nowadays; some old servers only speak http, so plain webcal:// falls back to http as a last resort.
const getSubscriptionUrlCandidates = (value) => {
  const url = `${value || ''}`.trim();
  if (!url) {
    return [];
  }
  if (/^webcals:\/\//i.test(url)) {
    return [url.replace(/^webcals:\/\//i, 'https://')];
  }
  if (/^webcal:\/\//i.test(url)) {
    return [url.replace(/^webcal:\/\//i, 'https://'), url.replace(/^webcal:\/\//i, 'http://')];
  }
  return [url];
};

const looksLikeIcs = (text) => /BEGIN:VCALENDAR/i.test(`${text || ''}`.slice(0, 4096));

// A provider or a proxy can stop in the middle of a calendar and still answer 200. The events that are missing then would
// look like deleted ones. A file may hold several calendars, each with its own end.
const isIcsComplete = (text) => {
  const count = (line) => (text.match(line) || []).length;
  return count(/^END:VCALENDAR/gim) >= count(/^BEGIN:VCALENDAR/gim);
};

// axios `beforeRedirect` hook: every hop of a redirect chain gets the same URL checks as the first request,
// otherwise a harmless public URL could bounce the request to a blocked address.
const assertSafeRedirectTarget = (options = {}) => {
  const host = `${options.hostname || options.host || ''}`;
  const hostPart = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  const port = options.port ? `:${options.port}` : '';
  assertCalendarLink(`${options.protocol || 'https:'}//${hostPart}${port}${options.path || '/'}`, 'Redirect target');
};

const incompleteCalendar = () => refusal('incomplete', 'The calendar arrived incomplete. Mirrorial will try again later.');
const ICS_NOT_A_CALENDAR_MESSAGE = 'The link did not return a calendar (ICS) file. Check that you copied the iCal/subscription link and that it is shared.';
const noCalendar = () => refusal('format', ICS_NOT_A_CALENDAR_MESSAGE);

// What went wrong, as a code for the page and as a sentence a non-technical user can act on. The codes are those of
// live/errors.js, and: address, incomplete, too_large, no_link. The sentence never includes hosts, IPs or headers.
const explainFetchError = (error) => {
  if (error?.expose === true) {
    return { code: error.code || '', message: error.message };
  }
  // follow-redirects wraps anything thrown inside `beforeRedirect` into a generic ERR_FR_REDIRECTION_FAILURE
  // (the original PublicError is not kept), so the code is the only reliable signal. The only thing that
  // throws there is the URL guard, so the cause is always "redirect to a blocked address".
  if (error?.code === 'ERR_FR_REDIRECTION_FAILURE') {
    return { code: 'address', message: 'The calendar link redirects to an address that is not allowed.' };
  }
  if (error?.code === 'ERR_FR_TOO_MANY_REDIRECTS') {
    return { code: 'address', message: 'The calendar link redirects too many times.' };
  }
  const status = error?.response?.status;
  if (status === 401 || status === 403) {
    return { code: 'auth', message: 'The calendar server refused access. Check the link, or the username and password.' };
  }
  if (status === 404 || status === 410) {
    return { code: 'not_found', message: 'The calendar link was not found. It may have been reset or un-shared.' };
  }
  if (status === 429) {
    return { code: 'limit', message: 'The calendar server is limiting requests. Mirrorial will try again later.' };
  }
  if (status >= 500) {
    return { code: 'network', message: `The calendar server reported an error (${status}). Mirrorial will try again later.` };
  }

  const code = `${error?.code || ''}`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return { code: 'network', message: 'The calendar server name could not be found. Check the link and the internet connection.' };
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
    return { code: 'network', message: 'The calendar server refused the connection.' };
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNABORTED') {
    return { code: 'network', message: 'The calendar server did not answer in time.' };
  }
  if (code === 'ERR_FR_MAX_BODY_LENGTH_EXCEEDED' || /maxContentLength/i.test(`${error?.message || ''}`)) {
    return { code: 'too_large', message: 'The calendar file is too large.' };
  }
  return { code: 'network', message: 'The calendar could not be loaded.' };
};
const describeFetchError = (error) => explainFetchError(error).message;

// Fetches the first candidate that answers with a calendar. `request(url)` must return the response body text.
const fetchSubscriptionText = async ({ url, request }) => {
  const candidates = getSubscriptionUrlCandidates(url);
  if (candidates.length === 0) {
    throw refusal('no_link', 'No calendar link configured.');
  }

  let lastError = null;
  for (const candidate of candidates) {
    try {
      assertCalendarLink(candidate);
      const text = await request(candidate);
      if (!looksLikeIcs(text)) {
        throw noCalendar();
      }
      if (!isIcsComplete(text)) {
        throw incompleteCalendar();
      }
      return { text, url: candidate };
    } catch (error) {
      lastError = error;
      // A blocked address is never retried over another scheme.
      if (error?.expose === true && /blocked/i.test(error.message)) {
        break;
      }
    }
  }
  throw lastError;
};

module.exports = {
  ICS_NOT_A_CALENDAR_MESSAGE,
  MAX_ICS_BYTES,
  assertCalendarLink,
  assertSafeRedirectTarget,
  describeFetchError,
  explainFetchError,
  fetchSubscriptionText,
  getSubscriptionUrlCandidates,
  incompleteCalendar,
  looksLikeIcs,
  noCalendar,
};
