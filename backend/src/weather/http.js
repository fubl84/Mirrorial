// The weather for the wall and for the live picture.

const path = require('node:path');
const { createHttp } = require('../live');
const { createJsonStore } = require('../runtime/jsonStore');
const { PublicError, answerWithError } = require('../security/errors');
const { createWeather } = require('./service');

const LONGEST_NAME = 200;

const readPlace = ({ lat, lon, q }) => {
  const [latitude, longitude] = [lat, lon].map((text) => (typeof text === 'string' && text.trim() ? Number(text) : NaN));
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { lat: latitude, lon: longitude };
  const text = typeof q === 'string' ? q.trim() : '';
  if (!text || text.length > LONGEST_NAME) throw new PublicError('"lat" and "lon" or the name "q" of a place are needed.', 400, 'unreadable');
  return { text };
};

const registerWeatherRoutes = (app, things) => {
  const { limitExpensive, paths, settings } = things;
  const weather = createWeather({
    http: createHttp(),
    store: createJsonStore(path.join(paths.cache, 'weather-places.json')),
    now: Date.now,
    readService: async () => {
      const { values, secrets } = await settings.read();
      const { provider } = values.connections.services.weather;
      return { id: provider, key: secrets[`weather.${provider}`]?.value ?? null };
    },
  });
  things.weather = weather; // state/http.js is registered after this and says how the service is doing

  app.get('/api/display/weather', limitExpensive, async (req, res) => {
    try {
      res.json(await weather.read(readPlace(req.query)));
    } catch (error) {
      answerWithError(res, 'Failed to read the weather', error);
    }
  });
};

module.exports = { readPlace, registerWeatherRoutes };
