// One calendar by link, made whole: whatever stands in a file or comes from an older version becomes something that every part
// of the backend can read.

const { parseOwnerEmails } = require('./icsMeta');

const textOf = (value) => (typeof value === 'string' ? value : '');

const normalizeCalendarSource = (source = {}, index = 0) => ({
  id: source.id || `calendar_source_${index + 1}`,
  type: source.type === 'caldav' ? 'caldav' : 'ics',
  name: source.name || '',
  enabled: source.enabled !== false,
  url: textOf(source.url).trim(),
  username: textOf(source.username).trim(),
  color: textOf(source.color),
  ownerEmails: parseOwnerEmails(source.ownerEmails),
});

module.exports = { normalizeCalendarSource };
