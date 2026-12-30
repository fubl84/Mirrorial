// The notes over HTTP: the page writes them and takes them away, and the display asks for them. Both happen at once and are no save.

const { randomBytes } = require('node:crypto');
const { isClockSure } = require('../runtime/clock');
const { PublicError, answerWithError } = require('../security/errors');
const { MOST_NOTES, tagOf } = require('./store');
const { LASTS, endsFrom } = require('./times');
const { createWriters } = require('./writers');

const MOST_RAW = 4000; // letters that are looked at. What a phone sends for one picture can be a dozen
const LONGEST_WAIT = 50; // seconds, less than the display has patience

const newestFirst = (notes) => [...notes].reverse();

const registerNoteRoutes = (app, { limitExpensive, notes, paths, readHousehold, readTimeZone }) => {
  const isTimeKnown = () => isClockSure(paths.timeSync);
  const { memberOf } = createWriters({ readHousehold });
  const loadText = () => import('./text.mjs'); // a module of its own kind, because the page uses the same file

  const answer = (failure, handler) => async (req, res) => {
    try {
      res.json(await handler(req, res));
    } catch (error) {
      answerWithError(res, failure, error);
    }
  };

  // `ends`: when a note ends that is sent now. The page has another clock, and maybe another time zone.
  const forPage = async (list) => ({
    notes: newestFirst(list).map(({ id, text, from, sent, until }) => ({ id, text, from, sent, until })),
    ends: isTimeKnown() ? Object.fromEntries(Object.entries(endsFrom(Date.now(), await readTimeZone())).map(([lasts, end]) => [lasts, new Date(end).toISOString()])) : null,
    most: MOST_NOTES,
  });

  const readText = async (value) => {
    const { MOST_LETTERS, lettersIn, tidy } = await loadText();
    if (typeof value !== 'string') throw new PublicError('text has to be a text.', 400, 'wrong_type');
    const text = value.length > MOST_RAW ? value : tidy(value);
    if (!text) throw new PublicError('A note needs at least one letter.', 400, 'missing');
    if (lettersIn(text) > MOST_LETTERS) throw new PublicError(`A note has at most ${MOST_LETTERS} letters.`, 400, 'too_long');
    return text;
  };
  const readPerson = async (id) => {
    if (id === null) return null;
    const writer = await memberOf(id);
    if (!writer) throw new PublicError('from has to be null or the id of somebody who lives here.', 400, 'no_such_person');
    return writer;
  };
  const readNote = async ({ id = `note_${randomBytes(4).toString('hex')}`, text, from = null, lasts, writesItself = false } = {}) => {
    if (!/^note_[0-9a-f]{8,16}$/.test(id)) throw new PublicError('id has to be note_ with 8 to 16 hexadecimal digits.', 400, 'unreadable');
    if (!LASTS.includes(lasts)) throw new PublicError(`lasts has to be one of: ${LASTS.join(', ')}.`, 400, 'not_a_choice');
    return { id, text: await readText(text), from: await readPerson(from), lasts, writesItself: writesItself === true };
  };

  app.get('/api/notes', answer('The notes could not be read', async () => forPage(await notes.list())));

  app.post('/api/notes', limitExpensive, answer('The note is not on the mirror', async (req) => forPage(await notes.add(await readNote(req.body)))));

  // One that is gone already is no error: it is what somebody wanted.
  app.delete('/api/notes/:id', limitExpensive, answer('The note is still on the mirror', async (req) => forPage(await notes.remove(req.params.id))));

  // With the `tag` of the last answer in `after`, and `wait` in seconds, the answer comes when there is something new. So a note is on
  // the mirror at once, and nobody has to ask every second.
  app.get('/api/display/notes', answer('The notes could not be read', async (req, res) => {
    const { after, wait } = req.query;
    let isGone = false;
    res.on('close', () => { isGone = true; });
    const seconds = Math.min(LONGEST_WAIT, Math.max(0, Number(wait) || 0));
    const list = await notes.nextOnGlass(typeof after === 'string' ? after : '', seconds * 1000, () => isGone);
    return {
      notes: newestFirst(list).map(({ id, text, from, sent, until, writesItself, isShown }) => ({
        id, text, name: from?.name ?? '', color: from?.color ?? '', sent, until, writesItself: writesItself && !isShown,
      })),
      tag: tagOf(list),
    };
  }));

  // The wall says that a note is on the glass, and learns whether it may write it letter by letter. The live picture never says so.
  app.post('/api/display/notes/:id/shown', answer('The note could not be marked', async (req) => ({ writes: await notes.show(req.params.id) })));
};

module.exports = { registerNoteRoutes };
