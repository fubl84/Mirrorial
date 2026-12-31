// What is in the air, for the wall and for the live picture.

const { createHttp } = require('../live');
const { answerWithError } = require('../security/errors');
const { partsOnMirror } = require('../settings/onMirror');
const { readPlace } = require('../weather/http');
const { createAir } = require('./service');

const placeOf = ({ lat, lon, location }) => (lat === null ? { text: location.trim() } : { lat, lon });
const isPlace = ({ lat, text }) => lat !== undefined || Boolean(text);

const registerAirRoutes = (app, things) => {
  const { limitExpensive, settings, weather } = things;
  const air = createAir({ http: createHttp(), now: Date.now, locate: weather.locate });

  // For the daily brief: what is raised of all that the family has chosen in its tile. Without a tile on the mirror nobody is asked.
  things.readAirOfFamily = async () => {
    const parts = partsOnMirror((await settings.read()).values.mirror);
    const tile = parts.find(({ type }) => type === 'air');
    const place = parts.filter(({ type }) => type === 'weather').map(({ config }) => placeOf(config)).find(isPlace);
    if (!tile || !place) return [];
    const { pollen, ...others } = tile.config;
    const chosen = { ...pollen, ...others };
    return (await air.read(place)).raised.filter(({ what }) => chosen[what]);
  };

  app.get('/api/display/air', limitExpensive, async (req, res) => {
    try {
      res.json(await air.read(readPlace(req.query)));
    } catch (error) {
      answerWithError(res, 'Failed to read what is in the air', error);
    }
  });
};

module.exports = { registerAirRoutes };
