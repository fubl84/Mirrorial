const { createHash } = require('node:crypto');
const { PublicError, answerWithError } = require('../security/errors');
const { toLegacyBrief } = require('./card');

// The brief over HTTP. The display reads /api/display/context, everything else is for the admin.

const MIN_SEARCH = 2;
const MAX_TEXT = 500;

const textOf = (value) => (typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : '');

// The calendars are read for some weeks only, and the last date that a computer knows has no next day.
const FURTHEST_LOOK = 366 * 24 * 3600000;
const readTime = (at) => {
  if (at === undefined) return undefined;
  const time = Date.parse(at);
  if (!(Math.abs(time - Date.now()) <= FURTHEST_LOOK)) throw new PublicError('"at" has to be a date with a time, within a year from now.', 400, 'time_out_of_reach');
  return time;
};

const registerBriefRoutes = (app, { briefService: service, limitExpensive }) => {
  const answer = (failure, handler) => async (req, res) => {
    try {
      res.json(await handler(req, res));
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };

  app.get('/api/display/context', answer('Failed to build the brief', async (req, res) => {
    const { card, birthdays } = await service.card(req.query.locale);
    // `brief` and `activeTrip` are for a display of the last release: backend and display are updated one after the other.
    const payload = { schema: 2, card, birthdays, brief: toLegacyBrief(card), activeTrip: null };
    res.set('ETag', `"${createHash('sha1').update(JSON.stringify(payload)).digest('hex')}"`);
    return { ...payload, generatedAt: new Date().toISOString() };
  }));

  app.get('/api/brief/explain', answer('Failed to explain the brief', (req) => service.explain({ at: readTime(req.query.at), locale: req.query.locale })));

  app.get('/api/brief/questions', answer('Failed to read the questions', async () => ({ questions: await service.questions() })));

  app.get('/api/brief/rules', answer('Failed to read the rules', async () => ({ rules: await service.rules() })));

  app.post('/api/brief/rules', limitExpensive, answer('Failed to save the rule', (req) => service.saveRule(req.body?.rule)));

  app.post('/api/brief/rules/parse', answer('Failed to read the answer', (req) => service.parse(textOf(req.body?.text), req.body?.eventId)));

  app.delete('/api/brief/rules/:id', answer('Failed to delete the rule', (req) => service.deleteRule(req.params.id)));

  app.get('/api/brief/sources', answer('Failed to read the sources', async () => ({ sources: await service.sources() })));

  app.post('/api/brief/sources/:id/test', limitExpensive, answer('Failed to test the source', async (req) => {
    const result = await service.testSource(req.params.id);
    if (!result) throw new PublicError('There is no such source.', 404, 'no_such_source');
    return result;
  }));

  app.get('/api/brief/places', limitExpensive, answer('Failed to search for the place', async (req) => {
    const text = textOf(req.query.q);
    return { places: text.length < MIN_SEARCH ? [] : await service.findPlaces(text, { isForWeather: req.query.for === 'weather' }) };
  }));
};

module.exports = { registerBriefRoutes };
