// "Show this for one hour" of the times of day over HTTP. The display ends it by itself, so nobody has to take it out of the file.

const { answerWithError } = require('../security');

const SCENES = ['morning', 'day', 'night'];
const HOUR_MS = 60 * 60 * 1000; // as `heldTime` in display_app/lib/services/day_scene.dart

// What a config.json holds for a while, or null. An end that is more than an hour away is from before the clock of the mirror was
// set back, and the display does not count it either.
const heldIn = ({ scenes }) => {
  const left = Date.parse(scenes?.now?.until) - Date.now();
  return scenes?.enabled && left > 0 && left <= HOUR_MS ? scenes.now : null;
};

const registerSceneRoutes = (app, { limitExpensive, settings }) => {
  // One of them at once, as it is saved. `null` ends it.
  app.post('/api/scenes/now', limitExpensive, async (req, res) => {
    const { scene } = req.body ?? {};
    if (scene !== null && !SCENES.includes(scene)) {
      return res.status(400).json({ error: `scene must be null or one of: ${SCENES.join(', ')}.`, code: 'not_a_choice' });
    }
    try {
      const { scenes: { now } } = await settings.showNow(({ scenes }) => ({
        scenes: { ...scenes, ...(scene && scenes.enabled && { now: { scene, until: new Date(Date.now() + HOUR_MS).toISOString() } }) },
      }));
      return res.json({ success: true, until: now?.until ?? null });
    } catch (error) {
      return answerWithError(res, 'Failed to show it on the mirror', error);
    }
  });
};

module.exports = { heldIn, registerSceneRoutes };
