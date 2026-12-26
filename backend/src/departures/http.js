// The departures for the wall and for the live picture, and what the page needs to choose a stop and its lines. Every question comes
// in the body and not in the address, because the stop of a family says where it lives, and addresses are kept in many places.

const { createHttp } = require('../live');
const { PublicError, answerWithError } = require('../security/errors');
const { configRules } = require('../settings/moduleTypes');
const { resolveTimeZone } = require('../time/zone');
const { createDepartures } = require('./service');
const { createStops } = require('./stops');

const SHORTEST = 2; // characters of a search
const LONGEST = 200;

const readTile = ({ stop, lines = [] }) => {
  const tile = { stop, walkMinutes: 0, lines };
  if (configRules.departures.problems(tile).length || !stop.name.trim() || stop.lat === null) throw new PublicError('A stop with its name and its spot is needed.', 400, 'unreadable');
  return tile;
};

const registerDepartureRoutes = (app, { limitExpensive, settings }) => {
  const http = createHttp();
  const departures = createDepartures({
    http,
    now: Date.now,
    readZone: async () => resolveTimeZone((await settings.read()).values.system.system.timezone),
  });
  const stops = createStops({
    http,
    now: Date.now,
    readHome: async () => {
      const { people, brief } = (await settings.read()).values;
      const { latitude: lat, longitude: lon, name = '' } = people.household.home.location ?? {};
      return { lat, lon, town: name, privacyMode: brief.services.llm.privacyMode };
    },
  });
  const answer = (failure, handler) => [limitExpensive, async (req, res) => {
    try {
      res.json(await handler(req));
    } catch (error) {
      answerWithError(res, failure, error);
    }
  }];

  app.post('/api/display/departures', answer('Failed to read the departures', ({ body }) => {
    const { stop, lines } = readTile(body ?? {});
    return departures.read(stop, lines);
  }));

  app.post('/api/departures/lines', answer('Failed to read the lines', async ({ body }) => ({ lines: await departures.lines(readTile({ stop: body?.stop }).stop) })));

  // Without a text it is those around the home.
  app.post('/api/departures/stops', answer('Failed to search for the stop', async ({ body }) => {
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, LONGEST) : '';
    if (!text) return { stops: await stops.near() };
    return { stops: text.length < SHORTEST ? [] : await stops.find(text) };
  }));
};

module.exports = { registerDepartureRoutes };
