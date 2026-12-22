// The title of an event, as the whole app gets it.

// What the calendar sync writes when an event has no title. It is for lists on a screen, not a title.
const NO_TITLE = '(No title)';

// Nobody reads more than this on a mirror. The names in a title are searched word by word: one of 40,000 characters, from
// whoever writes into a subscribed calendar, would stop the server for minutes.
const LONGEST = 200;

const cut = (text) => `${text.slice(0, LONGEST).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`;
const titleOf = (text) => (text.length > LONGEST ? cut(text) : text) || NO_TITLE;

module.exports = { NO_TITLE, titleOf };
