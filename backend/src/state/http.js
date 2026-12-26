// How the mirror and its services are doing. The page asks every 30 seconds while somebody looks at it, so nothing here reads
// the calendars or costs money. test/fixtures/contract/ has an example of every answer.

const { heldIn } = require('../config/scenesHttp');
const { readJsonIfExists, readRuntimeJsonIfExists } = require('../runtime/files');
const { answerWithError } = require('../security');
const { createConnections } = require('./connections');
const { createVersions } = require('./versions');

const registerStateRoutes = (app, things) => {
  const { limitExpensive, paths, pin, signs, startedAt } = things;
  const connections = createConnections(things);
  things.noteTakenKey = connections.noteTaken; // for settings/http.js
  const versions = createVersions(things);

  app.get('/api/state', async (req, res) => {
    try {
      const { width = null, height = null } = await readRuntimeJsonIfExists(paths.displayStatus, {});
      const { lastSeenAt, shown } = signs.last();
      const now = heldIn(await readJsonIfExists(paths.config, {}));
      res.json({
        mirror: { lastSeenAt, shown, width, height, startedAt: startedAt(), now },
        connections: await connections.read(),
        versions: await versions.read(),
        hasPin: await pin.isSet(),
      });
    } catch (error) {
      answerWithError(res, 'The state of the mirror could not be read', error);
    }
  });

  // "Test now". It answers 200 also when the service does not work: the test itself has.
  app.post('/api/connections/:id/test', limitExpensive, async (req, res) => {
    try {
      res.json(await connections.test(req.params.id));
    } catch (error) {
      answerWithError(res, 'The service was not tested', error);
    }
  });
};

module.exports = { registerStateRoutes };
