// How long an update waits, in seconds. A Raspberry Pi Zero 2 W is slow and short of memory.
module.exports = {
  download: 2 * 60 * 60, // of a package. A Wi-Fi that is so slow gets on with it at the next try
  trial: 300, // until the backend of a trial has a card and the page. The mirror goes on meanwhile
  answer: 180, // until the backend has a card after it was started
  picture: 180, // until a display has drawn
  quiet: 60, // so long both have to stay before a new version is confirmed
  look: 1, // between two looks at a service
  tries: [2, 5, 10, 20, 30], // between tries of the download that have brought nothing
};
