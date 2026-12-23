// The settings over HTTP: reading and saving them, and the earlier states.
// test/fixtures/contract/ has an example of every answer.

const { answerWithError } = require('../security');
const { moduleTypes } = require('./moduleTypes');
const { outlineAll } = require('./secrets');
const { NAMES } = require('./sections');
const { VERSION } = require('./store');

// Sections that the brief is made of.
const FOR_BRIEF = ['brief', 'rules', 'people', 'connections', 'system'];

const registerSettingsRoutes = (app, { briefService, settings, syncCalendarData }) => {
  const answer = (failure, handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };

  // What has to be worked out anew. It starts after the answer, so nobody waits for it: one read of the calendars, which ends
  // with the brief, or only the brief.
  const followUp = (sections) => {
    if (sections.includes('calendars')) syncCalendarData().catch((error) => console.error('Calendar sync failed:', error.message));
    else if (sections.some((name) => FOR_BRIEF.includes(name))) briefService.build('settings');
  };

  // Everything is another state now. The page asks for the rules again right after this, so the brief has to know them first.
  const answerReplaced = async (res, { status, answer: body, changed }) => {
    if (changed.includes('rules')) await briefService.build('settings');
    res.status(status).json(body);
    followUp(changed);
  };

  // ---- settings ----

  app.get('/api/settings', answer('The settings could not be read', async (req, res) => {
    const { values, secrets } = await settings.read();
    const sections = settings.outline(values, NAMES.filter((name) => name !== 'rules'));
    res.json({ version: VERSION, sections, secrets: outlineAll(values, secrets), moduleTypes });
  }));

  app.put('/api/settings', answer('The settings were not saved', async (req, res) => {
    const saved = await settings.save(req.body);
    res.status(saved.status).json(saved.answer);
    followUp(saved.changed);
  }));

  // ---- earlier states ----

  app.get('/api/history', answer('The earlier states could not be read', async (req, res) => {
    res.json(await settings.listStates());
  }));

  app.post('/api/history/:id/restore', answer('The mirror did not go back', async (req, res) => {
    await answerReplaced(res, await settings.restore(Number(req.params.id), req.body?.newest));
  }));
};

module.exports = { registerSettingsRoutes };
