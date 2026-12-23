// The number of a calendar by link:
//   a link              <source>
//   a CalDAV calendar   <source>:<8 characters of the hash of its path>
// A link is a password, so it stands in no number and in no name.

const { createHash } = require('crypto');

//   href  where a calendar of a CalDAV account lies, as its server says it
const calendarNumber = ({ id, type, url }, href = '') => {
  if (type !== 'caldav') return id;
  const path = URL.canParse(href, url) ? new URL(href, url).pathname : href;
  return `${id}:${createHash('sha256').update(path).digest('hex').slice(0, 8)}`;
};

// What a calendar without a name is called.
const hostOf = (link) => (URL.canParse(link) ? new URL(link).host : '');

module.exports = { calendarNumber, hostOf };
