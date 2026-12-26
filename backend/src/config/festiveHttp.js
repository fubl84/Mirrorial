// "Show it now" of the festive days over HTTP.

const { answerWithError } = require('../security');
const { LOOKS, TRY_OUT_MODES, withTryOut } = require('./festive');

const registerFestiveRoutes = (app, { limitExpensive, settings }) => {
  // Shows a festive mode on the mirror at once, for two minutes, on any day. The display sees that the file changed.
  app.post('/api/festive/try-out', limitExpensive, async (req, res) => {
    const { mode, look, animations } = req.body ?? {};
    if (!TRY_OUT_MODES.includes(mode)) {
      return res.status(400).json({ error: `mode must be one of: ${TRY_OUT_MODES.join(', ')}.`, code: 'not_a_choice' });
    }
    if (look !== undefined && !LOOKS.includes(look)) {
      return res.status(400).json({ error: `look must be one of: ${LOOKS.join(', ')}.`, code: 'not_a_choice' });
    }
    if (animations !== undefined && typeof animations !== 'boolean') {
      return res.status(400).json({ error: 'animations must be true or false.', code: 'not_a_choice' });
    }
    try {
      const { festive: { tryOut: { until } } } = await settings.showNow((mirror) => withTryOut(mirror, { mode, look, animations }, Date.now()));
      return res.json({ success: true, until });
    } catch (error) {
      return answerWithError(res, 'Failed to show it on the mirror', error);
    }
  });
};

module.exports = { registerFestiveRoutes };
