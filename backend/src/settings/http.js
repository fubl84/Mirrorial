// The settings over HTTP: reading and saving them, the keys, the earlier states and the backup file.
// test/fixtures/contract/ has an example of every answer.

const { isDeepStrictEqual } = require('node:util');
const {
  PublicError, answerWithError, createRateLimiter, rateLimitMiddleware,
} = require('../security');
const { isObject } = require('../runtime/jsonStore');
const { getLocalDateKey, resolveTimeZone } = require('../time/zone');
const { pack, unpack } = require('./backup');
const { moduleTypes } = require('./moduleTypes');
const {
  calendarOf, kindOf, nextSecret, outlineAll, outlineOf,
} = require('./secrets');
const { testSecret } = require('./secretTests');
const { NAMES } = require('./sections');
const { VERSION, idsOf } = require('./store');

const BACKUP_LIMIT = { windowMs: 60000, max: 20 };

// Sections that the brief is made of, and the keys it uses.
const FOR_BRIEF = ['brief', 'rules', 'people', 'connections', 'system'];
const FOR_BRIEF_KEY = /^(ai|routes|flights)\./;

const registerSettingsRoutes = (app, things) => {
  const {
    briefService, checkAccessCode, limitExpensive, oldCopies, settings, syncCalendarData,
  } = things;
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
  const answerReplaced = async (res, { status, answer: body, changed, changedSecrets }) => {
    const isBriefDone = changed.includes('rules');
    if (isBriefDone) await briefService.build('settings');
    res.status(status).json(body);
    followUp({ sections: changed.filter((name) => !isBriefDone || name === 'calendars'), secrets: changedSecrets });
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

  //   -> the key for the answer
  const storeSecret = async (name, seen, secret) => {
    await settings.commit(({ secrets: { [name]: present, ...others } }) => {
      // It decided which key goes to which address.
      if (!isDeepStrictEqual(present, seen)) throw new PublicError('Somebody else has just changed this key.', 409, 'changed');
      return { secrets: secret ? { ...others, [name]: secret } : others };
    });
    return { [name]: outlineOf(name, secret) };
  };

  app.put('/api/secrets/:name', limitExpensive, answer('The key was not saved', async (req, res) => {
    const { name } = req.params;
    const asked = isObject(req.body) ? req.body : {};
    const { values, stored } = await knownSecret(name);
    const secret = nextSecret(name, asked, stored);
    const isTested = asked.untested !== true;
    if (isTested) await testSecret(name, secret, values);
    const secrets = await storeSecret(name, stored, secret);
    if (isTested) things.noteTakenKey(name, secret);
    res.json({ secrets });
    followUp({ secrets: [name] });
  }));

  app.delete('/api/secrets/:name', answer('The key was not removed', async (req, res) => {
    const { name } = req.params;
    const { stored } = await knownSecret(name);
    const secrets = await storeSecret(name, stored, null);
    // It is gone from the settings, also when the copies cannot be read.
    const inCopies = await oldCopies.holding([stored?.value, calendarOf(name) && stored?.address]).catch((error) => {
      console.error(`[settings] The old copies could not be read: ${error.message}`);
      return null;
    });
    res.json({ secrets, oldCopies: inCopies });
    followUp({ secrets: [name] });
  }));

  // ---- old copies ----

  app.get('/api/settings/old-copies', answer('The old copies could not be read', async (req, res) => {
    res.json({ oldCopies: await oldCopies.list() });
  }));

  app.delete('/api/settings/old-copies/:name', answer('The old copy was not deleted', async (req, res) => {
    if (!await oldCopies.remove(req.params.name)) throw new PublicError('There is no such copy.', 404, 'no_such_copy');
    res.json({ oldCopies: await oldCopies.list() });
  }));

  // ---- earlier states ----

  app.get('/api/history', answer('The earlier states could not be read', async (req, res) => {
    res.json(await settings.listStates());
  }));

  app.post('/api/history/:id/restore', answer('The mirror did not go back', async (req, res) => {
    await answerReplaced(res, await settings.restore(Number(req.params.id), req.body?.newest));
  }));

  // ---- backup ----

  const limitBackups = rateLimitMiddleware(createRateLimiter(BACKUP_LIMIT));

  const sendBackup = async (res, withKeys) => {
    const { values, secrets } = await settings.read();
    const now = Date.now();
    const day = getLocalDateKey(now, resolveTimeZone(values.system.system.timezone));
    const saved = Object.entries(outlineAll(values, secrets)).filter(([, outline]) => outline).map(([name]) => [name, secrets[name]]);
    res.set('Content-Disposition', `attachment; filename="mirrorial-${day}${withKeys ? '-with-keys' : ''}.json"`);
    res.json(pack({ values, secrets: withKeys ? Object.fromEntries(saved) : null, version: VERSION, now }));
  };

  app.get('/api/backup', limitBackups, answer('The backup file could not be made', (req, res) => sendBackup(res, false)));

  // The code comes in the body, because an address is written to the log.
  app.post('/api/backup/with-keys', answer('The backup file could not be made', async (req, res) => {
    checkAccessCode(req.body?.code);
    await sendBackup(res, true);
  }));

  // { file, newest, code? } loads the file, { file, check: true, code? } only says what would change.
  app.post('/api/backup', limitBackups, answer('The backup file was not loaded', async (req, res) => {
    const { file, newest, code, check } = isObject(req.body) ? req.body : {};
    // Also for a look: the answer says which stored keys are the ones in the file.
    if (isObject(file) && file.secrets !== undefined) checkAccessCode(code);
    let content;
    try {
      content = unpack(file, VERSION);
    } catch (error) {
      if (!error.problems) throw error;
      return res.status(error.status).json({ error: 'The backup file was not loaded', details: error.message, code: error.code, problems: error.problems });
    }
    if (check === true) return res.json(await settings.compare(content));
    return answerReplaced(res, await settings.load(content, newest));
  }));
};

module.exports = { registerSettingsRoutes };
