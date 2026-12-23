// The ways of the travel module over HTTP.

const { safeDetails, statusFor } = require('../security');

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
      res.status(statusFor(error)).json({ error: 'Failed to build travel time items', details: safeDetails(error) });
    }
  });

  app.get('/api/debug/travel-time', async (req, res) => {
    try {
      const debug = await readTravelTimeDebug();
      res.json(debug);
    } catch (error) {
      res.status(statusFor(error)).json({ error: 'Failed to read Travel Time debug log', details: safeDetails(error) });
    }
  });
};

module.exports = { registerTravelRoutes };
