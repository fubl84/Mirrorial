// While the mirror changes its version nothing is stored: the settings of before can still come back, and what somebody saves in these
// minutes would be gone.

const { PublicError, answerWithError } = require('../security/errors');

const READS = ['GET', 'HEAD', 'OPTIONS'];
// The others that store nothing a family would miss. A route that is not here is refused, so a new one is safe without this list.
const GO_ON = [
  /^\/updates\//,
  /^\/display\//, // what the display sends
  /^\/departures\//,
  /^\/system\/[^/]+$/,
  /^\/security\/(login|device-key)$/,
  /^\/brief\/rules\/parse$/,
  /^\/calendars\/read$/,
  /^\/(calendars|connections)\/[^/]+\/test$/,
  /^\/backup\/with-keys$/,
];
const storesNothing = ({ method, path, body }) => READS.includes(method) || GO_ON.some((route) => route.test(path)) || (path === '/backup' && body?.check === true);

//   isChanging  () => Promise, see http.js
const refuseChanges = (isChanging) => async (req, res, next) => {
  if (storesNothing(req) || !await isChanging()) return next();
  return answerWithError(res, 'Nothing was saved', new PublicError('The mirror is changing its version. Save again in a few minutes.', 503, 'updating'));
};

module.exports = { refuseChanges };
