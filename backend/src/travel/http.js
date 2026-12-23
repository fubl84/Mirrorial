// The ways of the travel module over HTTP.

const { answerWithError } = require('../security');

const registerTravelRoutes = (app, { computeTravelTimeItems, limitExpensive, readTravelTimeDebug }) => {
  app.post('/api/display/travel-time', limitExpensive, async (req, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const travelSnapshot = await computeTravelTimeItems({ items });
      res.json({
        updatedAt: travelSnapshot.updatedAt,
        items: travelSnapshot.items,
      });
    } catch (error) {
      answerWithError(res, 'Failed to build travel time items', error);
    }
  });

  app.get('/api/debug/travel-time', async (req, res) => {
    try {
      const debug = await readTravelTimeDebug();
      res.json(debug);
    } catch (error) {
      answerWithError(res, 'Failed to read Travel Time debug log', error);
    }
  });
};

module.exports = { registerTravelRoutes };
