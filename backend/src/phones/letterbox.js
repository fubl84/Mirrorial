// Takes what the relay hands over, and believes nothing of it: neither who wrote it, nor when, nor that it is new. What passes becomes
// a note in the list of the mirror (notes/store.js), like one that was written at home.
//
// For each letter it keeps { from, came, until, state, at } in a file: the relay may bring it again and again, after a power cut or
// because it is up to something. `state` is what the phone gets to hear (see letters.mjs), null for a letter that is no note.
// Beside them stands `last`, when the last note of each phone came: { [id of the phone]: ms }.

const { createJsonStore, isObject } = require('../runtime/jsonStore');
const { createQueue } = require('../runtime/queue');

const HOUR = 3600_000;
const LIMITS = { perPhone: 10, perMirror: 30 }; // notes in an hour
const LATE = 5 * 60_000; // two clocks that are both right can be this far apart

const noteIdOf = (id) => `note_${id}`;
const isNumber = Number.isSafeInteger;
const lettersIn = (stored) => Object.fromEntries(Object.entries(isObject(stored?.letters) ? stored.letters : {})
  .filter(([, one]) => isObject(one) && [one.came, one.until, one.at].every(isNumber) && typeof one.from === 'string'));
const timesIn = (stored) => Object.fromEntries(Object.entries(isObject(stored?.last) ? stored.last : {}).filter(([, time]) => isNumber(time)));
const iso = (ms) => new Date(ms).toISOString();

//   path       the file
//   notes      the list of the mirror
//   writerOf   (phone) => Promise<{ id, name, color }>
//   getPhones  () => the phones that are let in now
//   onNews     there is something to tell a phone
const createLetterbox = ({ path, notes, writerOf, getPhones, onNews, now = Date.now }) => {
  const file = createJsonStore(path);
  const inTurn = createQueue();
  const stored = file.read();
  let letters = lettersIn(stored);
  let last = timesIn(stored);

  const phoneWith = (id) => getPhones().find((phone) => phone.id === id);
  // Only what is over and no longer counts for the hour can be forgotten. A letter that is over is refused for that.
  const isKept = ({ came, until }) => until > now() - LATE || came > now() - HOUR;
  const keep = async (next, times = last) => {
    const kept = Object.fromEntries(Object.entries(next).filter(([, one]) => isKept(one)));
    const known = Object.fromEntries(Object.entries(times).filter(([id]) => phoneWith(id)));
    await file.write({ letters: kept, last: known });
    letters = kept;
    last = known;
  };

  // What has become of the notes: the display has shown one, or somebody has taken it away. It goes by the list as it is, so it is
  // right after a power cut too.
  const compare = () => inTurn(async () => {
    const list = await notes.list();
    const changed = Object.entries(letters).flatMap(([id, one]) => {
      if (!['home', 'shown'].includes(one.state) || one.until <= now()) return [];
      const note = list.find((each) => each.id === noteIdOf(id));
      const state = (!note && 'away') || (note.isShown ? 'shown' : 'home');
      return state === one.state ? [] : [[id, { ...one, state, at: now() }]];
    });
    if (!changed.length) return;
    await keep({ ...letters, ...Object.fromEntries(changed) });
    onNews();
  });
  notes.onChange(() => { compare().catch((error) => console.error('[phones] What became of a note could not be written down:', error.message)); });

  const comesTooOften = (from) => {
    const lately = Object.values(letters).filter(({ came, state }) => came > now() - HOUR && ['home', 'shown', 'away'].includes(state));
    return lately.length >= LIMITS.perMirror || lately.filter((one) => one.from === from).length >= LIMITS.perPhone;
  };

  // -> the state for the phone, null when there is nothing to show
  const putUp = async (phone, { id, until }, content) => {
    if (comesTooOften(phone.id)) return 'often';
    try {
      await notes.add({
        id: noteIdOf(id), ...content, from: await writerOf(phone), until: iso(until), source: 'phone', phone: phone.id,
      });
      return 'home';
    } catch (error) {
      if (error.code === 'too_many_notes') return 'full';
      throw error;
    }
  };
  const takeAway = async (phone, id) => {
    const isOwn = (await notes.list()).some((note) => note.id === noteIdOf(id) && note.source === 'phone' && note.phone === phone.id);
    if (isOwn) await notes.remove(noteIdOf(id));
    return null;
  };

  const contentIn = async ({ text, lasts, writesItself, sent }) => {
    const [{ MOST_LETTERS, lettersIn: count, tidy }, { LASTS }] = [await import('../notes/text.mjs'), require('../notes/times')];
    const clean = typeof text === 'string' ? tidy(text) : '';
    if (!clean || count(clean) > MOST_LETTERS || !LASTS.includes(lasts) || !isNumber(sent)) return null;
    return { text: clean, lasts, writesItself: writesItself === true, sent: iso(Math.min(now(), Math.max(sent, now() - 49 * HOUR))) };
  };

  // -> '' when it was taken, else why not. It throws when the mirror could not write it down: then the relay has to keep it.
  //   keys  { address, sealer } of the mirror
  const take = ({ body, signature }, { address, sealer }) => inTurn(async () => {
    const { LONGEST, isSignedBy, openNote } = await import('./letters.mjs');
    let letter = null;
    try { letter = JSON.parse(body); } catch { /* it is no letter */ }
    if (!isObject(letter)) return 'unreadable';
    const phone = phoneWith(letter.from);
    if (!phone) return 'unknown phone';
    // Nothing else of it is looked at before this.
    if (!await isSignedBy(phone.key, 'note', body, signature)) return 'signature';
    if (letter.to !== address) return 'other mirror';
    if (!/^[0-9a-f]{16}$/.test(letter.id) || !isNumber(letter.until)) return 'unreadable';
    if (Object.hasOwn(letters, letter.id)) return 'seen before';
    if (letter.until <= now()) return 'over';
    if (letter.until > now() + LONGEST + LATE) return 'too long';
    const said = await openNote(sealer, letter).catch(() => null);
    if (!isObject(said)) return 'closed';
    const isAway = said.kind === 'away' && /^[0-9a-f]{16}$/.test(said.note);
    const content = said.kind === 'note' ? await contentIn(said) : null;
    if (!isAway && !content) return 'content';
    if (!phoneWith(letter.from)) return 'unknown phone'; // somebody has removed it in the meantime

    const state = isAway ? await takeAway(phone, said.note) : await putUp(phone, letter, content);
    const came = now();
    await keep({ ...letters, [letter.id]: { from: phone.id, came, until: letter.until, state, at: came } }, state ? { ...last, [phone.id]: came } : last);
    return '';
  }).then((why) => {
    if (!why) compare().catch(() => {}); // the display can have shown it before it was written down here
    return why;
  });

  return {
    compare,
    take,
    // What the phones can hear now: [{ id, phone, state, at, until }]
    receipts: () => Object.entries(letters).filter(([, { from, state, until }]) => state && until > now() && phoneWith(from))
      .map(([id, { from, state, at, until }]) => ({ id, phone: from, state, at, until })),
    lastOf: (phoneId) => last[phoneId] ?? null,
    // The mirror has another address now, and nothing of before counts there.
    clear: () => inTurn(() => keep({}, {})),
  };
};

module.exports = { createLetterbox };
