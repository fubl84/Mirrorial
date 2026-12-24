// The keys, passwords and addresses in secrets.json: { version: 2, secrets: { [name]: { value, address, user } } }.
//
// An address and its key are one secret, so no save, no earlier state and no backup file can send a stored key to another
// address. Of a calendar the link itself is the secret. A page only learns that something is stored, and for which address.

const { getSubscriptionUrlCandidates } = require('../calendar/subscription');
const { PublicError } = require('../security/errors');
const { assertSafeOutboundUrl, isSafeOutboundUrl } = require('../security/urlGuard');
const { isObject } = require('../runtime/jsonStore');

const MOST_CHARACTERS = 4000;

//   hasAddress    it belongs to an address that the family enters
//   mayLackKey    an own server or a calendar can work without a key
//   needsAddress  '' is no address
const NAMES = {
  'google.clientSecret': {},
  homeAssistant: { hasAddress: true, needsAddress: true },
  'weather.openweathermap': {},
  'routes.google': {},
  'routes.openrouteservice': { hasAddress: true }, // '' is the public server. An own one is only asked with a key too
  'flights.aviationstack': {},
  'ai.anthropic': {},
  'ai.openai': {},
  'ai.google': {},
  'ai.custom': { hasAddress: true, mayLackKey: true }, // '' is a server on the mirror itself
};
const CALENDAR = { hasAddress: true, needsAddress: true, mayLackKey: true };

const CALENDAR_PREFIX = 'calendar.';
const nameOfCalendar = (id) => `${CALENDAR_PREFIX}${id}`;
const calendarOf = (name) => (name.startsWith(CALENDAR_PREFIX) ? name.slice(CALENDAR_PREFIX.length) : null);
const kindOf = (name) => {
  if (calendarOf(name)) return CALENDAR;
  return Object.prototype.hasOwnProperty.call(NAMES, name) ? NAMES[name] : null;
};

const textOf = (value) => (typeof value === 'string' ? value : '');
const recordOf = ({ value, address, user }) => ({ value: textOf(value), address: textOf(address), user: textOf(user) });

const readSecretsFile = (file) => Object.fromEntries(Object.entries(isObject(file?.secrets) ? file.secrets : {})
  .filter(([, secret]) => isObject(secret))
  .map(([name, secret]) => [name, recordOf(secret)]));

// The address that is asked: webcal:// is what a calendar program makes of https://.
const webAddressOf = (address) => getSubscriptionUrlCandidates(address)[0] ?? '';

const hostOf = (link) => {
  try {
    return new URL(webAddressOf(link)).host;
  } catch (error) {
    return '';
  }
};

// What a page may know about one secret.
const outlineOf = (name, secret) => (secret
  ? { host: calendarOf(name) ? hostOf(secret.address) : secret.address, user: secret.user }
  : false);

const namesFor = ({ calendars }) => [...Object.keys(NAMES), ...calendars.sources.map(({ id }) => nameOfCalendar(id))];

const outlineAll = (values, secrets) => Object.fromEntries(namesFor(values).map((name) => [name, outlineOf(name, secrets[name])]));

const refuse = (details, code) => { throw new PublicError(details, 422, code); };

// Whether a record out of a file can be stored: a key never comes without its address.
const isSecret = (name, secret) => kindOf(name) !== null && isObject(secret)
  && [secret.value, secret.address, secret.user].every((part) => typeof part === 'string' && part.length <= MOST_CHARACTERS)
  && (!secret.address || isSafeOutboundUrl(webAddressOf(secret.address)));

const assertAddress = (address) => {
  try {
    assertSafeOutboundUrl(webAddressOf(address), 'The address');
  } catch (error) {
    refuse(error.message, 'address');
  }
};

// A copied key can bring a line break or an invisible character along. axios leaves these out when it asks, so the test would say
// yes to a key that the display cannot send. A password of a calendar can have any character.
const typedValue = (name, value) => (calendarOf(name) ? value.trim() : value.replace(/[^\x21-\x7e]/g, ''));

// "homeassistant.local:8123" is what people type and what the bar of a browser shows. A thing at home seldom speaks https, a
// service in the internet always does.
const AT_HOME = /^(\[[0-9a-f:]+\]|[^/:.]+|[^/:]+\.(local|lan|home|box|internal|arpa)|\d+(\.\d+){3})(:|\/|$)|^[^/]+:\d+(\/|$)/i;
const wholeAddress = (typed) => (!typed || /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `${AT_HOME.test(typed) ? 'http' : 'https'}://${typed}`);

// What somebody entered -> the secret to store. The stored key goes on only when its address stays the same.
//   asked  { value?, address?, user? }
const nextSecret = (name, asked, stored) => {
  const kind = kindOf(name);
  [asked.value, asked.address, asked.user].filter((entry) => entry !== undefined).forEach((entry) => {
    if (typeof entry !== 'string') refuse('A key, an address and a user are texts.', 'wrong_type');
    if (entry.length > MOST_CHARACTERS) refuse('This is too long for a key or an address.', 'too_long');
  });
  if (asked.address !== undefined && !kind.hasAddress) refuse('This key always goes to the same address.', 'unknown');

  const typed = wholeAddress((asked.address ?? stored?.address ?? '').trim());
  const address = calendarOf(name) ? typed : typed.replace(/\/+$/, '');
  const isNewAddress = address !== (stored?.address ?? '');
  if (isNewAddress && asked.value === undefined) refuse('A new address needs its key.', 'key_missing');
  const value = asked.value === undefined ? stored?.value ?? '' : typedValue(name, asked.value);
  if (!value && !kind.mayLackKey) refuse('Enter the key.', 'key_missing');
  if (!address && kind.needsAddress) refuse('Enter the address.', 'address');
  if (address) assertAddress(address);
  return { value, address, user: (asked.user ?? (isNewAddress ? '' : stored?.user) ?? '').trim() };
};

module.exports = {
  calendarOf, isSecret, kindOf, nameOfCalendar, nextSecret, outlineAll, outlineOf, readSecretsFile, recordOf,
};
