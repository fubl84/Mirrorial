// The settings over HTTP: reading and saving them, the keys and the earlier states.
// test/fixtures/contract/ has an example of every answer.

const { isDeepStrictEqual } = require('node:util');
const { PublicError, answerWithError } = require('../security');
const { isObject } = require('../runtime/jsonStore');
const { moduleTypes } = require('./moduleTypes');
const {
  calendarOf, kindOf, nextSecret, outlineAll, outlineOf,
} = require('./secrets');
const { testSecret } = require('./secretTests');
const { NAMES } = require('./sections');
const { VERSION, idsOf } = require('./store');

// Sections that the brief is made of, and the keys it uses.
const FOR_BRIEF = ['brief', 'rules', 'people', 'connections', 'system'];
const FOR_BRIEF_KEY = /^(ai|routes|flights)\./;

const registerSettingsRoutes = (app, {
  briefService, limitExpensive, settings, syncCalendarData,
}) => {
  const answer = (failure, handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };

  // What has to be worked out anew. It starts after the answer, so nobody waits for it: one read of the calendars, which ends
  // with the brief, or only the brief.
  const followUp = ({ sections = [], secrets = [] }) => {
    if (sections.includes('calendars') || secrets.some(calendarOf)) syncCalendarData().catch((error) => console.error('Calendar sync failed:', error.message));
    else if (sections.some((name) => FOR_BRIEF.includes(name)) || secrets.some((name) => FOR_BRIEF_KEY.test(name))) briefService.build('settings');
  };

  // Everything is another state now. The page asks for the rules again right after this, so the brief has to know them first.
  const answerReplaced = async (res, { status, answer: body, changed }) => {
    if (changed.includes('rules')) await briefService.build('settings');
    res.status(status).json(body);
    followUp({ sections: changed });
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
    followUp({ sections: saved.changed });
  }));

  // ---- keys ----

  const knownSecret = async (name) => {
    const { values, secrets } = await settings.read();
    if (!kindOf(name) || (calendarOf(name) && !idsOf(values).includes(calendarOf(name)))) {
      throw new PublicError('There is no such key.', 404, 'no_such_key');
    }
    return { values, stored: secrets[name] };
  };

  const storeSecret = async (res, name, seen, secret) => {
    await settings.commit(({ secrets: { [name]: present, ...others } }) => {
      // It decided which key goes to which address.
      if (!isDeepStrictEqual(present, seen)) throw new PublicError('Somebody else has just changed this key.', 409, 'changed');
      return { secrets: secret ? { ...others, [name]: secret } : others };
    });
    res.json({ secrets: { [name]: outlineOf(name, secret) } });
    followUp({ secrets: [name] });
  };

  app.put('/api/secrets/:name', limitExpensive, answer('The key was not saved', async (req, res) => {
    const { name } = req.params;
    const asked = isObject(req.body) ? req.body : {};
    const { values, stored } = await knownSecret(name);
    const secret = nextSecret(name, asked, stored);
    if (asked.untested !== true) await testSecret(name, secret, values);
    await storeSecret(res, name, stored, secret);
  }));

  app.delete('/api/secrets/:name', answer('The key was not removed', async (req, res) => {
    const { name } = req.params;
    const { stored } = await knownSecret(name);
    await storeSecret(res, name, stored, null);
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
