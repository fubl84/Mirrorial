// Whom this mirror takes updates from. A test has its own.

// A plain folder on the web: latest.json, and <version>/mirrorial-<version>-<arch>.tar.gz
const SERVER = 'https://updates.flamingbattenberg.de/mirrorial/';

// The public keys of the developer, as scripts/release/make_key.js prints them. Without one no offer is taken. Two at a time make it
// possible to change to another key: the mirrors have to know the new one before it signs alone.
const KEYS = [
  'MCowBQYDK2VwAyEA0DCKDxpp06IB+RsesgM+53668/iBxltkQyZz1X+hows=',
];

module.exports = { KEYS, SERVER };
