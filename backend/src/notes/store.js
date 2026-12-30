// The notes for the mirror, in a file of their own. They are no settings: "Save", "Earlier settings" and the backup file know nothing of
// them. A note is
//
//   id           note_ with 8 to 16 hexadecimal digits
//   text         as text.mjs leaves it
//   from         { id, name, color } of the person as it was when the note was sent, or null
//   sent, until  ISO texts. Both null while the mirror does not know the time
//   lasts        what was chosen, a name from times.js
//   writesItself it is written letter by letter when it comes
//   isShown      it has been on the glass, so it is not written again
//   source       where it came from: 'home' is the page, 'phone' a phone outside (phones/letterbox.js)
//   phone        the id of that phone

const { performance } = require('node:perf_hooks');
const { createJsonStore, isObject } = require('../runtime/jsonStore');
const { createQueue } = require('../runtime/queue');
const { PublicError } = require('../security/errors');
const { LASTS, endOf } = require('./times');

const MOST_NOTES = 20;
const LOOK_AGAIN = 2000; // ms

const isTime = (value) => value === null || !Number.isNaN(Date.parse(value));
const isNote = (note) => isObject(note) && typeof note.id === 'string' && typeof note.text === 'string' && LASTS.includes(note.lasts)
  && isTime(note.sent) && isTime(note.until) && (note.sent === null) === (note.until === null);
const notesIn = (data) => (Array.isArray(data?.notes) ? data.notes.filter(isNote) : []);
const iso = (ms) => new Date(ms).toISOString();
// What the display draws. That a note was shown is not in it, or the first look at each would be news.
const tagOf = (notes) => JSON.stringify(notes.map(({ id, until }) => [id, until]));

//   path         the file
//   isClockSure  () => boolean
//   timeZone     () => Promise<string>, where the mirror hangs
//   now, passed  the time, and one that only ever goes on, both in ms
const createNotes = ({ path, isClockSure, timeZone, now = Date.now, passed = () => performance.now() }) => {
  const file = createJsonStore(path);
  const inTurn = createQueue();
  const cameAt = new Map(); // of notes that were sent before the mirror knew the time
  const waiting = new Set();
  const listeners = new Set();
  let notes = null;

  // A note gets its times as soon as the mirror knows the time, and one that is over is gone. Before that nothing is judged: a clock
  // that is wrong would delete a note too early, or bring back one that is over.
  const settled = async (list) => {
    if (!isClockSure()) return list;
    const time = now();
    const zone = list.some(({ sent }) => !sent) ? await timeZone() : '';
    const dated = list.map((note) => {
      if (note.sent) return note;
      const sent = time - (cameAt.has(note.id) ? passed() - cameAt.get(note.id) : 0);
      return { ...note, sent: iso(sent), until: iso(endOf(note.lasts, sent, zone)) };
    }).filter(({ until }) => Date.parse(until) > time);
    return dated.length === list.length && dated.every((note, index) => note === list[index]) ? list : dated;
  };

  const current = async () => {
    notes ??= notesIn(file.read());
    const next = await settled(notes);
    if (next !== notes) {
      notes = next;
      await file.write({ notes }).catch(() => {}); // a full memory card is no reason not to answer
    }
    return notes;
  };
  const list = () => inTurn(current);

  // Every change is on the disk before anybody hears of it.
  const change = (edit) => inTurn(async () => {
    const before = await current();
    const edited = edit(before);
    if (edited === before) return notes;
    const next = await settled(edited);
    await file.write({ notes: next });
    notes = next;
    [...waiting].forEach((look) => look());
    listeners.forEach((listener) => listener(notes));
    return notes;
  });
  // Calls (notes) after every change that somebody or the display has made.
  const onChange = (listener) => { listeners.add(listener); };

  // The same id again is the same question: the answer to the first one got lost.
  //   sent, until  ISO texts. Without them the note is sent now and ends as `lasts` says
  const add = ({ id, text, from, lasts, writesItself, sent = null, until = null, source = 'home', ...more }) => change((before) => {
    if (before.some((note) => note.id === id)) return before;
    if (before.length >= MOST_NOTES) throw new PublicError(`There are ${MOST_NOTES} notes already.`, 409, 'too_many_notes', { most: MOST_NOTES });
    if (!sent && !isClockSure()) cameAt.set(id, passed());
    return [...before, { id, text, from, sent, until, lasts, writesItself, isShown: false, source, ...more }];
  });

  const remove = (id) => change((before) => (before.some((note) => note.id === id) ? before.filter((note) => note.id !== id) : before));

  // The display puts it on the glass. -> whether it may write it. That is said once, so a display that starts again does not write it
  // again, and neither does a second one.
  const show = async (id) => {
    let writes = false;
    await change((before) => {
      const note = before.find((each) => each.id === id);
      if (!note || note.isShown) return before;
      writes = note.writesItself;
      return before.map((each) => (each === note ? { ...note, isShown: true } : each));
    });
    return writes;
  };

  // What the display may show. While the time is not known these are only the notes that have come since then: any other may be over.
  const onGlass = async () => {
    const all = await list();
    return isClockSure() ? all : all.filter(({ sent }) => !sent);
  };

  // The same, but it answers only when it is something else than what stood there with `tag`, or after `most` ms.
  //   isGone  () => boolean, nobody waits any more
  const nextOnGlass = async (tag, most = 0, isGone = () => false) => {
    const end = performance.now() + most;
    for (;;) {
      const seen = await onGlass();
      const left = end - performance.now();
      if (tagOf(seen) !== tag || left <= 0 || isGone()) return seen;
      await new Promise((resolve) => {
        const look = () => {
          clearTimeout(timer);
          waiting.delete(look);
          resolve();
        };
        const timer = setTimeout(look, Math.min(LOOK_AGAIN, left));
        waiting.add(look);
      });
    }
  };

  return { add, list, nextOnGlass, onChange, remove, show };
};

module.exports = { MOST_NOTES, createNotes, tagOf };
